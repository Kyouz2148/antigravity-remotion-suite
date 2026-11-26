import React from "react";
import {
  AbsoluteFill,
  Easing,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { z } from "zod";

export const CodeBlockRevealSchema = z.object({
  filename: z.string(),
  language: z.string(),
  code: z.string(),
  highlightLine: z.number().int().min(0),
  accentColor: z.string(),
  backgroundColor: z.string(),
  fontSize: z.number().min(14).max(40),
});

export type CodeBlockRevealProps = z.infer<typeof CodeBlockRevealSchema>;

export const CodeBlockRevealDefaults: CodeBlockRevealProps = {
  filename: "src/server.ts",
  language: "TypeScript",
  code: `import { craftRelease } from "kyouz-release-crafter";

const release = await craftRelease({
  from: "v1.0.0",
  to: "HEAD",
  lang: "pt",
});

console.log(release.version, release.summaryPath);`,
  highlightLine: 3,
  accentColor: "#38BDF8",
  backgroundColor: "#0D0E11",
  fontSize: 22,
};

export const CodeBlockReveal: React.FC<CodeBlockRevealProps> = ({
  filename,
  language,
  code,
  highlightLine,
  accentColor,
  backgroundColor,
  fontSize,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const lines = code.split(/\r?\n/);
  const enter = interpolate(frame, [0, 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor,
        justifyContent: "center",
        alignItems: "center",
        padding: 84,
      }}
    >
      <Sequence name={`💻 Código: ${filename}`} durationInFrames={durationInFrames}>
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            padding: 84,
            opacity: enter,
            transform: `translateY(${interpolate(enter, [0, 1], [16, 0])}px)`,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 1460,
              backgroundColor: "#14161D",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 14,
              overflow: "hidden",
              boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "14px 24px",
                backgroundColor: "#1B1E28",
                borderBottom: "1px solid rgba(255,255,255,0.08)",
                fontFamily: '"Segoe UI", Inter, sans-serif',
              }}
            >
              <span style={{ color: "#F8FAFC", fontSize: 17, fontWeight: 600 }}>
                {filename}
              </span>
              <span
                style={{
                  color: accentColor,
                  fontSize: 13,
                  fontWeight: 600,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                }}
              >
                {language}
              </span>
            </div>

            <div
              style={{
                padding: "24px 0",
                fontFamily: '"Cascadia Code", "Fira Code", Consolas, monospace',
                fontSize,
                lineHeight: 1.6,
              }}
            >
              {lines.map((line, index) => {
                const lineNum = index + 1;
                const isHighlighted = highlightLine === lineNum;
                const lineOpacity = interpolate(
                  frame,
                  [10 + index * 4, 22 + index * 4],
                  [0.2, 1],
                  { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
                );

                return (
                  <div
                    key={`${lineNum}-${line}`}
                    style={{
                      display: "flex",
                      padding: "2px 28px",
                      backgroundColor: isHighlighted
                        ? "rgba(56, 189, 248, 0.14)"
                        : "transparent",
                      borderLeft: isHighlighted
                        ? `4px solid ${accentColor}`
                        : "4px solid transparent",
                      opacity: highlightLine > 0 && !isHighlighted ? lineOpacity * 0.65 : lineOpacity,
                    }}
                  >
                    <span
                      style={{
                        width: 48,
                        color: isHighlighted ? accentColor : "rgba(148, 163, 184, 0.55)",
                        userSelect: "none",
                      }}
                    >
                      {lineNum}
                    </span>
                    <span style={{ color: "#E2E8F0", whiteSpace: "pre-wrap" }}>
                      {line || " "}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </AbsoluteFill>
      </Sequence>
    </AbsoluteFill>
  );
};
