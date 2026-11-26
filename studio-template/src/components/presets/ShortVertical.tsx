import React from "react";
import {
  AbsoluteFill,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { z } from "zod";
import {
  CaptionStyleEnum,
  TimelineCaptionSchema,
} from "../../data/timelineSchema";
import { CaptionRenderer } from "../CaptionRenderer";

export const ShortVerticalSchema = z.object({
  videoSrc: z.string(),
  trimBeforeFrames: z.number().int().min(0),
  durationInFrames: z.number().int().min(1),
  topKicker: z.string(),
  headline: z.string(),
  accentColor: z.string(),
  focusXPercent: z.number().min(0).max(100),
  focusYPercent: z.number().min(0).max(100),
  zoomScale: z.number().min(1).max(3),
  captionStyle: CaptionStyleEnum,
  volume: z.number().min(0).max(2),
  muted: z.boolean(),
  captions: z.array(TimelineCaptionSchema),
});

export type ShortVerticalProps = z.infer<typeof ShortVerticalSchema>;

export const ShortVerticalDefaults: ShortVerticalProps = {
  videoSrc: "sample-video.mp4",
  trimBeforeFrames: 0,
  durationInFrames: 900,
  topKicker: "SHORTS · DICA RÁPIDA",
  headline: "Meu Escritório & Setup",
  accentColor: "#38BDF8",
  focusXPercent: 50,
  focusYPercent: 50,
  zoomScale: 1.18,
  captionStyle: "reels-bold",
  volume: 1,
  muted: false,
  captions: [
    {
      id: "short-cap-1",
      text: "Mostrando os detalhes do setup em segundos",
      startFrame: 20,
      durationInFrames: 180,
      highlightColor: "#38BDF8",
    },
  ],
};

export const ShortVertical: React.FC<ShortVerticalProps> = ({
  videoSrc,
  trimBeforeFrames,
  durationInFrames,
  topKicker,
  headline,
  accentColor,
  focusXPercent,
  focusYPercent,
  zoomScale,
  captionStyle,
  volume,
  muted,
  captions,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames: compDuration } = useVideoConfig();
  const progress = Math.min(100, Math.max(0, (frame / Math.max(1, compDuration)) * 100));

  return (
    <AbsoluteFill style={{ backgroundColor: "#0D0E11" }}>
      <Sequence name="📱 Fundo Ambiente Blur" durationInFrames={compDuration}>
        <AbsoluteFill style={{ filter: "blur(36px) brightness(0.42)", transform: "scale(1.18)" }}>
          <OffthreadVideo
            src={staticFile(videoSrc)}
            startFrom={trimBeforeFrames}
            endAt={trimBeforeFrames + durationInFrames}
            muted
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        </AbsoluteFill>
      </Sequence>

      <Sequence name={`🎬 Clipe Focado: ${videoSrc}`} durationInFrames={compDuration}>
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: "100%",
              height: 980,
              overflow: "hidden",
              borderTop: "1px solid rgba(255,255,255,0.12)",
              borderBottom: "1px solid rgba(255,255,255,0.12)",
            }}
          >
            <OffthreadVideo
              src={staticFile(videoSrc)}
              startFrom={trimBeforeFrames}
              endAt={trimBeforeFrames + durationInFrames}
              volume={volume}
              muted={muted}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: `${focusXPercent}% ${focusYPercent}%`,
                transform: `scale(${zoomScale})`,
                transformOrigin: `${focusXPercent}% ${focusYPercent}%`,
              }}
            />
          </div>
        </AbsoluteFill>
      </Sequence>

      <Sequence name={`✍️ Título Topo: ${headline}`} durationInFrames={compDuration}>
        <div
          style={{
            position: "absolute",
            top: 96,
            left: 56,
            right: 56,
            textAlign: "center",
            fontFamily: '"Segoe UI", Inter, -apple-system, sans-serif',
          }}
        >
          {topKicker ? (
            <div
              style={{
                display: "inline-block",
                backgroundColor: accentColor,
                color: "#0D0E11",
                fontSize: 18,
                fontWeight: 700,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                padding: "6px 14px",
                borderRadius: 6,
                marginBottom: 14,
              }}
            >
              {topKicker}
            </div>
          ) : null}
          <div
            style={{
              fontSize: 48,
              fontWeight: 700,
              lineHeight: 1.15,
              color: "#F8FAFC",
              textShadow: "0 4px 20px rgba(0, 0, 0, 0.7)",
            }}
          >
            {headline}
          </div>
        </div>
      </Sequence>

      {captions.map((caption) => (
        <Sequence
          key={caption.id}
          name={`💬 Legenda Short: ${caption.text}`}
          from={caption.startFrame}
          durationInFrames={caption.durationInFrames}
        >
          <CaptionRenderer
            caption={{
              ...caption,
              highlightColor: caption.highlightColor ?? accentColor,
            }}
            defaultStyle={captionStyle}
            bottomOffset={240}
            fontSize={44}
          />
        </Sequence>
      ))}

      <Sequence name="📊 Barra de Progresso" durationInFrames={compDuration}>
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 8,
            backgroundColor: "rgba(255,255,255,0.14)",
          }}
        >
          <div
            style={{
              width: `${progress}%`,
              height: "100%",
              backgroundColor: accentColor,
            }}
          />
        </div>
      </Sequence>
    </AbsoluteFill>
  );
};
