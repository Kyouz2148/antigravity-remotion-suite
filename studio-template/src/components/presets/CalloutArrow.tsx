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

export const CalloutArrowSchema = z.object({
  xPercent: z.number().min(5).max(95),
  yPercent: z.number().min(5).max(95),
  label: z.string(),
  accentColor: z.string(),
  ringSize: z.number().int().min(36).max(200),
});

export type CalloutArrowProps = z.infer<typeof CalloutArrowSchema>;

export const CalloutArrowDefaults: CalloutArrowProps = {
  xPercent: 62,
  yPercent: 44,
  label: "Clique em Props ({})",
  accentColor: "#38BDF8",
  ringSize: 84,
};

export const CalloutArrow: React.FC<CalloutArrowProps> = ({
  xPercent,
  yPercent,
  label,
  accentColor,
  ringSize,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const enter = interpolate(frame, [0, 14], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const pulse = 1 + Math.sin(frame / 7) * 0.08;

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <Sequence name={`🎯 Callout: ${label}`} durationInFrames={durationInFrames}>
        <div
          style={{
            position: "absolute",
            left: `${xPercent}%`,
            top: `${yPercent}%`,
            transform: `translate(-50%, -50%) scale(${enter})`,
            opacity: enter,
          }}
        >
          <div
            style={{
              width: ringSize,
              height: ringSize,
              borderRadius: 999,
              border: `4px solid ${accentColor}`,
              boxShadow: `0 0 28px ${accentColor}88`,
              transform: `scale(${pulse})`,
            }}
          />

          <div
            style={{
              position: "absolute",
              left: ringSize + 18,
              top: "50%",
              transform: "translateY(-50%)",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div
              style={{
                width: 34,
                height: 3,
                backgroundColor: accentColor,
                borderRadius: 2,
              }}
            />
            <div
              style={{
                whiteSpace: "nowrap",
                backgroundColor: "rgba(13, 14, 17, 0.92)",
                border: `1px solid ${accentColor}`,
                borderRadius: 10,
                padding: "10px 18px",
                color: "#F8FAFC",
                fontFamily: '"Segoe UI", Inter, sans-serif',
                fontSize: 22,
                fontWeight: 600,
                boxShadow: "0 10px 28px rgba(0,0,0,0.45)",
              }}
            >
              {label}
            </div>
          </div>
        </div>
      </Sequence>
    </AbsoluteFill>
  );
};
