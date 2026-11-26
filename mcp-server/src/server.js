import { execFile, spawn } from "node:child_process";
import { randomUUID, timingSafeEqual, webcrypto } from "node:crypto";
import fs from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import {
  CaptionStyleEnum,
  ColorGradeSchema,
  FocusZoomSchema,
  TimelineAudioSchema,
  TimelineCaptionSchema,
  TimelineClipSchema,
  TimelineSchema,
  TimelineTextSchema,
  computeClipPlacements,
  computeTotalDurationInFrames,
} from "./timelineSchema.js";
import {
  applyYouTubeThumbnailDefaults,
  generateYouTubePack,
  parseSubtitleFile,
} from "./ytPackGenerator.js";
import {
  indexFootageDirectory,
  loadFootageIndex,
  searchFootageIndex,
} from "./footageIndexer.js";
import {
  buildWordSyncedCaptions,
  loadPersistedJobs,
  normalizeMediaAudio,
  persistRenderJobs,
  suggestCardsAndBroll,
  updateThumbnailLabDefaults,
} from "./studioUpgrades.js";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3333);
const HOST = process.env.HOST || "0.0.0.0";
const MCP_AUTH_TOKEN = process.env.MCP_AUTH_TOKEN || "";
const STUDIO_DIR = path.resolve(
  process.env.STUDIO_DIR || path.resolve(__dirname, "../../studio"),
);
const SRC_DIR = path.join(STUDIO_DIR, "src");
const PUBLIC_DIR = path.join(STUDIO_DIR, "public");
const OUT_DIR = path.join(STUDIO_DIR, "out");
const TIMELINE_PATH = path.join(SRC_DIR, "data", "timeline.json");
const ROOT_TSX_PATH = path.join(SRC_DIR, "Root.tsx");
const GDRIVE_VIDEOS_DIR =
  process.env.EXPORT_DIR ||
  process.env.GDRIVE_VIDEOS_DIR ||
  "./exports";
const GDRIVE_ROOT_DIR =
  process.env.IMPORT_ROOT_DIR || path.dirname(GDRIVE_VIDEOS_DIR);
const WHISPER_DIR = path.join(STUDIO_DIR, "whisper.cpp");
const WHISPER_CPP_VERSION = process.env.WHISPER_CPP_VERSION || "1.5.5";
const FOOTAGE_INDEX_PATH = path.join(SRC_DIR, "data", "footage-index.json");
const FOOTAGE_KEYFRAMES_DIR = path.join(OUT_DIR, "footage-keyframes");
const RENDER_JOBS_PATH = path.join(OUT_DIR, "render-jobs.json");
const YOUTUBE_THUMBNAIL_TSX = path.join(
  SRC_DIR,
  "components",
  "presets",
  "YouTubeThumbnail.tsx",
);
const THUMBNAIL_LAB_TSX = path.join(
  SRC_DIR,
  "components",
  "presets",
  "ThumbnailLab.tsx",
);

const renderJobs = new Map();

function isAuthorized(req) {
  if (!MCP_AUTH_TOKEN) return true;
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(header.slice(7).trim(), "utf8");
  const expected = Buffer.from(MCP_AUTH_TOKEN, "utf8");
  if (supplied.length !== expected.length) return false;
  return timingSafeEqual(supplied, expected);
}

function safeResolveInside(baseDir, relPath) {
  const resolved = path.resolve(baseDir, relPath);
  const rel = path.relative(baseDir, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Path escapes allowed directory: ${relPath}`);
  }
  return resolved;
}

function assertEditableStudioPath(relPath) {
  const normalized = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  const allowedPrefixes = [
    "src/",
    "remotion.config.ts",
    "tsconfig.json",
    "package.json",
  ];
  if (
    !allowedPrefixes.some((p) => normalized === p || normalized.startsWith(p))
  ) {
    throw new Error(
      `Editing is restricted to studio/src/ and top-level config files (got: ${relPath})`,
    );
  }
  return safeResolveInside(STUDIO_DIR, normalized);
}

async function listFilesRecursive(
  dir,
  baseDir = dir,
  ignoreDirs = new Set(["node_modules", ".git", "out", "whisper.cpp"]),
) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (entry.isDirectory() && ignoreDirs.has(entry.name)) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listFilesRecursive(full, baseDir, ignoreDirs)));
    } else if (entry.isFile()) {
      const stat = await fs.stat(full);
      results.push({
        path: path.relative(baseDir, full).replace(/\\/g, "/"),
        sizeBytes: stat.size,
        ext: path.extname(entry.name).toLowerCase(),
      });
    }
  }
  return results;
}

async function readTimeline() {
  const raw = await fs.readFile(TIMELINE_PATH, "utf8");
  const parsed = TimelineSchema.parse(JSON.parse(raw));
  const totalFrames = computeTotalDurationInFrames(parsed);
  return {
    timeline: parsed,
    totalDurationInFrames: totalFrames,
    totalDurationSeconds: Number((totalFrames / parsed.fps).toFixed(3)),
  };
}

async function writeTimeline(data) {
  const validated = TimelineSchema.parse(data);
  const tmpPath = `${TIMELINE_PATH}.tmp-${randomUUID()}`;
  await fs.writeFile(
    tmpPath,
    `${JSON.stringify(validated, null, 2)}\n`,
    "utf8",
  );
  await fs.rename(tmpPath, TIMELINE_PATH);
  const totalFrames = computeTotalDurationInFrames(validated);
  return {
    timeline: validated,
    totalDurationInFrames: totalFrames,
    totalDurationSeconds: Number((totalFrames / validated.fps).toFixed(3)),
  };
}

function jsonText(obj) {
  return {
    content: [{ type: "text", text: JSON.stringify(obj, null, 2) }],
  };
}

function npxBin() {
  return process.platform === "win32" ? "npx.cmd" : "npx";
}

function resolveMediaSource(srcOrDrivePath) {
  if (path.isAbsolute(srcOrDrivePath)) {
    const insidePublic = path.relative(PUBLIC_DIR, srcOrDrivePath);
    if (!insidePublic.startsWith("..") && !path.isAbsolute(insidePublic)) {
      return srcOrDrivePath;
    }
    const insideDrive = path.relative(GDRIVE_ROOT_DIR, srcOrDrivePath);
    if (!insideDrive.startsWith("..") && !path.isAbsolute(insideDrive)) {
      return srcOrDrivePath;
    }
    throw new Error(
      `Absolute media path must be inside studio/public or ${GDRIVE_ROOT_DIR}`,
    );
  }
  return safeResolveInside(PUBLIC_DIR, srcOrDrivePath);
}

async function probeMedia(target) {
  const { stdout } = await execFileAsync(
    "ffprobe",
    ["-v", "error", "-show_format", "-show_streams", "-of", "json", target],
    { maxBuffer: 5 * 1024 * 1024 },
  );
  const parsed = JSON.parse(stdout);
  const videoStream = parsed.streams?.find((s) => s.codec_type === "video");
  const audioStream = parsed.streams?.find((s) => s.codec_type === "audio");
  return {
    durationSec: parsed.format?.duration ? Number(parsed.format.duration) : 0,
    sizeBytes: parsed.format?.size ? Number(parsed.format.size) : 0,
    video: videoStream
      ? {
          codec: videoStream.codec_name,
          width: videoStream.width,
          height: videoStream.height,
          rFrameRate: videoStream.r_frame_rate,
          avgFrameRate: videoStream.avg_frame_rate,
        }
      : null,
    audio: audioStream
      ? {
          codec: audioStream.codec_name,
          sampleRate: audioStream.sample_rate,
          channels: audioStream.channels,
        }
      : null,
  };
}

function parseFrameRate(rateStr) {
  if (!rateStr || !rateStr.includes("/")) return Number(rateStr) || 60;
  const [n, d] = rateStr.split("/").map(Number);
  return d ? n / d : n || 60;
}

async function registerCompositionInRoot({
  compositionId,
  importPath,
  width,
  height,
  fps,
  durationInFrames,
  schemaExport,
  defaultsExport,
}) {
  let rootContent = await fs.readFile(ROOT_TSX_PATH, "utf8");
  const importStmt =
    schemaExport && defaultsExport
      ? `import { ${compositionId}, ${defaultsExport}, ${schemaExport} } from "${importPath}";`
      : `import { ${compositionId} } from "${importPath}";`;

  if (!rootContent.includes(importStmt)) {
    rootContent = `${importStmt}\n${rootContent}`;
  }

  const compJsx =
    schemaExport && defaultsExport
      ? `      <Composition
        id="${compositionId}"
        component={${compositionId}}
        schema={${schemaExport}}
        defaultProps={${defaultsExport}}
        durationInFrames={${durationInFrames}}
        fps={${fps}}
        width={${width}}
        height={${height}}
      />`
      : `      <Composition
        id="${compositionId}"
        component={${compositionId}}
        durationInFrames={${durationInFrames}}
        fps={${fps}}
        width={${width}}
        height={${height}}
      />`;

  if (!rootContent.includes(`id="${compositionId}"`)) {
    const anchor = "    </>";
    if (!rootContent.includes(anchor)) {
      throw new Error("Could not find closing '</>' fragment in src/Root.tsx");
    }
    rootContent = rootContent.replace(anchor, `${compJsx}\n${anchor}`);
  }

  await fs.writeFile(ROOT_TSX_PATH, rootContent, "utf8");
}

function createMcpServer() {
  const server = new McpServer({
    name: "remotion-studio-mcp",
    version: "3.0.0",
  });

  // ---------------------------------------------------------------------------
  // 1. Project Code & Composition Management
  // ---------------------------------------------------------------------------

  server.tool(
    "list_project_files",
    "List source and config files in the Remotion studio project",
    {
      subdir: z.string().default("src"),
    },
    async ({ subdir }) => {
      const targetDir = safeResolveInside(STUDIO_DIR, subdir);
      const files = await listFilesRecursive(targetDir, STUDIO_DIR);
      return jsonText({ studioDir: STUDIO_DIR, count: files.length, files });
    },
  );

  server.tool(
    "read_project_file",
    "Read a source or config file inside the Remotion studio project",
    {
      filePath: z.string(),
      startLine: z.number().int().min(1).optional(),
      endLine: z.number().int().min(1).optional(),
    },
    async ({ filePath, startLine, endLine }) => {
      const full = safeResolveInside(STUDIO_DIR, filePath);
      const raw = await fs.readFile(full, "utf8");
      const lines = raw.split(/\r?\n/);
      const start = startLine ? Math.max(1, startLine) : 1;
      const end = endLine ? Math.min(lines.length, endLine) : lines.length;
      const slice = lines
        .slice(start - 1, end)
        .map((line, i) => `${start + i}: ${line}`)
        .join("\n");
      return jsonText({
        filePath,
        totalLines: lines.length,
        startLine: start,
        endLine: end,
        content: slice,
      });
    },
  );

  server.tool(
    "write_project_file",
    "Create or overwrite a file inside studio/src/ (or top-level Remotion config files)",
    {
      filePath: z.string(),
      content: z.string(),
    },
    async ({ filePath, content }) => {
      const full = assertEditableStudioPath(filePath);
      await fs.mkdir(path.dirname(full), { recursive: true });
      const tmp = `${full}.tmp-${randomUUID()}`;
      await fs.writeFile(tmp, content, "utf8");
      await fs.rename(tmp, full);
      return jsonText({
        ok: true,
        filePath,
        bytes: Buffer.byteLength(content, "utf8"),
      });
    },
  );

  server.tool(
    "edit_project_file",
    "Replace an exact text block in a file inside studio/src/ (or Remotion config)",
    {
      filePath: z.string(),
      target: z.string(),
      replacement: z.string(),
      replaceAll: z.boolean().default(false),
    },
    async ({ filePath, target, replacement, replaceAll }) => {
      const full = assertEditableStudioPath(filePath);
      const original = await fs.readFile(full, "utf8");
      if (!original.includes(target)) {
        throw new Error(`Target text not found in ${filePath}`);
      }
      const updated = replaceAll
        ? original.split(target).join(replacement)
        : original.replace(target, replacement);
      const tmp = `${full}.tmp-${randomUUID()}`;
      await fs.writeFile(tmp, updated, "utf8");
      await fs.rename(tmp, full);
      return jsonText({ ok: true, filePath });
    },
  );

  server.tool(
    "create_composition",
    "Scaffold a Studio-editable React composition with Zod schema + defaultProps + named <Sequence> layers and register it in src/Root.tsx",
    {
      compositionId: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]*$/),
      componentFile: z.string().optional(),
      width: z.number().int().min(64).max(7680).default(1920),
      height: z.number().int().min(64).max(4320).default(1080),
      fps: z.number().int().min(1).max(120).default(60),
      durationInFrames: z.number().int().min(1).default(300),
      tsxCode: z.string().optional(),
    },
    async ({
      compositionId,
      componentFile,
      width,
      height,
      fps,
      durationInFrames,
      tsxCode,
    }) => {
      const relFromSrc = (componentFile || `${compositionId}.tsx`)
        .replace(/\\/g, "/")
        .replace(/^src\//, "");
      const fullCompPath = safeResolveInside(SRC_DIR, relFromSrc);

      const schemaExport = `${compositionId}Schema`;
      const defaultsExport = `${compositionId}Defaults`;
      const defaultCode = `import React from "react";
import {
  AbsoluteFill,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { z } from "zod";

export const ${schemaExport} = z.object({
  title: z.string(),
  subtitle: z.string(),
  backgroundColor: z.string(),
  textColor: z.string(),
  fontSize: z.number().min(16).max(180),
});

export type ${compositionId}Props = z.infer<typeof ${schemaExport}>;

export const ${defaultsExport}: ${compositionId}Props = {
  title: "${compositionId}",
  subtitle: "Editável no painel Props ({}) ou na timeline",
  backgroundColor: "#0D0E11",
  textColor: "#F4F1EA",
  fontSize: 64,
};

export const ${compositionId}: React.FC<${compositionId}Props> = ({
  title,
  subtitle,
  backgroundColor,
  textColor,
  fontSize,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const opacity = interpolate(
    frame,
    [0, 20, Math.max(21, durationInFrames - 20), durationInFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <AbsoluteFill style={{ backgroundColor }}>
      <Sequence name="✍️ Título Principal" durationInFrames={durationInFrames}>
        <AbsoluteFill
          style={{
            color: textColor,
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "column",
            gap: 12,
            fontFamily: '"Segoe UI Light", Inter, sans-serif',
            opacity,
          }}
        >
          <div style={{ fontSize, fontWeight: 300 }}>{title}</div>
          {subtitle ? (
            <div style={{ fontSize: Math.round(fontSize * 0.34), opacity: 0.72 }}>
              {subtitle}
            </div>
          ) : null}
        </AbsoluteFill>
      </Sequence>
    </AbsoluteFill>
  );
};
`;

      await fs.mkdir(path.dirname(fullCompPath), { recursive: true });
      await fs.writeFile(fullCompPath, tsxCode || defaultCode, "utf8");

      const importPath = `./${relFromSrc.replace(/\.(tsx|ts|jsx|js)$/, "")}`;
      await registerCompositionInRoot({
        compositionId,
        importPath,
        width,
        height,
        fps,
        durationInFrames,
        schemaExport: tsxCode ? undefined : schemaExport,
        defaultsExport: tsxCode ? undefined : defaultsExport,
      });

      return jsonText({
        ok: true,
        compositionId,
        file: `src/${relFromSrc}`,
        width,
        height,
        fps,
        durationInFrames,
      });
    },
  );

  server.tool(
    "check_types",
    "Run TypeScript typechecking (`tsc --noEmit`) inside studio/ on the server SSD",
    {},
    async () => {
      try {
        const { stdout, stderr } = await execFileAsync(
          npxBin(),
          ["tsc", "--noEmit"],
          { cwd: STUDIO_DIR, maxBuffer: 5 * 1024 * 1024 },
        );
        return jsonText({
          ok: true,
          output: (stdout || stderr || "No TypeScript errors").trim(),
        });
      } catch (err) {
        return jsonText({
          ok: false,
          code: err.code ?? 1,
          stdout: err.stdout || "",
          stderr: err.stderr || err.message,
        });
      }
    },
  );

  // ---------------------------------------------------------------------------
  // 2. Media, FFmpeg Silence Cut, Whisper Transcription & Drive Import
  // ---------------------------------------------------------------------------

  server.tool(
    "list_assets",
    "List media assets inside studio/public/ ready for staticFile() in Remotion",
    {},
    async () => {
      await fs.mkdir(PUBLIC_DIR, { recursive: true });
      const files = await listFilesRecursive(PUBLIC_DIR, PUBLIC_DIR, new Set());
      return jsonText({
        publicDir: PUBLIC_DIR,
        count: files.length,
        files: files.map((f) => ({
          src: f.path,
          sizeBytes: f.sizeBytes,
          ext: f.ext,
        })),
      });
    },
  );

  server.tool(
    "import_media_from_drive",
    "Copy a video/audio/image file from IMPORT_ROOT_DIR into studio/public/ directly on the server",
    {
      driveRelativePath: z.string(),
      targetName: z.string().optional(),
    },
    async ({ driveRelativePath, targetName }) => {
      const source = safeResolveInside(GDRIVE_ROOT_DIR, driveRelativePath);
      const destName = path.basename(targetName || source);
      const dest = safeResolveInside(PUBLIC_DIR, destName);
      await fs.mkdir(PUBLIC_DIR, { recursive: true });
      await fs.copyFile(source, dest);
      const stat = await fs.stat(dest);
      return jsonText({
        ok: true,
        source,
        publicSrc: destName,
        sizeBytes: stat.size,
      });
    },
  );

  server.tool(
    "inspect_media",
    "Probe a media file inside studio/public/ (or IMPORT_ROOT_DIR) using ffprobe",
    {
      src: z.string(),
    },
    async ({ src }) => {
      const target = resolveMediaSource(src);
      const info = await probeMedia(target);
      return jsonText({ src, ...info });
    },
  );

  server.tool(
    "extract_frames",
    "Extract a timestamped contact sheet JPEG from a video asset using ffmpeg on the server SSD",
    {
      src: z.string(),
      intervalSec: z.number().min(0.2).max(30).default(1),
      columns: z.number().int().min(1).max(10).default(5),
      rows: z.number().int().min(1).max(12).default(6),
    },
    async ({ src, intervalSec, columns, rows }) => {
      const target = resolveMediaSource(src);
      const tmpJpg = path.join(os.tmpdir(), `remotion-sheet-${randomUUID()}.jpg`);
      try {
        await execFileAsync(
          "ffmpeg",
          [
            "-y",
            "-i",
            target,
            "-vf",
            `fps=1/${intervalSec},scale=384:216:force_original_aspect_ratio=decrease,tile=${columns}x${rows}`,
            "-frames:v",
            "1",
            tmpJpg,
          ],
          { maxBuffer: 10 * 1024 * 1024 },
        );
        const buf = await fs.readFile(tmpJpg);
        return {
          content: [
            {
              type: "text",
              text: `Contact sheet for ${src} (1 frame every ${intervalSec}s, grid ${columns}x${rows})`,
            },
            {
              type: "image",
              data: buf.toString("base64"),
              mimeType: "image/jpeg",
            },
          ],
        };
      } finally {
        await fs.unlink(tmpJpg).catch(() => {});
      }
    },
  );

  server.tool(
    "auto_trim_silence",
    "Detect silences/pauses using ffmpeg silencedetect and compute tight active video segments (optionally replacing TimelineEditor clips with smooth transitions)",
    {
      src: z.string().describe("Video path relative to studio/public/"),
      noiseDb: z.number().min(-60).max(-5).default(-32),
      minSilenceSec: z.number().min(0.15).max(5).default(0.45),
      paddingMs: z.number().int().min(0).max(500).default(120),
      applyToTimeline: z.boolean().default(false),
      transition: z
        .enum(["none", "fade", "slide-left", "slide-up", "zoom"])
        .default("none"),
      normalizeAudio: z.boolean().default(false),
      denoise: z.boolean().default(false),
    },
    async ({
      src,
      noiseDb,
      minSilenceSec,
      paddingMs,
      applyToTimeline,
      transition,
      normalizeAudio,
      denoise,
    }) => {
      let activeSrc = src;
      let normalizedInfo = null;
      if (normalizeAudio) {
        const rawTarget = safeResolveInside(PUBLIC_DIR, src);
        const ext = path.extname(src);
        const normRel = `${src.slice(0, -ext.length)}-normalized${ext}`;
        const normTarget = safeResolveInside(PUBLIC_DIR, normRel);
        normalizedInfo = await normalizeMediaAudio({
          inputPath: rawTarget,
          outputPath: normTarget,
          denoise,
          hasVideo: true,
        });
        activeSrc = normRel;
      }

      const target = safeResolveInside(PUBLIC_DIR, activeSrc);
      const info = await probeMedia(target);
      const totalSec = info.durationSec;
      const fps = Math.round(parseFrameRate(info.video?.rFrameRate)) || 60;

      const { stderr } = await execFileAsync(
        "ffmpeg",
        [
          "-i",
          target,
          "-af",
          `silencedetect=noise=${noiseDb}dB:d=${minSilenceSec}`,
          "-f",
          "null",
          "-",
        ],
        { maxBuffer: 10 * 1024 * 1024 },
      ).catch((e) => ({ stderr: e.stderr || "" }));

      const silences = [];
      let currentStart = null;
      for (const line of stderr.split(/\r?\n/)) {
        const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
        if (startMatch) {
          currentStart = Number(startMatch[1]);
        }
        const endMatch = line.match(/silence_end:\s*([0-9.]+)/);
        if (endMatch && currentStart !== null) {
          silences.push({ start: currentStart, end: Number(endMatch[1]) });
          currentStart = null;
        }
      }
      if (currentStart !== null) {
        silences.push({ start: currentStart, end: totalSec });
      }

      const pad = paddingMs / 1000;
      const rawActive = [];
      let cursor = 0;
      for (const s of silences) {
        const activeEnd = Math.min(totalSec, s.start + pad);
        const activeStart = Math.max(0, cursor - pad);
        if (activeEnd - activeStart > 0.25) {
          rawActive.push({ start: activeStart, end: activeEnd });
        }
        cursor = s.end;
      }
      if (totalSec - Math.max(0, cursor - pad) > 0.25) {
        rawActive.push({
          start: Math.max(0, cursor - pad),
          end: totalSec,
        });
      }

      // Merge overlapping intervals after padding
      const merged = [];
      for (const seg of rawActive) {
        const last = merged[merged.length - 1];
        if (last && seg.start <= last.end + 0.05) {
          last.end = Math.max(last.end, seg.end);
        } else {
          merged.push({ ...seg });
        }
      }

      const clips = merged.map((seg, i) => {
        const trimBeforeFrames = Math.round(seg.start * fps);
        const durationInFrames = Math.max(
          1,
          Math.round((seg.end - seg.start) * fps),
        );
        return {
          id: `clip-${i + 1}`,
          src: activeSrc,
          trimBeforeFrames,
          durationInFrames,
          volume: 1,
          muted: false,
          playbackRate: 1,
          transition: i === 0 ? "none" : transition,
          transitionDurationFrames: transition === "none" ? 0 : 12,
        };
      });

      let applied = null;
      if (applyToTimeline && clips.length > 0) {
        const { timeline } = await readTimeline();
        timeline.fps = fps;
        timeline.clips = clips;
        applied = await writeTimeline(timeline);
      }

      return jsonText({
        src: activeSrc,
        normalizedInfo,
        sourceDurationSec: totalSec,
        fps,
        silencesDetected: silences.length,
        activeSegmentsCount: clips.length,
        clips,
        applied,
      });
    },
  );

  server.tool(
    "transcribe_video",
    "Transcribe speech from a video/audio asset using @remotion/install-whisper-cpp on the server and optionally add synced captions to TimelineEditor",
    {
      src: z.string().describe("Video or audio path relative to studio/public/"),
      language: z.string().default("pt"),
      model: z
        .enum(["tiny", "base", "small", "medium", "large-v3"])
        .default("small"),
      autoSetup: z
        .boolean()
        .default(false)
        .describe(
          "If true, downloads/builds whisper.cpp and the selected model if missing",
        ),
      applyCaptionsToTimeline: z.boolean().default(false),
      captionStyle: CaptionStyleEnum.default("minimal-bottom"),
    },
    async ({
      src,
      language,
      model,
      autoSetup,
      applyCaptionsToTimeline,
      captionStyle,
    }) => {
      const target = safeResolveInside(PUBLIC_DIR, src);
      const whisperPkgPath = path.join(
        STUDIO_DIR,
        "node_modules",
        "@remotion",
        "install-whisper-cpp",
        "dist",
        "index.js",
      );
      const whisperMod = require(whisperPkgPath);

      if (autoSetup) {
        await whisperMod.installWhisperCpp({
          to: WHISPER_DIR,
          version: WHISPER_CPP_VERSION,
        });
        await whisperMod.downloadWhisperModel({
          model,
          folder: WHISPER_DIR,
        });
      }

      const tmpWav = path.join(os.tmpdir(), `remotion-whisper-${randomUUID()}.wav`);
      try {
        await execFileAsync("ffmpeg", [
          "-y",
          "-i",
          target,
          "-ar",
          "16000",
          "-ac",
          "1",
          "-c:a",
          "pcm_s16le",
          tmpWav,
        ]);

        const transcription = await whisperMod.transcribe({
          inputPath: tmpWav,
          whisperPath: WHISPER_DIR,
          whisperCppVersion: WHISPER_CPP_VERSION,
          model,
          language,
          tokenLevelTimestamps: true,
        });

        const { captions } = whisperMod.toCaptions({
          whisperCppOutput: transcription,
        });

        const { timeline } = await readTimeline();
        const fps = timeline.fps || 60;
        const timelineCaptions = buildWordSyncedCaptions(
          captions,
          fps,
          captionStyle,
        );

        let applied = null;
        if (applyCaptionsToTimeline) {
          timeline.captionStyle = captionStyle;
          timeline.captions = timelineCaptions;
          applied = await writeTimeline(timeline);
        }

        return jsonText({
          src,
          language,
          model,
          captionsCount: timelineCaptions.length,
          captions: timelineCaptions,
          applied,
        });
      } finally {
        await fs.unlink(tmpWav).catch(() => {});
      }
    },
  );

  // ---------------------------------------------------------------------------
  // 3. Structured TimelineEditor JSON + Bake-to-TSX
  // ---------------------------------------------------------------------------

  server.tool(
    "get_timeline",
    "Read the current structured timeline state (studio/src/data/timeline.json)",
    {},
    async () => jsonText(await readTimeline()),
  );

  server.tool(
    "set_timeline",
    "Replace the full timeline JSON for TimelineEditor",
    { timeline: TimelineSchema },
    async ({ timeline }) => jsonText(await writeTimeline(timeline)),
  );

  server.tool(
    "upsert_clip",
    "Add or update a video clip in TimelineEditor (supports transitions and focus zoom)",
    {
      clip: TimelineClipSchema,
      index: z.number().int().min(0).optional(),
    },
    async ({ clip, index }) => {
      const { timeline } = await readTimeline();
      const existingIdx = timeline.clips.findIndex((c) => c.id === clip.id);
      if (existingIdx >= 0) {
        timeline.clips[existingIdx] = clip;
      } else if (typeof index === "number" && index <= timeline.clips.length) {
        timeline.clips.splice(index, 0, clip);
      } else {
        timeline.clips.push(clip);
      }
      return jsonText(await writeTimeline(timeline));
    },
  );

  server.tool(
    "remove_clip",
    "Remove a video clip from TimelineEditor by id",
    { id: z.string().min(1) },
    async ({ id }) => {
      const { timeline } = await readTimeline();
      timeline.clips = timeline.clips.filter((c) => c.id !== id);
      return jsonText(await writeTimeline(timeline));
    },
  );

  server.tool(
    "upsert_text",
    "Add or update a minimalist animated text overlay in TimelineEditor",
    { textOverlay: TimelineTextSchema },
    async ({ textOverlay }) => {
      const { timeline } = await readTimeline();
      const idx = timeline.texts.findIndex((t) => t.id === textOverlay.id);
      if (idx >= 0) {
        timeline.texts[idx] = textOverlay;
      } else {
        timeline.texts.push(textOverlay);
      }
      return jsonText(await writeTimeline(timeline));
    },
  );

  server.tool(
    "remove_text",
    "Remove a text overlay from TimelineEditor by id",
    { id: z.string().min(1) },
    async ({ id }) => {
      const { timeline } = await readTimeline();
      timeline.texts = timeline.texts.filter((t) => t.id !== id);
      return jsonText(await writeTimeline(timeline));
    },
  );

  server.tool(
    "upsert_caption",
    "Add or update a timed caption in TimelineEditor",
    { caption: TimelineCaptionSchema },
    async ({ caption }) => {
      const { timeline } = await readTimeline();
      const list = timeline.captions ?? [];
      const idx = list.findIndex((c) => c.id === caption.id);
      if (idx >= 0) {
        list[idx] = caption;
      } else {
        list.push(caption);
      }
      timeline.captions = list;
      return jsonText(await writeTimeline(timeline));
    },
  );

  server.tool(
    "remove_caption",
    "Remove a caption from TimelineEditor by id",
    { id: z.string().min(1) },
    async ({ id }) => {
      const { timeline } = await readTimeline();
      timeline.captions = (timeline.captions ?? []).filter((c) => c.id !== id);
      return jsonText(await writeTimeline(timeline));
    },
  );

  server.tool(
    "upsert_audio_track",
    "Add or update an audio/music track in TimelineEditor (with optional duckRanges & duckVolume)",
    { audioTrack: TimelineAudioSchema },
    async ({ audioTrack }) => {
      const { timeline } = await readTimeline();
      const idx = timeline.audioTracks.findIndex(
        (a) => a.id === audioTrack.id,
      );
      if (idx >= 0) {
        timeline.audioTracks[idx] = audioTrack;
      } else {
        timeline.audioTracks.push(audioTrack);
      }
      return jsonText(await writeTimeline(timeline));
    },
  );

  server.tool(
    "set_color_grade",
    "Update global color correction and vignette settings in TimelineEditor",
    { colorGrade: ColorGradeSchema },
    async ({ colorGrade }) => {
      const { timeline } = await readTimeline();
      timeline.colorGrade = colorGrade;
      return jsonText(await writeTimeline(timeline));
    },
  );

  server.tool(
    "bake_timeline_to_tsx",
    "Convert the current TimelineEditor JSON into a standalone TSX composition with explicit named <Sequence> blocks so every clip/text/audio layer can be dragged, trimmed, or split directly in Remotion Studio",
    {
      compositionId: z
        .string()
        .regex(/^[A-Za-z][A-Za-z0-9_-]*$/)
        .default("BakedTimelineVideo"),
    },
    async ({ compositionId }) => {
      const { timeline, totalDurationInFrames } = await readTimeline();
      const placements = computeClipPlacements(timeline.clips);

      const clipBlocks = placements
        .map(
          (p) => `      <Sequence
        name=${JSON.stringify(`🎞️ ${p.clip.id}: ${p.clip.src}`)}
        from={${p.startFrame}}
        durationInFrames={${p.clip.durationInFrames}}
      >
        <OffthreadVideo
          src={staticFile(${JSON.stringify(p.clip.src)})}
          startFrom={${p.clip.trimBeforeFrames}}
          endAt={${p.clip.trimBeforeFrames + p.clip.durationInFrames}}
          volume={${p.clip.volume}}
          muted={${p.clip.muted}}
          playbackRate={${p.clip.playbackRate}}
          style={{ width: "100%", height: "100%", objectFit: "contain" }}
        />
      </Sequence>`,
        )
        .join("\n");

      const textBlocks = (timeline.texts || [])
        .map(
          (t) => `      <Sequence
        name=${JSON.stringify(`✍️ Texto: ${t.text}`)}
        from={${t.startFrame}}
        durationInFrames={${t.durationInFrames}}
      >
        <AbsoluteFill
          style={{
            justifyContent: ${t.position === "top-left" ? '"flex-start"' : t.position === "center" ? '"center"' : '"flex-end"'},
            alignItems: ${t.position === "center" ? '"center"' : '"flex-start"'},
            padding: "76px 88px",
            pointerEvents: "none",
            fontFamily: '"Segoe UI Light", Inter, sans-serif',
            color: ${JSON.stringify(t.color)},
            textShadow: "0 2px 14px rgba(0, 0, 0, 0.55)",
          }}
        >
          ${t.kicker ? `<div style={{ fontSize: ${Math.max(14, Math.round(t.fontSize * 0.38))}, letterSpacing: "0.22em", opacity: 0.85 }}>${t.kicker}</div>` : ""}
          <div style={{ fontSize: ${t.fontSize}, fontWeight: 300 }}>${t.text}</div>
        </AbsoluteFill>
      </Sequence>`,
        )
        .join("\n");

      const audioBlocks = (timeline.audioTracks || [])
        .map(
          (a) => `      <Sequence
        name=${JSON.stringify(`🎵 Áudio: ${a.src}`)}
        from={${a.startFrame}}
        durationInFrames={${a.durationInFrames}}
        layout="none"
      >
        <Audio src={staticFile(${JSON.stringify(a.src)})} volume={${a.volume}} />
      </Sequence>`,
        )
        .join("\n");

      const tsx = `import React from "react";
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, staticFile } from "remotion";

export const ${compositionId}: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: ${JSON.stringify(timeline.backgroundColor)} }}>
${clipBlocks}
${textBlocks}
${audioBlocks}
    </AbsoluteFill>
  );
};
`;

      const filePath = path.join(SRC_DIR, `${compositionId}.tsx`);
      await fs.writeFile(filePath, tsx, "utf8");
      await registerCompositionInRoot({
        compositionId,
        importPath: `./${compositionId}`,
        width: timeline.width,
        height: timeline.height,
        fps: timeline.fps,
        durationInFrames: totalDurationInFrames,
      });

      return jsonText({
        ok: true,
        compositionId,
        file: `src/${compositionId}.tsx`,
        durationInFrames: totalDurationInFrames,
      });
    },
  );

  // ---------------------------------------------------------------------------
  // 4. Compositions, Frame Capture, Thumbnail Export & Async Render Queue
  // ---------------------------------------------------------------------------

  server.tool(
    "list_compositions",
    "List all Remotion compositions registered in src/Root.tsx",
    {},
    async () => {
      const { stdout } = await execFileAsync(
        npxBin(),
        ["remotion", "compositions", "src/index.ts", "--quiet"],
        { cwd: STUDIO_DIR, maxBuffer: 5 * 1024 * 1024 },
      );
      return jsonText({ studioDir: STUDIO_DIR, output: stdout.trim() });
    },
  );

  server.tool(
    "capture_frame",
    "Render a single Remotion frame for ANY composition using `remotion still` on the server SSD",
    {
      compositionId: z.string().default("TimelineEditor"),
      frame: z.number().int().min(0).default(0),
    },
    async ({ compositionId, frame }) => {
      const tmpPng = path.join(
        os.tmpdir(),
        `remotion-still-${compositionId}-${frame}-${randomUUID()}.png`,
      );
      try {
        await execFileAsync(
          npxBin(),
          [
            "remotion",
            "still",
            "src/index.ts",
            compositionId,
            tmpPng,
            `--frame=${frame}`,
          ],
          { cwd: STUDIO_DIR, maxBuffer: 10 * 1024 * 1024 },
        );
        const buf = await fs.readFile(tmpPng);
        return {
          content: [
            {
              type: "text",
              text: `Captured ${compositionId} at frame ${frame}`,
            },
            {
              type: "image",
              data: buf.toString("base64"),
              mimeType: "image/png",
            },
          ],
        };
      } finally {
        await fs.unlink(tmpPng).catch(() => {});
      }
    },
  );

  server.tool(
    "render_thumbnail",
    "Render a 1280x720 YouTube thumbnail PNG/JPEG from YouTubeThumbnail (or any still frame) and save to studio/out/ or EXPORT_DIR",
    {
      compositionId: z.string().default("YouTubeThumbnail"),
      filename: z.string().default("thumbnail.png"),
      saveToDrive: z.boolean().default(false),
      frame: z.number().int().min(0).default(0),
      props: z.record(z.any()).optional(),
    },
    async ({ compositionId, filename, saveToDrive, frame, props }) => {
      const safeName = path.basename(filename);
      const targetDir = saveToDrive ? GDRIVE_VIDEOS_DIR : OUT_DIR;
      await fs.mkdir(targetDir, { recursive: true });
      const outPath = path.join(targetDir, safeName);
      const args = [
        "remotion",
        "still",
        "src/index.ts",
        compositionId,
        outPath,
        `--frame=${frame}`,
      ];
      let tmpProps = null;
      try {
        if (props) {
          tmpProps = path.join(os.tmpdir(), `remotion-props-${randomUUID()}.json`);
          await fs.writeFile(tmpProps, JSON.stringify(props), "utf8");
          args.push(`--props=${tmpProps}`);
        }
        await execFileAsync(npxBin(), args, {
          cwd: STUDIO_DIR,
          maxBuffer: 10 * 1024 * 1024,
        });
        const buf = await fs.readFile(outPath);
        const mime = safeName.toLowerCase().endsWith(".png")
          ? "image/png"
          : "image/jpeg";
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                ok: true,
                compositionId,
                outPath,
                sizeBytes: buf.length,
              }),
            },
            {
              type: "image",
              data: buf.toString("base64"),
              mimeType: mime,
            },
          ],
        };
      } finally {
        if (tmpProps) await fs.unlink(tmpProps).catch(() => {});
      }
    },
  );

  server.tool(
    "start_render",
    "Start an asynchronous background video render on the server (ideal for long YouTube videos without HTTP timeouts) and return a jobId",
    {
      compositionId: z.string().default("TimelineEditor"),
      filename: z.string().default("output.mp4"),
      saveToDrive: z.boolean().default(false),
      codec: z
        .enum(["h264", "h265", "vp8", "vp9", "prores", "gif"])
        .optional(),
      crf: z.number().int().min(10).max(35).optional(),
      frames: z.string().regex(/^\d+(-\d+)?$/).optional(),
    },
    async ({ compositionId, filename, saveToDrive, codec, crf, frames }) => {
      const safeName = path.basename(filename);
      const targetDir = saveToDrive ? GDRIVE_VIDEOS_DIR : OUT_DIR;
      await fs.mkdir(targetDir, { recursive: true });
      const outPath = path.join(targetDir, safeName);
      const args = ["remotion", "render", "src/index.ts", compositionId, outPath];
      if (codec) args.push(`--codec=${codec}`);
      if (typeof crf === "number") args.push(`--crf=${crf}`);
      if (frames) args.push(`--frames=${frames}`);

      const jobId = randomUUID().slice(0, 8);
      const job = {
        jobId,
        compositionId,
        outPath,
        status: "running",
        progressPercent: 0,
        startedAt: Date.now(),
        finishedAt: null,
        sizeBytes: null,
        error: null,
        lastLines: [],
      };
      renderJobs.set(jobId, job);
      await persistRenderJobs(RENDER_JOBS_PATH, renderJobs).catch(() => {});

      const child = spawn(npxBin(), args, { cwd: STUDIO_DIR });
      const handleChunk = (chunk) => {
        const text = chunk.toString();
        for (const line of text.split(/\r?\n/)) {
          if (!line.trim()) continue;
          job.lastLines.push(line.trim());
          if (job.lastLines.length > 10) job.lastLines.shift();
          const pct = line.match(/(\d{1,3})%/);
          if (pct) {
            job.progressPercent = Math.min(100, Number(pct[1]));
          }
        }
      };
      child.stdout.on("data", handleChunk);
      child.stderr.on("data", handleChunk);

      child.on("close", async (code) => {
        job.finishedAt = Date.now();
        if (code === 0) {
          job.status = "completed";
          job.progressPercent = 100;
          const stat = await fs.stat(outPath).catch(() => null);
          job.sizeBytes = stat ? stat.size : null;
        } else {
          job.status = "failed";
          job.error =
            job.lastLines.slice(-3).join(" | ") || `Exited with code ${code}`;
        }
        await persistRenderJobs(RENDER_JOBS_PATH, renderJobs).catch(() => {});
      });

      child.on("error", (err) => {
        job.finishedAt = Date.now();
        job.status = "failed";
        job.error = err.message;
        persistRenderJobs(RENDER_JOBS_PATH, renderJobs).catch(() => {});
      });

      return jsonText({ jobId, status: "running", compositionId, outPath });
    },
  );

  server.tool(
    "get_render_status",
    "Check progress and output path of a background render job started with start_render",
    { jobId: z.string().min(1) },
    async ({ jobId }) => {
      const job = renderJobs.get(jobId);
      if (!job) {
        throw new Error(`Render job not found: ${jobId}`);
      }
      return jsonText({
        ...job,
        elapsedMs: (job.finishedAt || Date.now()) - job.startedAt,
      });
    },
  );

  server.tool(
    "list_render_jobs",
    "List recent asynchronous render jobs and their statuses",
    {},
    async () => {
      const jobs = Array.from(renderJobs.values()).map((j) => ({
        jobId: j.jobId,
        compositionId: j.compositionId,
        status: j.status,
        progressPercent: j.progressPercent,
        outPath: j.outPath,
        sizeBytes: j.sizeBytes,
      }));
      return jsonText({ count: jobs.length, jobs });
    },
  );

  server.tool(
    "render_video",
    "Synchronously render a short Remotion composition into studio/out/ or EXPORT_DIR (use start_render for long videos)",
    {
      compositionId: z.string().default("TimelineEditor"),
      filename: z.string().default("output.mp4"),
      saveToDrive: z.boolean().default(false),
      codec: z
        .enum(["h264", "h265", "vp8", "vp9", "prores", "gif"])
        .optional(),
      crf: z.number().int().min(10).max(35).optional(),
      frames: z.string().regex(/^\d+(-\d+)?$/).optional(),
    },
    async ({ compositionId, filename, saveToDrive, codec, crf, frames }) => {
      const safeName = path.basename(filename);
      const targetDir = saveToDrive ? GDRIVE_VIDEOS_DIR : OUT_DIR;
      await fs.mkdir(targetDir, { recursive: true });
      const outPath = path.join(targetDir, safeName);
      const args = ["remotion", "render", "src/index.ts", compositionId, outPath];
      if (codec) args.push(`--codec=${codec}`);
      if (typeof crf === "number") args.push(`--crf=${crf}`);
      if (frames) args.push(`--frames=${frames}`);
      const startedAt = Date.now();
      const { stdout } = await execFileAsync(npxBin(), args, {
        cwd: STUDIO_DIR,
        maxBuffer: 15 * 1024 * 1024,
      });
      const stat = await fs.stat(outPath);
      return jsonText({
        compositionId,
        outPath,
        sizeBytes: stat.size,
        elapsedMs: Date.now() - startedAt,
        tail: stdout.split("\n").slice(-8).join("\n"),
      });
    },
  );

  // ---------------------------------------------------------------------------
  // 5. YouTube Pack Generator & Footage Indexer
  // ---------------------------------------------------------------------------

  server.tool(
    "generate_youtube_pack",
    "Read TimelineEditor (timeline.json) and Whisper/subtitle captions to generate YouTube chapters (00:00), SEO description, title ideas, and A/B/C YouTubeThumbnail defaultProps variations",
    {
      topic: z.string().optional(),
      channelName: z.string().optional(),
      subtitleSrc: z
        .string()
        .optional()
        .describe("Optional .srt/.vtt path inside studio/public/ or IMPORT_ROOT_DIR"),
      applyToYouTubeThumbnail: z.boolean().default(false),
      variationIndex: z.number().int().min(0).max(2).default(0),
      updateThumbnailLab: z.boolean().default(true),
      savePackFile: z.boolean().default(true),
    },
    async ({
      topic,
      channelName,
      subtitleSrc,
      applyToYouTubeThumbnail,
      variationIndex,
      updateThumbnailLab,
      savePackFile,
    }) => {
      const { timeline } = await readTimeline();
      let extraCaptions = [];
      if (subtitleSrc) {
        const target = resolveMediaSource(subtitleSrc);
        const raw = await fs.readFile(target, "utf8");
        extraCaptions = parseSubtitleFile(raw, timeline.fps || 60);
      }

      const pack = generateYouTubePack(timeline, {
        topic,
        channelName,
        extraCaptions,
      });

      let appliedThumbnail = null;
      if (applyToYouTubeThumbnail) {
        const chosen = pack.thumbnailVariations[variationIndex] || pack.thumbnailVariations[0];
        if (chosen) {
          await applyYouTubeThumbnailDefaults(YOUTUBE_THUMBNAIL_TSX, chosen.props);
          appliedThumbnail = chosen;
        }
      }

      let thumbnailLabUpdated = false;
      if (updateThumbnailLab) {
        await updateThumbnailLabDefaults(THUMBNAIL_LAB_TSX, pack).catch(() => {});
        thumbnailLabUpdated = true;
      }

      let savedPackPath = null;
      if (savePackFile) {
        await fs.mkdir(OUT_DIR, { recursive: true });
        savedPackPath = path.join(OUT_DIR, "YOUTUBE_PACK.md");
        await fs.writeFile(savedPackPath, `${pack.markdown}\n`, "utf8");
      }

      return jsonText({
        ok: true,
        chaptersCount: pack.chapters.length,
        chapters: pack.chapters,
        titleIdeas: pack.titleIdeas,
        description: pack.description,
        tags: pack.tags,
        thumbnailVariations: pack.thumbnailVariations,
        appliedThumbnail,
        thumbnailLabUpdated,
        savedPackPath,
      });
    },
  );

  server.tool(
    "index_footage",
    "Index raw videos in studio/public/ (and optionally Google Drive IMPORT_ROOT_DIR) capturing duration, resolution, fps, keyframe thumbnails, and transcripts for fast search",
    {
      includeDrive: z.boolean().default(false),
      forceReindex: z.boolean().default(false),
      extractKeyframes: z.boolean().default(true),
      keyframeIntervalSec: z.number().int().min(2).max(120).default(10),
      runWhisper: z.boolean().default(false),
      whisperLanguage: z.string().default("pt"),
      whisperModel: z
        .enum(["tiny", "base", "small", "medium", "large-v3"])
        .default("small"),
    },
    async ({
      includeDrive,
      forceReindex,
      extractKeyframes,
      keyframeIntervalSec,
      runWhisper,
      whisperLanguage,
      whisperModel,
    }) => {
      await fs.mkdir(PUBLIC_DIR, { recursive: true });
      const scanDirs = [{ dir: PUBLIC_DIR, source: "public" }];
      if (includeDrive) {
        scanDirs.push({ dir: GDRIVE_VIDEOS_DIR, source: "drive" });
      }

      const { timeline } = await readTimeline();
      let whisperRunner = null;
      if (runWhisper) {
        whisperRunner = async (filePath, fps) => {
          const whisperPkgPath = path.join(
            STUDIO_DIR,
            "node_modules",
            "@remotion",
            "install-whisper-cpp",
            "dist",
            "index.js",
          );
          const whisperMod = require(whisperPkgPath);
          const tmpWav = path.join(os.tmpdir(), `remotion-idx-${randomUUID()}.wav`);
          try {
            await execFileAsync("ffmpeg", [
              "-y",
              "-i",
              filePath,
              "-ar",
              "16000",
              "-ac",
              "1",
              "-c:a",
              "pcm_s16le",
              tmpWav,
            ]);
            const transcription = await whisperMod.transcribe({
              inputPath: tmpWav,
              whisperPath: WHISPER_DIR,
              whisperCppVersion: WHISPER_CPP_VERSION,
              model: whisperModel,
              language: whisperLanguage,
              tokenLevelTimestamps: true,
            });
            const { captions } = whisperMod.toCaptions({
              whisperCppOutput: transcription,
            });
            return captions.map((cap) => ({
              startSec: Number((cap.startMs / 1000).toFixed(2)),
              endSec: Number((Math.max(cap.startMs + 500, cap.endMs) / 1000).toFixed(2)),
              text: cap.text.trim(),
            }));
          } finally {
            await fs.unlink(tmpWav).catch(() => {});
          }
        };
      }

      const indexed = await indexFootageDirectory({
        scanDirs,
        indexPath: FOOTAGE_INDEX_PATH,
        keyframesDir: FOOTAGE_KEYFRAMES_DIR,
        forceReindex,
        extractKeyframes,
        keyframeIntervalSec,
        timelineCaptions: timeline.captions || [],
        timelineClipSrc: (timeline.clips || [])[0]?.src || null,
        whisperRunner,
      });

      return jsonText({
        ok: true,
        indexPath: indexed.indexPath,
        count: indexed.count,
        reindexedCount: indexed.reindexedCount,
        reusedCount: indexed.reusedCount,
        items: indexed.items.map((item) => ({
          id: item.id,
          source: item.source,
          src: item.src,
          durationSec: item.durationSec,
          resolution: `${item.width}x${item.height}`,
          fps: item.fps,
          transcriptSource: item.transcriptSource,
          segmentsCount: item.segments.length,
          keyframesCount: item.keyframes.length,
        })),
      });
    },
  );

  server.tool(
    "search_footage",
    "Search indexed footage by spoken topic, transcript keywords, or filename (e.g. 'onde eu falei sobre MCP?')",
    {
      query: z.string().min(1),
      limit: z.number().int().min(1).max(30).default(8),
      paddingMs: z.number().int().min(0).max(5000).default(400),
    },
    async ({ query, limit, paddingMs }) => {
      const { timeline } = await readTimeline();
      const indexData = await loadFootageIndex(FOOTAGE_INDEX_PATH);
      return jsonText(
        searchFootageIndex(indexData, query, {
          limit,
          paddingMs,
          targetFps: timeline.fps || 60,
        }),
      );
    },
  );

  server.tool(
    "insert_footage_to_timeline",
    "Find the exact matching clip segment by query (or explicit src + timestamps) and insert it directly into TimelineEditor",
    {
      query: z.string().optional(),
      src: z.string().optional(),
      startSec: z.number().min(0).optional(),
      endSec: z.number().min(0).optional(),
      paddingMs: z.number().int().min(0).max(5000).default(400),
      transition: z
        .enum(["none", "fade", "slide-left", "slide-up", "zoom"])
        .default("fade"),
      zoomFocus: FocusZoomSchema.optional(),
      index: z.number().int().min(0).optional(),
    },
    async ({
      query,
      src,
      startSec,
      endSec,
      paddingMs,
      transition,
      zoomFocus,
      index,
    }) => {
      const { timeline } = await readTimeline();
      const fps = timeline.fps || 60;

      let chosenClip = null;
      let matchInfo = null;

      if (query) {
        const indexData = await loadFootageIndex(FOOTAGE_INDEX_PATH);
        const searchRes = searchFootageIndex(indexData, query, {
          limit: 1,
          paddingMs,
          targetFps: fps,
        });
        const best = searchRes.matches[0];
        if (!best) {
          throw new Error(`Nenhum trecho encontrado no índice para: "${query}"`);
        }

        let publicSrc = best.src;
        if (best.source !== "public") {
          const destName = path.basename(best.src);
          const dest = safeResolveInside(PUBLIC_DIR, destName);
          await fs.mkdir(PUBLIC_DIR, { recursive: true });
          await fs.copyFile(best.fullPath, dest);
          publicSrc = destName;
        }

        chosenClip = {
          ...best.clipPayload,
          src: publicSrc,
          transition: timeline.clips.length === 0 ? "none" : transition,
          transitionDurationFrames:
            timeline.clips.length === 0 || transition === "none" ? 0 : 14,
          ...(zoomFocus ? { zoomFocus } : {}),
        };
        matchInfo = {
          query,
          matchedText: best.matchedText,
          startSec: best.startSec,
          endSec: best.endSec,
          timestamp: best.timestamp,
        };
      } else if (src) {
        const start = startSec ?? 0;
        const end = endSec ?? start + 5;
        const trimBeforeFrames = Math.max(0, Math.round(start * fps));
        const durationInFrames = Math.max(1, Math.round((end - start) * fps));
        chosenClip = {
          id: `clip-cut-${trimBeforeFrames}`,
          src,
          trimBeforeFrames,
          durationInFrames,
          volume: 1,
          muted: false,
          playbackRate: 1,
          transition: timeline.clips.length === 0 ? "none" : transition,
          transitionDurationFrames:
            timeline.clips.length === 0 || transition === "none" ? 0 : 14,
          ...(zoomFocus ? { zoomFocus } : {}),
        };
      } else {
        throw new Error("Informe 'query' ou 'src' para inserir na TimelineEditor.");
      }

      if (typeof index === "number" && index <= timeline.clips.length) {
        timeline.clips.splice(index, 0, chosenClip);
      } else {
        timeline.clips.push(chosenClip);
      }

      const updated = await writeTimeline(timeline);
      return jsonText({
        ok: true,
        insertedClip: chosenClip,
        matchInfo,
        timeline: updated,
      });
    },
  );

  // ---------------------------------------------------------------------------
  // 6. Audio Normalization, Vertical Shorts (9:16) & Auto B-Roll/Cards
  // ---------------------------------------------------------------------------

  server.tool(
    "normalize_audio",
    "Normalize video/audio loudness to YouTube standard (-14 LUFS) with optional highpass & noise reduction into studio/public/",
    {
      src: z.string(),
      outputSrc: z.string().optional(),
      targetLufs: z.number().min(-24).max(-8).default(-14),
      denoise: z.boolean().default(false),
    },
    async ({ src, outputSrc, targetLufs, denoise }) => {
      const inputPath = safeResolveInside(PUBLIC_DIR, src);
      const ext = path.extname(src);
      const outRel = outputSrc || `${src.slice(0, -ext.length)}-normalized${ext}`;
      const outPath = safeResolveInside(PUBLIC_DIR, outRel);
      const info = await probeMedia(inputPath);
      const result = await normalizeMediaAudio({
        inputPath,
        outputPath: outPath,
        targetLufs,
        denoise,
        hasVideo: Boolean(info.video),
      });
      return jsonText({
        ok: true,
        inputSrc: src,
        outputSrc: outRel,
        ...result,
      });
    },
  );

  server.tool(
    "create_short_from_clip",
    "Create an editable 9:16 (1080x1920) Short/Reels/TikTok composition from a spoken search query or explicit video timestamps, with focus framing and word-highlighted captions",
    {
      compositionId: z
        .string()
        .regex(/^[A-Za-z][A-Za-z0-9_-]*$/)
        .default("ShortClip01"),
      query: z.string().optional(),
      src: z.string().optional(),
      startSec: z.number().min(0).optional(),
      endSec: z.number().min(0).optional(),
      topKicker: z.string().default("SHORTS · DESTAQUE"),
      headline: z.string().default("Trecho em Destaque"),
      accentColor: z.string().default("#38BDF8"),
      focusXPercent: z.number().min(0).max(100).default(50),
      focusYPercent: z.number().min(0).max(100).default(50),
      zoomScale: z.number().min(1).max(3).default(1.2),
      captionStyle: CaptionStyleEnum.default("reels-bold"),
    },
    async ({
      compositionId,
      query,
      src,
      startSec,
      endSec,
      topKicker,
      headline,
      accentColor,
      focusXPercent,
      focusYPercent,
      zoomScale,
      captionStyle,
    }) => {
      const { timeline } = await readTimeline();
      const fps = timeline.fps || 60;

      let chosenSrc = src;
      let segStartSec = startSec ?? 0;
      let segEndSec = endSec ?? segStartSec + 30;
      let matchedHeadline = headline;

      if (query) {
        const indexData = await loadFootageIndex(FOOTAGE_INDEX_PATH);
        const found = searchFootageIndex(indexData, query, {
          limit: 1,
          paddingMs: 600,
          targetFps: fps,
        });
        const best = found.matches[0];
        if (!best) {
          throw new Error(`Nenhum trecho encontrado no índice para Short: "${query}"`);
        }
        chosenSrc = best.src;
        if (best.source !== "public") {
          const destName = path.basename(best.src);
          await fs.copyFile(best.fullPath, safeResolveInside(PUBLIC_DIR, destName));
          chosenSrc = destName;
        }
        segStartSec = best.startSec;
        segEndSec = Math.min(best.startSec + 58, Math.max(best.endSec, best.startSec + 15));
        if (headline === "Trecho em Destaque") {
          matchedHeadline = best.matchedText.split(/\s+/).slice(0, 6).join(" ");
        }
      } else if (!chosenSrc) {
        const firstClip = timeline.clips[0];
        if (!firstClip) {
          throw new Error("Informe 'query' ou 'src' para gerar o Short vertical.");
        }
        chosenSrc = firstClip.src;
        segStartSec = (firstClip.trimBeforeFrames || 0) / fps;
        segEndSec = segStartSec + Math.min(45, firstClip.durationInFrames / fps);
      }

      const trimBeforeFrames = Math.max(0, Math.round(segStartSec * fps));
      const durationInFrames = Math.max(60, Math.round((segEndSec - segStartSec) * fps));

      const sliceCaptions = (timeline.captions || [])
        .filter((c) => {
          const capEnd = c.startFrame + c.durationInFrames;
          return capEnd > trimBeforeFrames && c.startFrame < trimBeforeFrames + durationInFrames;
        })
        .map((c, idx) => {
          const relStart = Math.max(0, c.startFrame - trimBeforeFrames);
          const relEnd = Math.min(durationInFrames, c.startFrame + c.durationInFrames - trimBeforeFrames);
          return {
            id: `short-cap-${idx + 1}`,
            text: c.text,
            startFrame: relStart,
            durationInFrames: Math.max(1, relEnd - relStart),
            highlightColor: accentColor,
            style: captionStyle,
            ...(c.words
              ? {
                  words: c.words.map((w) => ({
                    word: w.word,
                    startFrame: Math.max(0, w.startFrame - trimBeforeFrames),
                    endFrame: Math.max(1, w.endFrame - trimBeforeFrames),
                  })),
                }
              : {}),
          };
        });

      const defaultsObj = {
        videoSrc: chosenSrc,
        trimBeforeFrames,
        durationInFrames,
        topKicker,
        headline: matchedHeadline,
        accentColor,
        focusXPercent,
        focusYPercent,
        zoomScale,
        captionStyle,
        volume: 1,
        muted: false,
        captions: sliceCaptions,
      };

      const schemaExport = `${compositionId}Schema`;
      const defaultsExport = `${compositionId}Defaults`;
      const code = `import React from "react";
import {
  ShortVertical,
  type ShortVerticalProps,
  ShortVerticalSchema,
} from "./components/presets/ShortVertical";

export const ${schemaExport} = ShortVerticalSchema;

export const ${defaultsExport}: ShortVerticalProps = ${JSON.stringify(defaultsObj, null, 2)};

export const ${compositionId}: React.FC<ShortVerticalProps> = (props) => {
  return <ShortVertical {...props} />;
};
`;

      const compFile = path.join(SRC_DIR, `${compositionId}.tsx`);
      await fs.writeFile(compFile, code, "utf8");
      await registerCompositionInRoot({
        compositionId,
        importPath: `./${compositionId}`,
        width: 1080,
        height: 1920,
        fps,
        durationInFrames,
        schemaExport,
        defaultsExport,
      });

      return jsonText({
        ok: true,
        compositionId,
        file: `src/${compositionId}.tsx`,
        width: 1080,
        height: 1920,
        durationInFrames,
        captionsIncluded: sliceCaptions.length,
        props: defaultsObj,
      });
    },
  );

  server.tool(
    "suggest_broll_and_cards",
    "Cross-reference Whisper captions with tech keywords, metrics, and footage-index.json to suggest or apply timed MinimalistTextOverlay cards and B-roll cuts",
    {
      extraKeywords: z.array(z.string()).default([]),
      minGapFrames: z.number().int().min(30).max(1800).default(180),
      applyCardsToTimeline: z.boolean().default(false),
    },
    async ({ extraKeywords, minGapFrames, applyCardsToTimeline }) => {
      const { timeline } = await readTimeline();
      let footageIndex = null;
      try {
        footageIndex = await loadFootageIndex(FOOTAGE_INDEX_PATH);
      } catch {
        // Footage index optional
      }

      const suggestions = suggestCardsAndBroll({
        timeline,
        footageIndex,
        extraKeywords,
        minGapFrames,
      });

      let applied = null;
      if (applyCardsToTimeline && suggestions.length > 0) {
        const existingIds = new Set((timeline.texts || []).map((t) => t.id));
        for (const s of suggestions) {
          if (!existingIds.has(s.textOverlay.id)) {
            timeline.texts.push(s.textOverlay);
          }
        }
        applied = await writeTimeline(timeline);
      }

      return jsonText({
        ok: true,
        suggestionsCount: suggestions.length,
        suggestions,
        applied,
      });
    },
  );

  return server;
}

const httpServer = createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, mcp-session-id, Accept",
  );

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const pathname = new URL(req.url ?? "/", "http://localhost").pathname;

  if (pathname === "/health" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        server: "remotion-studio-mcp",
        version: "3.0.0",
        authEnabled: Boolean(MCP_AUTH_TOKEN),
        studioDir: STUDIO_DIR,
        timelinePath: TIMELINE_PATH,
        uptimeSec: Math.round(process.uptime()),
      }),
    );
    return;
  }

  if (pathname !== "/mcp") {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not Found. Use /mcp or /health." }));
    return;
  }

  if (!isAuthorized(req)) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Unauthorized: invalid or missing Bearer token" }));
    return;
  }

  const mcpServer = createMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on("close", () => {
    transport.close().catch(() => {});
    mcpServer.close().catch(() => {});
  });

  try {
    await mcpServer.connect(transport);
    await transport.handleRequest(req, res);
  } catch (error) {
    console.error("MCP request error:", error);
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Internal Server Error" }));
    }
  }
});

await loadPersistedJobs(RENDER_JOBS_PATH, renderJobs);

httpServer.listen(PORT, HOST, () => {
  console.log(
    `remotion-studio-mcp v3.0.0 listening on http://${HOST}:${PORT}/mcp (STUDIO_DIR=${STUDIO_DIR}, auth=${Boolean(MCP_AUTH_TOKEN)})`,
  );
});
