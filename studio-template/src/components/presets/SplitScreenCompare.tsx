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

export const SplitScreenCompareSchema = z.object({
  leftTag: z.string(),
  leftTitle: z.string(),
  leftDetails: z.string(),
  leftBgColor: z.string(),
  rightTag: z.string(),
  rightTitle: z.string(),
  rightDetails: z.string(),
  rightBgColor: z.string(),
  accentColor: z.string(),
});

export type SplitScreenCompareProps = z.infer<typeof SplitScreenCompareSchema>;

export const SplitScreenCompareDefaults: SplitScreenCompareProps = {
  leftTag: "ANTES",
  leftTitle: "Timeline Genérica",
  leftDetails: "Blocos <Sequence> sem nome e props fixas no código",
  leftBgColor: "#14161D",
  rightTag: "DEPOIS",
  rightTitle: "Timeline Nomeada + Props",
  rightDetails: "Faixas em PT-BR editáveis ao vivo no Remotion Studio",
  rightBgColor: "#0D1824",
  accentColor: "#38BDF8",
};

export const SplitScreenCompare: React.FC<SplitScreenCompareProps> = ({
  leftTag,
  leftTitle,
  leftDetails,
  leftBgColor,
  rightTag,
  rightTitle,
  rightDetails,
  rightBgColor,
  accentColor,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const revealRight = interpolate(frame, [16, 44], [100, 50], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  return (
    <AbsoluteFill style={{ backgroundColor: leftBgColor }}>
      <Sequence name={`⚖️ Comparação: ${leftTitle} vs ${rightTitle}`} durationInFrames={durationInFrames}>
        <AbsoluteFill style={{ display: "flex", flexDirection: "row" }}>
          <div
            style={{
              width: "50%",
              height: "100%",
              backgroundColor: leftBgColor,
              padding: "96px 72px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              fontFamily: '"Segoe UI", Inter, sans-serif',
            }}
          >
            <div
              style={{
                fontSize: 16,
                fontWeight: 700,
                letterSpacing: "0.18em",
                color: "rgba(248, 113, 113, 0.92)",
                marginBottom: 14,
              }}
            >
              {leftTag}
            </div>
            <div style={{ fontSize: 50, fontWeight: 700, color: "#F8FAFC", lineHeight: 1.15 }}>
              {leftTitle}
            </div>
            <div style={{ marginTop: 18, fontSize: 24, color: "rgba(226, 232, 240, 0.78)", lineHeight: 1.45 }}>
              {leftDetails}
            </div>
          </div>

          <div
            style={{
              width: "50%",
              height: "100%",
              backgroundColor: rightBgColor,
              padding: "96px 72px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              fontFamily: '"Segoe UI", Inter, sans-serif',
              borderLeft: `3px solid ${accentColor}`,
              clipPath: `inset(0 0 0 ${Math.max(0, revealRight - 50)}%)`,
            }}
          >
            <div
              style={{
                fontSize: 16,
                fontWeight: 700,
                letterSpacing: "0.18em",
                color: accentColor,
                marginBottom: 14,
              }}
            >
              {rightTag}
            </div>
            <div style={{ fontSize: 50, fontWeight: 700, color: "#F8FAFC", lineHeight: 1.15 }}>
              {rightTitle}
            </div>
            <div style={{ marginTop: 18, fontSize: 24, color: "rgba(226, 232, 240, 0.88)", lineHeight: 1.45 }}>
              {rightDetails}
            </div>
          </div>
        </AbsoluteFill>
      </Sequence>
    </AbsoluteFill>
  );
};
