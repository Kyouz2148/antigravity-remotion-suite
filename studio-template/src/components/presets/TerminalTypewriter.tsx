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

export const TerminalTypewriterSchema = z.object({
  title: z.string(),
  prompt: z.string(),
  command: z.string(),
  outputLines: z.array(z.string()),
  accentColor: z.string(),
  backgroundColor: z.string(),
  fontSize: z.number().min(14).max(48),
});

export type TerminalTypewriterProps = z.infer<typeof TerminalTypewriterSchema>;

export const TerminalTypewriterDefaults: TerminalTypewriterProps = {
  title: "zsh — ~/projetos/api",
  prompt: "kyouz@dev:~$",
  command: "log-to-openapi record --target http://localhost:3000 --port 4000",
  outputLines: [
    "✔ Proxy QA ativo em http://127.0.0.1:4000 -> http://localhost:3000",
    "[1] POST /users -> 201 (18ms)",
    "[2] GET  /users/101 -> 200 (6ms)",
    "✔ Gerados: openapi.json, collection.postman.json, api.smoke.test.mjs",
  ],
  accentColor: "#38BDF8",
  backgroundColor: "#0D0E11",
  fontSize: 22,
};

export const TerminalTypewriter: React.FC<TerminalTypewriterProps> = ({
  title,
  prompt,
  command,
  outputLines,
  accentColor,
  backgroundColor,
  fontSize,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const windowFade = interpolate(frame, [0, 14], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  const typingDuration = Math.min(90, Math.max(24, command.length * 1.4));
  const typedCount = Math.floor(
    interpolate(frame, [12, 12 + typingDuration], [0, command.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );
  const typedCommand = command.slice(0, typedCount);
  const cursorVisible = Math.floor(frame / 15) % 2 === 0;
  const outputStartFrame = 18 + typingDuration;

  return (
    <AbsoluteFill
      style={{
        backgroundColor,
        justifyContent: "center",
        alignItems: "center",
        padding: 84,
      }}
    >
      <Sequence name={`⌨️ Terminal: ${command}`} durationInFrames={durationInFrames}>
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            padding: 84,
            opacity: windowFade,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 1480,
              backgroundColor: "#14161D",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 14,
              boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
              overflow: "hidden",
              fontFamily: '"Cascadia Code", "Fira Code", Consolas, monospace',
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "14px 20px",
                backgroundColor: "#1B1E28",
                borderBottom: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              <span style={{ width: 12, height: 12, borderRadius: 99, backgroundColor: "#EF4444" }} />
              <span style={{ width: 12, height: 12, borderRadius: 99, backgroundColor: "#F59E0B" }} />
              <span style={{ width: 12, height: 12, borderRadius: 99, backgroundColor: "#10B981" }} />
              <span style={{ marginLeft: 12, color: "rgba(226,232,240,0.7)", fontSize: 15 }}>
                {title}
              </span>
            </div>

            <div style={{ padding: "28px 34px", fontSize, lineHeight: 1.55, color: "#E2E8F0" }}>
              <div>
                <span style={{ color: accentColor, fontWeight: 700, marginRight: 12 }}>
                  {prompt}
                </span>
                <span>{typedCommand}</span>
                {typedCount < command.length && (
                  <span
                    style={{
                      display: "inline-block",
                      width: 10,
                      height: fontSize * 0.95,
                      backgroundColor: accentColor,
                      marginLeft: 4,
                      verticalAlign: "middle",
                      opacity: cursorVisible ? 1 : 0,
                    }}
                  />
                )}
              </div>

              {outputLines.map((line, idx) => {
                const lineDelay = outputStartFrame + idx * 14;
                const lineOpacity = interpolate(frame, [lineDelay, lineDelay + 10], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                });
                const isSuccess = line.trim().startsWith("✔");
                return (
                  <div
                    key={`${idx}-${line}`}
                    style={{
                      marginTop: idx === 0 ? 18 : 6,
                      opacity: lineOpacity,
                      color: isSuccess ? "#34D399" : "rgba(226, 232, 240, 0.86)",
                    }}
                  >
                    {line}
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
