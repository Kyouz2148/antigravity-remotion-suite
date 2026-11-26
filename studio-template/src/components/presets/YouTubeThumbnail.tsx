import React from "react";
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile } from "remotion";
import { z } from "zod";

export const YouTubeThumbnailSchema = z.object({
  videoSrc: z.string(),
  previewFrame: z.number().int().min(0),
  kicker: z.string(),
  headline: z.string(),
  subheadline: z.string(),
  accentColor: z.string(),
  overlayOpacity: z.number().min(0).max(0.95),
});

export type YouTubeThumbnailProps = z.infer<typeof YouTubeThumbnailSchema>;

export const YouTubeThumbnailDefaults: YouTubeThumbnailProps = {
  videoSrc: "sample-video.mp4",
  previewFrame: 600,
  kicker: "SETUP TOUR · 2026",
  headline: "Meu Escritório Minimalista",
  subheadline: "Organização, setup e rotina dev",
  accentColor: "#38BDF8",
  overlayOpacity: 0.62,
};

export const YouTubeThumbnail: React.FC<YouTubeThumbnailProps> = ({
  videoSrc,
  previewFrame,
  kicker,
  headline,
  subheadline,
  accentColor,
  overlayOpacity,
}) => {
  return (
    <AbsoluteFill style={{ backgroundColor: "#0D0E11" }}>
      <Sequence name="🖼️ Fundo da Thumbnail" durationInFrames={1}>
        <OffthreadVideo
          src={staticFile(videoSrc)}
          startFrom={previewFrame}
          endAt={previewFrame + 1}
          muted
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      </Sequence>

      <Sequence name="🌑 Contraste da Capa" durationInFrames={1}>
        <AbsoluteFill
          style={{
            background: `linear-gradient(90deg, rgba(13,14,17,${overlayOpacity + 0.2}) 0%, rgba(13,14,17,${overlayOpacity * 0.65}) 55%, rgba(13,14,17,0.18) 100%)`,
          }}
        />
      </Sequence>

      <Sequence name={`✍️ Capa: ${headline}`} durationInFrames={1}>
        <AbsoluteFill
          style={{
            justifyContent: "center",
            padding: "0 84px",
            fontFamily: '"Segoe UI", Inter, -apple-system, sans-serif',
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              marginBottom: 18,
            }}
          >
            <div
              style={{
                width: 36,
                height: 3,
                backgroundColor: accentColor,
                borderRadius: 2,
              }}
            />
            <span
              style={{
                fontSize: 20,
                fontWeight: 600,
                letterSpacing: "0.2em",
                color: accentColor,
              }}
            >
              {kicker}
            </span>
          </div>

          <div
            style={{
              fontSize: 74,
              fontWeight: 700,
              lineHeight: 1.08,
              color: "#F8FAFC",
              maxWidth: 780,
              textShadow: "0 6px 24px rgba(0, 0, 0, 0.55)",
            }}
          >
            {headline}
          </div>

          {subheadline ? (
            <div
              style={{
                marginTop: 18,
                fontSize: 28,
                fontWeight: 400,
                color: "rgba(226, 232, 240, 0.88)",
                maxWidth: 680,
              }}
            >
              {subheadline}
            </div>
          ) : null}
        </AbsoluteFill>
      </Sequence>
    </AbsoluteFill>
  );
};
