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

export const MinimalIntroOutroSchema = z.object({
  kicker: z.string(),
  title: z.string(),
  subtitle: z.string(),
  backgroundColor: z.string(),
  textColor: z.string(),
  accentColor: z.string(),
});

export type MinimalIntroOutroProps = z.infer<typeof MinimalIntroOutroSchema>;

export const MinimalIntroOutroDefaults: MinimalIntroOutroProps = {
  kicker: "SETUP & ROTINA",
  title: "Kyouz Studio",
  subtitle: "YouTube · Minimalista",
  backgroundColor: "#0D0E11",
  textColor: "#F4F1EA",
  accentColor: "rgba(244, 241, 234, 0.5)",
};

export const MinimalIntroOutro: React.FC<MinimalIntroOutroProps> = ({
  kicker,
  title,
  subtitle,
  backgroundColor,
  textColor,
  accentColor,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const enter = interpolate(frame, [0, 24], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const exit = interpolate(
    frame,
    [Math.max(0, durationInFrames - 22), durationInFrames],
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
    <AbsoluteFill style={{ backgroundColor }}>
      <Sequence name={`✨ Cartão: ${title}`} durationInFrames={durationInFrames}>
        <AbsoluteFill
          style={{
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "column",
            gap: 14,
            opacity,
            transform: `translateY(${slideY}px)`,
            fontFamily: '"Segoe UI Light", Inter, sans-serif',
          }}
        >
          {kicker ? (
            <div
              style={{
                fontSize: 16,
                letterSpacing: "0.28em",
                textTransform: "uppercase",
                color: "rgba(200, 192, 180, 0.8)",
              }}
            >
              {kicker}
            </div>
          ) : null}
          <div
            style={{
              fontSize: 76,
              fontWeight: 300,
              letterSpacing: "0.18em",
              color: textColor,
            }}
          >
            {title}
          </div>
          {subtitle ? (
            <>
              <div
                style={{
                  width: 48,
                  height: 1.5,
                  backgroundColor: accentColor,
                }}
              />
              <div
                style={{
                  fontSize: 20,
                  letterSpacing: "0.12em",
                  color: "rgba(180, 186, 194, 0.85)",
                }}
              >
                {subtitle}
              </div>
            </>
          ) : null}
        </AbsoluteFill>
      </Sequence>
    </AbsoluteFill>
  );
};
