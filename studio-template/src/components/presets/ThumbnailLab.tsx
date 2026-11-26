import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { z } from "zod";
import {
  YouTubeThumbnail,
  YouTubeThumbnailDefaults,
  YouTubeThumbnailSchema,
} from "./YouTubeThumbnail";

export const ThumbnailLabSchema = z.object({
  headerTitle: z.string(),
  variantA: YouTubeThumbnailSchema,
  variantB: YouTubeThumbnailSchema,
  variantC: YouTubeThumbnailSchema,
});

export type ThumbnailLabProps = z.infer<typeof ThumbnailLabSchema>;

export const ThumbnailLabDefaults: ThumbnailLabProps = {
  headerTitle: "ThumbnailLab · Comparador A/B/C (Desktop + Mobile)",
  variantA: YouTubeThumbnailDefaults,
  variantB: {
    ...YouTubeThumbnailDefaults,
    previewFrame: 480,
    kicker: "NOVO FLUXO · 2026",
    headline: "Como Uso MCP no Dia a Dia",
    subheadline: "Do bruto ao vídeo publicado",
    accentColor: "#F59E0B",
    overlayOpacity: 0.68,
  },
  variantC: {
    ...YouTubeThumbnailDefaults,
    previewFrame: 720,
    kicker: "SETUP · NA PRÁTICA",
    headline: "Setup Remotion Sem Complicação",
    subheadline: "Direto ao ponto",
    accentColor: "#10B981",
    overlayOpacity: 0.65,
  },
};

const VariantCard: React.FC<{
  readonly badge: string;
  readonly props: z.infer<typeof YouTubeThumbnailSchema>;
}> = ({ badge, props }) => {
  return (
    <div
      style={{
        flex: 1,
        backgroundColor: "#14161D",
        border: "1px solid rgba(255,255,255,0.1)",
        borderRadius: 14,
        padding: 18,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontFamily: '"Segoe UI", Inter, sans-serif',
        }}
      >
        <span style={{ color: props.accentColor, fontWeight: 700, fontSize: 18 }}>
          {badge}
        </span>
        <span style={{ color: "rgba(226,232,240,0.65)", fontSize: 13 }}>
          frame {props.previewFrame}
        </span>
      </div>

      {/* Desktop 16:9 scaled preview */}
      <div
        style={{
          width: 556,
          height: 313,
          borderRadius: 10,
          overflow: "hidden",
          position: "relative",
          border: "1px solid rgba(255,255,255,0.12)",
        }}
      >
        <div
          style={{
            width: 1280,
            height: 720,
            transform: "scale(0.434375)",
            transformOrigin: "top left",
          }}
        >
          <YouTubeThumbnail {...props} />
        </div>
      </div>

      {/* Mobile Feed small preview */}
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <div
          style={{
            width: 240,
            height: 135,
            borderRadius: 8,
            overflow: "hidden",
            position: "relative",
            border: "1px solid rgba(255,255,255,0.12)",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: 1280,
              height: 720,
              transform: "scale(0.1875)",
              transformOrigin: "top left",
            }}
          >
            <YouTubeThumbnail {...props} />
          </div>
        </div>
        <div
          style={{
            fontFamily: '"Segoe UI", Inter, sans-serif',
            color: "#E2E8F0",
            fontSize: 15,
            lineHeight: 1.4,
          }}
        >
          <div style={{ fontWeight: 600 }}>{props.headline}</div>
          <div style={{ color: "rgba(226,232,240,0.6)", fontSize: 13, marginTop: 4 }}>
            Leitura Mobile (240×135px)
          </div>
        </div>
      </div>
    </div>
  );
};

export const ThumbnailLab: React.FC<ThumbnailLabProps> = ({
  headerTitle,
  variantA,
  variantB,
  variantC,
}) => {
  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#0D0E11",
        padding: "42px 48px",
        display: "flex",
        flexDirection: "column",
        gap: 24,
      }}
    >
      <Sequence name="🧪 ThumbnailLab A/B/C" durationInFrames={1}>
        <AbsoluteFill style={{ padding: "42px 48px", gap: 24 }}>
          <div
            style={{
              fontFamily: '"Segoe UI", Inter, sans-serif',
              fontSize: 28,
              fontWeight: 700,
              color: "#F8FAFC",
            }}
          >
            {headerTitle}
          </div>
          <div style={{ display: "flex", gap: 22, flex: 1, alignItems: "flex-start" }}>
            <VariantCard badge="VARIAÇÃO A" props={variantA} />
            <VariantCard badge="VARIAÇÃO B" props={variantB} />
            <VariantCard badge="VARIAÇÃO C" props={variantC} />
          </div>
        </AbsoluteFill>
      </Sequence>
    </AbsoluteFill>
  );
};
