import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  type ComputedClipPlacement,
  type TimelineAudio,
  type TimelineData,
  type TimelineText,
  computeClipPlacements,
} from "./data/timelineSchema";
import { CaptionRenderer } from "./components/CaptionRenderer";

const ClipLayer: React.FC<{ readonly placement: ComputedClipPlacement }> = ({
  placement,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const { clip, transition, transitionDurationFrames } = placement;

  let opacity = 1;
  let translateX = 0;
  let translateY = 0;
  let transitionScale = 1;

  if (transition !== "none" && transitionDurationFrames > 0) {
    const t = interpolate(frame, [0, transitionDurationFrames], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });

    if (transition === "fade") {
      opacity = t;
    } else if (transition === "slide-left") {
      translateX = interpolate(t, [0, 1], [width * 0.15, 0]);
      opacity = t;
    } else if (transition === "slide-up") {
      translateY = interpolate(t, [0, 1], [height * 0.12, 0]);
      opacity = t;
    } else if (transition === "zoom") {
      transitionScale = interpolate(t, [0, 1], [1.08, 1]);
      opacity = t;
    }
  }

  let focusScale = 1;
  let originX = 50;
  let originY = 50;
  if (clip.zoomFocus) {
    const easeFrames = Math.min(24, Math.floor(clip.durationInFrames / 3));
    const zoomIn = interpolate(
      frame,
      [0, Math.max(1, easeFrames)],
      [1, clip.zoomFocus.scale],
      {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.out(Easing.cubic),
      },
    );
    const zoomOut = interpolate(
      frame,
      [
        Math.max(0, clip.durationInFrames - easeFrames),
        clip.durationInFrames,
      ],
      [clip.zoomFocus.scale, 1],
      {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.inOut(Easing.cubic),
      },
    );
    focusScale = frame > clip.durationInFrames - easeFrames ? zoomOut : zoomIn;
    originX = clip.zoomFocus.xPercent;
    originY = clip.zoomFocus.yPercent;
  }

  return (
    <AbsoluteFill
      style={{
        opacity,
        transform: `translate(${translateX}px, ${translateY}px) scale(${transitionScale * focusScale})`,
        transformOrigin: `${originX}% ${originY}%`,
      }}
    >
      <OffthreadVideo
        src={staticFile(clip.src)}
        startFrom={clip.trimBeforeFrames}
        endAt={clip.trimBeforeFrames + clip.durationInFrames}
        volume={clip.volume}
        muted={clip.muted}
        playbackRate={clip.playbackRate}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
        }}
      />
    </AbsoluteFill>
  );
};

const MinimalistTextOverlay: React.FC<{ readonly item: TimelineText }> = ({
  item,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const enterFrames = Math.min(20, Math.floor(durationInFrames / 3));
  const exitFrames = Math.min(18, Math.floor(durationInFrames / 3));

  const enter = interpolate(frame, [0, Math.max(1, enterFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  const exit = interpolate(
    frame,
    [Math.max(0, durationInFrames - exitFrames), durationInFrames],
    [1, 0],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.in(Easing.cubic),
    },
  );

  const opacity = Math.min(enter, exit);
  const offsetY =
    item.animation === "fade-slide" ? interpolate(enter, [0, 1], [16, 0]) : 0;

  const positionStyle: React.CSSProperties =
    item.position === "center"
      ? {
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
        }
      : item.position === "top-left"
        ? {
            left: 88,
            top: 76,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
          }
        : {
            left: 88,
            bottom: 84,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
          };

  return (
    <div
      style={{
        position: "absolute",
        pointerEvents: "none",
        opacity,
        transform: `translateY(${offsetY}px)`,
        fontFamily:
          '"Segoe UI Light", "Segoe UI", Inter, -apple-system, BlinkMacSystemFont, sans-serif',
        textShadow: "0 2px 14px rgba(0, 0, 0, 0.55)",
        ...positionStyle,
      }}
    >
      {item.position !== "center" && (
        <div
          style={{
            width: 48,
            height: 2,
            backgroundColor: "rgba(244, 241, 234, 0.55)",
            marginBottom: 12,
          }}
        />
      )}
      {item.kicker ? (
        <div
          style={{
            fontSize: Math.max(14, Math.round(item.fontSize * 0.38)),
            fontWeight: 400,
            letterSpacing: "0.22em",
            textTransform: "uppercase",
            color: "rgba(220, 214, 204, 0.85)",
            marginBottom: 8,
          }}
        >
          {item.kicker}
        </div>
      ) : null}
      <div
        style={{
          fontSize: item.fontSize,
          fontWeight: 300,
          letterSpacing: item.position === "center" ? "0.18em" : "0.03em",
          color: item.color,
          lineHeight: 1.15,
        }}
      >
        {item.text}
      </div>
    </div>
  );
};

const TimelineAudioLayer: React.FC<{ readonly track: TimelineAudio }> = ({
  track,
}) => {
  return (
    <Sequence
      name={`🎵 Áudio: ${track.src}`}
      from={track.startFrame}
      durationInFrames={track.durationInFrames}
      layout="none"
    >
      <Audio
        src={staticFile(track.src)}
        volume={(f) => {
          const fadeIn =
            track.fadeInFrames > 0
              ? interpolate(f, [0, track.fadeInFrames], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                })
              : 1;
          const fadeOut =
            track.fadeOutFrames > 0
              ? interpolate(
                  f,
                  [
                    Math.max(0, track.durationInFrames - track.fadeOutFrames),
                    track.durationInFrames,
                  ],
                  [1, 0],
                  {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  },
                )
              : 1;

          let duckMultiplier = 1;
          const duckTarget = track.duckVolume ?? 0.25;
          const ranges = track.duckRanges ?? [];
          if (ranges.length > 0) {
            const globalFrame = track.startFrame + f;
            const ramp = 10;
            for (const range of ranges) {
              if (
                globalFrame >= range.startFrame - ramp &&
                globalFrame <= range.endFrame + ramp
              ) {
                if (
                  globalFrame >= range.startFrame &&
                  globalFrame <= range.endFrame
                ) {
                  duckMultiplier = Math.min(duckMultiplier, duckTarget);
                } else if (globalFrame < range.startFrame) {
                  const p = interpolate(
                    globalFrame,
                    [range.startFrame - ramp, range.startFrame],
                    [1, duckTarget],
                    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
                  );
                  duckMultiplier = Math.min(duckMultiplier, p);
                } else {
                  const p = interpolate(
                    globalFrame,
                    [range.endFrame, range.endFrame + ramp],
                    [duckTarget, 1],
                    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
                  );
                  duckMultiplier = Math.min(duckMultiplier, p);
                }
              }
            }
          }

          return track.volume * Math.min(fadeIn, fadeOut) * duckMultiplier;
        }}
      />
    </Sequence>
  );
};

export const TimelineEditorComposition: React.FC<TimelineData> = ({
  backgroundColor,
  captionStyle = "minimal-bottom",
  colorGrade,
  clips,
  texts,
  captions = [],
  audioTracks,
}) => {
  const { durationInFrames } = useVideoConfig();
  const videoFilter = `brightness(${colorGrade.brightness}) contrast(${colorGrade.contrast}) saturate(${colorGrade.saturate})`;
  const placements = computeClipPlacements(clips);

  return (
    <AbsoluteFill style={{ backgroundColor }}>
      <Sequence
        name="🎬 Vídeo & Cor"
        durationInFrames={durationInFrames}
        style={{ filter: videoFilter }}
      >
        {placements.map((placement) => (
          <Sequence
            key={placement.clip.id}
            name={`🎞️ ${placement.clip.id}: ${placement.clip.src}`}
            from={placement.startFrame}
            durationInFrames={placement.clip.durationInFrames}
          >
            <ClipLayer placement={placement} />
          </Sequence>
        ))}
      </Sequence>

      {colorGrade.vignette > 0 && (
        <Sequence name="🌑 Vinheta" durationInFrames={durationInFrames}>
          <AbsoluteFill
            style={{
              pointerEvents: "none",
              background: `radial-gradient(circle at center, rgba(0,0,0,0) 52%, rgba(0,0,0,${colorGrade.vignette}) 100%)`,
            }}
          />
        </Sequence>
      )}

      {texts.map((item) => (
        <Sequence
          key={item.id}
          name={`✍️ Texto: ${item.text}`}
          from={item.startFrame}
          durationInFrames={item.durationInFrames}
        >
          <MinimalistTextOverlay item={item} />
        </Sequence>
      ))}

      {captions.map((caption) => (
        <Sequence
          key={caption.id}
          name={`💬 Legenda: ${caption.text}`}
          from={caption.startFrame}
          durationInFrames={caption.durationInFrames}
        >
          <CaptionRenderer caption={caption} defaultStyle={captionStyle} />
        </Sequence>
      ))}

      {audioTracks.map((track) => (
        <TimelineAudioLayer key={track.id} track={track} />
      ))}
    </AbsoluteFill>
  );
};
