import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type {
  CaptionStyle,
  CaptionWord,
  TimelineCaption,
} from "../data/timelineSchema";

function resolveWordTimings(
  caption: TimelineCaption,
  durationInFrames: number,
): readonly CaptionWord[] {
  if (caption.words && caption.words.length > 0) {
    return caption.words;
  }
  const tokens = caption.text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const slice = Math.max(1, durationInFrames / tokens.length);
  return tokens.map((word, idx) => {
    const startFrame = caption.startFrame + Math.round(idx * slice);
    const endFrame = Math.max(
      startFrame + 1,
      caption.startFrame + Math.round((idx + 1) * slice),
    );
    return {
      word,
      startFrame,
      endFrame,
    };
  });
}

export const CaptionRenderer: React.FC<{
  readonly caption: TimelineCaption;
  readonly defaultStyle?: CaptionStyle;
  readonly bottomOffset?: number;
  readonly fontSize?: number;
}> = ({
  caption,
  defaultStyle = "minimal-bottom",
  bottomOffset = 64,
  fontSize,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const styleVariant = caption.style ?? defaultStyle;
  const highlight = caption.highlightColor ?? "#38BDF8";
  const globalFrame = caption.startFrame + frame;
  const words = resolveWordTimings(caption, durationInFrames);

  const fadeIn = interpolate(frame, [0, 5], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fadeOut = interpolate(
    frame,
    [Math.max(0, durationInFrames - 5), durationInFrames],
    [1, 0],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );

  const resolvedFontSize =
    fontSize ??
    (styleVariant === "reels-bold" ? 46 : styleVariant === "pill-box" ? 38 : 34);

  const containerStyle: React.CSSProperties =
    styleVariant === "reels-bold"
      ? {
          maxWidth: "86%",
          textAlign: "center",
          fontFamily: '"Segoe UI", Inter, -apple-system, sans-serif',
          fontSize: resolvedFontSize,
          fontWeight: 800,
          textTransform: "uppercase",
          letterSpacing: "0.02em",
          lineHeight: 1.2,
          textShadow: "0 4px 18px rgba(0, 0, 0, 0.9), 0 2px 4px rgba(0, 0, 0, 0.9)",
        }
      : styleVariant === "pill-box"
        ? {
            backgroundColor: "rgba(13, 14, 17, 0.86)",
            border: "1px solid rgba(255, 255, 255, 0.16)",
            borderRadius: 999,
            padding: "12px 26px",
            maxWidth: "84%",
            textAlign: "center",
            fontFamily: '"Segoe UI", Inter, -apple-system, sans-serif',
            fontSize: resolvedFontSize,
            fontWeight: 600,
            lineHeight: 1.25,
            boxShadow: "0 12px 30px rgba(0, 0, 0, 0.45)",
          }
        : {
            backgroundColor: "rgba(13, 14, 17, 0.78)",
            border: "1px solid rgba(255, 255, 255, 0.14)",
            borderRadius: 10,
            padding: "10px 22px",
            maxWidth: "78%",
            textAlign: "center",
            fontFamily: '"Segoe UI", Inter, -apple-system, sans-serif',
            fontSize: resolvedFontSize,
            fontWeight: 500,
            lineHeight: 1.3,
            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.35)",
          };

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: bottomOffset,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        opacity: Math.min(fadeIn, fadeOut),
      }}
    >
      <div
        style={{
          ...containerStyle,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          columnGap: styleVariant === "reels-bold" ? 18 : 12,
          rowGap: 6,
        }}
      >
        {words.map((w, idx) => {
          const isActive =
            globalFrame >= w.startFrame && globalFrame < w.endFrame;
          const isSpoken = globalFrame >= w.endFrame;

          if (styleVariant === "pill-box") {
            return (
              <span
                key={`${w.word}-${idx}`}
                style={{
                  display: "inline-block",
                  padding: isActive ? "2px 10px" : "2px 4px",
                  borderRadius: 8,
                  backgroundColor: isActive ? highlight : "transparent",
                  color: isActive ? "#0D0E11" : isSpoken ? "#F8FAFC" : "rgba(248, 250, 252, 0.72)",
                  transform: isActive ? "scale(1.06)" : "scale(1)",
                }}
              >
                {w.word}
              </span>
            );
          }

          return (
            <span
              key={`${w.word}-${idx}`}
              style={{
                display: "inline-block",
                color: isActive
                  ? highlight
                  : isSpoken
                    ? "#F8FAFC"
                    : "rgba(248, 250, 252, 0.72)",
                transform:
                  isActive && styleVariant === "reels-bold"
                    ? "translateY(-3px) scale(1.04)"
                    : "scale(1)",
              }}
            >
              {w.word}
            </span>
          );
        })}
      </div>
    </div>
  );
};
