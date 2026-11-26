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

export const FocusZoomFrameSchema = z.object({
  targetScale: z.number().min(1).max(3),
  focusXPercent: z.number().min(0).max(100),
  focusYPercent: z.number().min(0).max(100),
  easeFrames: z.number().int().min(1).max(90),
  label: z.string(),
});

export type FocusZoomFrameProps = z.infer<typeof FocusZoomFrameSchema>;

export const FocusZoomFrameDefaults: FocusZoomFrameProps = {
  targetScale: 1.35,
  focusXPercent: 50,
  focusYPercent: 50,
  easeFrames: 24,
  label: "Área em Destaque",
};

export const FocusZoomFrame: React.FC<
  FocusZoomFrameProps & { readonly children?: React.ReactNode }
> = ({
  targetScale,
  focusXPercent,
  focusYPercent,
  easeFrames,
  label,
  children,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const zoomIn = interpolate(frame, [0, easeFrames], [1, targetScale], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const zoomOut = interpolate(
    frame,
    [Math.max(0, durationInFrames - easeFrames), durationInFrames],
    [targetScale, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    },
  );
  const scale =
    frame > durationInFrames - easeFrames ? zoomOut : zoomIn;

  return (
    <Sequence name={`🔍 Zoom: ${label}`} durationInFrames={durationInFrames}>
      <AbsoluteFill
        style={{
          transform: `scale(${scale})`,
          transformOrigin: `${focusXPercent}% ${focusYPercent}%`,
        }}
      >
        {children ?? (
          <AbsoluteFill
            style={{
              backgroundColor: "#111318",
              alignItems: "center",
              justifyContent: "center",
              color: "#E2E8F0",
              fontFamily: '"Segoe UI", Inter, sans-serif',
              fontSize: 32,
            }}
          >
            {label} ({targetScale.toFixed(2)}x)
          </AbsoluteFill>
        )}
      </AbsoluteFill>
    </Sequence>
  );
};
