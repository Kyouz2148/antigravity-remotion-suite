import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { normalizeForSearch } from "./ytPackGenerator.js";
import { searchFootageIndex } from "./footageIndexer.js";

const execFileAsync = promisify(execFile);

const KNOWN_TECH_TERMS = [
  "MCP",
  "Remotion",
  "Docker",
  "OpenAPI",
  "Swagger",
  "Whisper",
  "FFmpeg",
  "GitHub",
  "GitLab",
  "ShardCloud",
  "Postgres",
  "Supabase",
  "Node.js",
  "TypeScript",
  "TypeScript",
  "CLI",
  "Postman",
  "Excalidraw",
  "Antigravity",
  "Shorts",
  "YouTube",
];

/**
 * Load persisted render jobs from disk and mark stale `running` entries as `interrupted`.
 * @param {string} jobsFilePath
 * @param {Map<string, object>} renderJobs
 */
export async function loadPersistedJobs(jobsFilePath, renderJobs) {
  try {
    const raw = await fs.readFile(jobsFilePath, "utf8");
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed.jobs || [];
    for (const job of list) {
      if (!job?.jobId) continue;
      if (job.status === "running") {
        job.status = "interrupted";
        job.error = job.error || "Server restarted while render job was running";
        job.finishedAt = job.finishedAt || Date.now();
      }
      renderJobs.set(job.jobId, job);
    }
  } catch {
    // No persisted jobs yet
  }
}

/**
 * Atomically persist recent render jobs (capped at 50) to JSON on disk.
 * @param {string} jobsFilePath
 * @param {Map<string, object>} renderJobs
 */
export async function persistRenderJobs(jobsFilePath, renderJobs) {
  await fs.mkdir(path.dirname(jobsFilePath), { recursive: true });
  const list = Array.from(renderJobs.values()).slice(-50);
  const tmp = `${jobsFilePath}.tmp-${randomUUID()}`;
  await fs.writeFile(
    tmp,
    `${JSON.stringify({ updatedAt: new Date().toISOString(), jobs: list }, null, 2)}\n`,
    "utf8",
  );
  await fs.rename(tmp, jobsFilePath);
}

/**
 * Normalize audio loudness to YouTube standard (-14 LUFS) with optional highpass & afftdn denoise.
 * Keeps video stream copied untouched (`-c:v copy`) for maximum speed.
 * @param {object} params
 */
export async function normalizeMediaAudio({
  inputPath,
  outputPath,
  targetLufs = -14,
  denoise = false,
  hasVideo = true,
}) {
  const filters = ["highpass=f=80"];
  if (denoise) {
    filters.push("afftdn=nf=-25");
  }
  filters.push(`loudnorm=I=${targetLufs}:TP=-1.5:LRA=11`);

  const args = ["-y", "-i", inputPath];
  if (hasVideo) {
    args.push("-c:v", "copy");
  }
  args.push("-af", filters.join(","));

  const ext = path.extname(outputPath).toLowerCase();
  if (ext === ".mp4" || ext === ".mov" || ext === ".m4a") {
    args.push("-c:a", "aac", "-b:a", "192k");
  }
  args.push(outputPath);

  await execFileAsync("ffmpeg", args, { maxBuffer: 15 * 1024 * 1024 });
  const stat = await fs.stat(outputPath);
  return {
    outputPath,
    sizeBytes: stat.size,
    filters: filters.join(","),
  };
}

/**
 * Build word-by-word synced timeline captions from Whisper caption chunks/tokens.
 * Groups tokens into readable chunks while preserving per-word timing when available.
 * @param {Array<object>} whisperCaptions
 * @param {number} fps
 * @param {string} [style="minimal-bottom"]
 */
export function buildWordSyncedCaptions(
  whisperCaptions = [],
  fps = 60,
  style = "minimal-bottom",
) {
  return whisperCaptions.map((cap, idx) => {
    const startFrame = Math.max(0, Math.round((cap.startMs / 1000) * fps));
    const endFrame = Math.max(
      startFrame + 1,
      Math.round((cap.endMs / 1000) * fps),
    );
    const cleanText = String(cap.text || "").trim();
    const rawTokens = Array.isArray(cap.tokens) ? cap.tokens : null;

    let words = [];
    if (rawTokens && rawTokens.length > 0) {
      words = rawTokens
        .map((tok) => ({
          word: String(tok.text || tok.word || "").trim(),
          startFrame: Math.max(
            startFrame,
            Math.round(((tok.timestamps?.from ?? cap.startMs) / 1000) * fps),
          ),
          endFrame: Math.max(
            startFrame + 1,
            Math.round(((tok.timestamps?.to ?? cap.endMs) / 1000) * fps),
          ),
        }))
        .filter((w) => w.word && !w.word.startsWith("["));
    }

    if (words.length === 0) {
      const splitWords = cleanText.split(/\s+/).filter(Boolean);
      const total = Math.max(1, endFrame - startFrame);
      const slice = total / Math.max(1, splitWords.length);
      words = splitWords.map((word, wIdx) => ({
        word,
        startFrame: startFrame + Math.floor(wIdx * slice),
        endFrame: Math.max(
          startFrame + Math.floor(wIdx * slice) + 1,
          startFrame + Math.ceil((wIdx + 1) * slice),
        ),
      }));
    }

    return {
      id: `cap-${idx + 1}`,
      text: cleanText,
      startFrame,
      durationInFrames: Math.max(1, endFrame - startFrame),
      style,
      words,
    };
  });
}

/**
 * Update `ThumbnailLabDefaults` inside `ThumbnailLab.tsx` with the 3 variations from `generateYouTubePack`.
 * @param {string} tsxFilePath
 * @param {object} pack
 */
export async function updateThumbnailLabDefaults(tsxFilePath, pack) {
  const original = await fs.readFile(tsxFilePath, "utf8");
  const pattern =
    /export const ThumbnailLabDefaults:\s*ThumbnailLabProps\s*=\s*\{[\s\S]*?\n\};/;
  if (!pattern.test(original)) {
    throw new Error(
      `Could not find ThumbnailLabDefaults in ${path.basename(tsxFilePath)}`,
    );
  }
  const vars = pack.thumbnailVariations || [];
  const nextDefaults = {
    headerTitle: `ThumbnailLab · ${pack.titleIdeas?.[0] || "A/B/C Compare"}`,
    variantA: vars[0]?.props,
    variantB: vars[1]?.props || vars[0]?.props,
    variantC: vars[2]?.props || vars[0]?.props,
  };
  const replacement = `export const ThumbnailLabDefaults: ThumbnailLabProps = ${JSON.stringify(nextDefaults, null, 2)};`;
  await fs.writeFile(tsxFilePath, original.replace(pattern, replacement), "utf8");
  return nextDefaults;
}

/**
 * Cross-reference spoken captions with tech terms, metrics, and indexed B-roll clips
 * to propose timed MinimalistTextOverlay cards and B-roll insertions.
 * @param {object} params
 */
export function suggestCardsAndBroll({
  timeline,
  footageIndex = null,
  extraKeywords = [],
  minGapFrames = 180,
}) {
  const fps = timeline.fps || 60;
  const captions = timeline.captions || [];
  const targetTerms = [
    ...KNOWN_TECH_TERMS,
    ...extraKeywords.filter(Boolean),
  ];
  const metricRe = /\b(\d+(?:x|%|ms|s|gb|mb|k)|v\d+\.\d+(?:\.\d+)?)\b/i;

  const suggestions = [];
  let lastAcceptedFrame = -minGapFrames;

  for (let i = 0; i < captions.length; i++) {
    const cap = captions[i];
    if ((cap.startFrame || 0) - lastAcceptedFrame < minGapFrames) {
      continue;
    }

    const capText = String(cap.text || "");
    const normCap = normalizeForSearch(capText);
    const matchedTerm = targetTerms.find((term) =>
      normCap.includes(normalizeForSearch(term)),
    );
    const metricMatch = capText.match(metricRe);

    if (!matchedTerm && !metricMatch) {
      continue;
    }

    const kicker = matchedTerm ? matchedTerm.toUpperCase() : "DESTAQUE";
    const cardTitle = metricMatch
      ? `${metricMatch[1]} · ${capText.split(/\s+/).slice(0, 5).join(" ")}`
      : `${matchedTerm}: ${capText.split(/\s+/).slice(0, 5).join(" ")}`;

    let brollMatch = null;
    if (footageIndex && matchedTerm) {
      const found = searchFootageIndex(footageIndex, matchedTerm, {
        limit: 1,
        targetFps: fps,
      });
      brollMatch = found.matches[0] || null;
    }

    suggestions.push({
      captionId: cap.id,
      startFrame: cap.startFrame,
      durationInFrames: Math.min(240, Math.max(120, cap.durationInFrames || 150)),
      matchedKeyword: matchedTerm || metricMatch?.[1] || "",
      textOverlay: {
        id: `auto-card-${cap.startFrame}`,
        kicker,
        text: cardTitle.length > 44 ? `${cardTitle.slice(0, 41)}...` : cardTitle,
        startFrame: cap.startFrame,
        durationInFrames: 150,
        position: "bottom-left",
        animation: "fade-slide",
        color: "#F4F1EA",
        fontSize: 42,
      },
      brollMatch: brollMatch
        ? {
            src: brollMatch.src,
            timestamp: brollMatch.timestamp,
            clipPayload: brollMatch.clipPayload,
          }
        : null,
    });

    lastAcceptedFrame = cap.startFrame;
  }

  return suggestions;
}
