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

export const LowerThirdMinimalSchema = z.object({
  tag: z.string(),
  title: z.string(),
  subtitle: z.string(),
  accentColor: z.string(),
  position: z.enum(["bottom-left", "top-left"]),
});

export type LowerThirdMinimalProps = z.infer<typeof LowerThirdMinimalSchema>;

export const LowerThirdMinimalDefaults: LowerThirdMinimalProps = {
  tag: "CAPÍTULO 01",
  title: "Título do Tópico",
  subtitle: "Subtítulo minimalista explicativo",
  accentColor: "#38BDF8",
  position: "bottom-left",
};

export const LowerThirdMinimal: React.FC<LowerThirdMinimalProps> = ({
  tag,
  title,
  subtitle,
  accentColor,
  position,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const enter = interpolate(frame, [0, 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const exit = interpolate(
    frame,
    [Math.max(0, durationInFrames - 16), durationInFrames],
    [1, 0],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.in(Easing.cubic),
    },
  );
  const opacity = Math.min(enter, exit);
  const slideY = interpolate(enter, [0, 1], [14, 0]);

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <Sequence name={`🏷️ Tarja: ${title}`} durationInFrames={durationInFrames}>
        <div
          style={{
            position: "absolute",
            left: 72,
            ...(position === "top-left" ? { top: 64 } : { bottom: 72 }),
            opacity,
            transform: `translateY(${slideY}px)`,
            backgroundColor: "rgba(13, 14, 17, 0.78)",
            border: "1px solid rgba(255, 255, 255, 0.12)",
            borderLeft: `3px solid ${accentColor}`,
            borderRadius: 10,
            padding: "14px 20px",
            maxWidth: 520,
            fontFamily:
              '"Segoe UI", Inter, -apple-system, BlinkMacSystemFont, sans-serif',
          }}
        >
          {tag ? (
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: accentColor,
                marginBottom: 4,
              }}
            >
              {tag}
            </div>
          ) : null}
          <div
            style={{
              fontSize: 24,
              fontWeight: 600,
              color: "#F8FAFC",
              lineHeight: 1.2,
            }}
          >
            {title}
          </div>
          {subtitle ? (
            <div
              style={{
                fontSize: 14,
                color: "rgba(226, 232, 240, 0.8)",
                marginTop: 4,
              }}
            >
              {subtitle}
            </div>
          ) : null}
        </div>
      </Sequence>
    </AbsoluteFill>
  );
};
