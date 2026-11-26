import { z } from "zod";

export const ColorGradeSchema = z.object({
  brightness: z.number().min(0.2).max(2.5),
  contrast: z.number().min(0.2).max(2.5),
  saturate: z.number().min(0.2).max(2.5),
  vignette: z.number().min(0).max(1),
});

export const FocusZoomSchema = z.object({
  scale: z.number().min(1).max(3),
  xPercent: z.number().min(0).max(100).default(50),
  yPercent: z.number().min(0).max(100).default(50),
});

export const TimelineClipSchema = z.object({
  id: z.string().min(1),
  src: z.string().min(1),
  trimBeforeFrames: z.number().int().min(0).default(0),
  durationInFrames: z.number().int().min(1),
  volume: z.number().min(0).max(2).default(1),
  muted: z.boolean().default(false),
  playbackRate: z.number().min(0.25).max(4).default(1),
  transition: z
    .enum(["none", "fade", "slide-left", "slide-up", "zoom"])
    .optional(),
  transitionDurationFrames: z.number().int().min(0).max(120).optional(),
  zoomFocus: FocusZoomSchema.optional(),
});

export const TimelineTextSchema = z.object({
  id: z.string().min(1),
  kicker: z.string().optional(),
  text: z.string().min(1),
  startFrame: z.number().int().min(0),
  durationInFrames: z.number().int().min(1),
  position: z.enum(["bottom-left", "center", "top-left"]).default("bottom-left"),
  animation: z.enum(["fade-slide", "fade"]).default("fade-slide"),
  color: z.string().default("#F4F1EA"),
  fontSize: z.number().min(16).max(160).default(54),
});

export const CaptionWordSchema = z.object({
  word: z.string().min(1),
  startFrame: z.number().int().min(0),
  endFrame: z.number().int().min(1),
});

export const CaptionStyleEnum = z.enum(["minimal-bottom", "reels-bold", "pill-box"]);

export const TimelineCaptionSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  startFrame: z.number().int().min(0),
  durationInFrames: z.number().int().min(1),
  highlightColor: z.string().optional(),
  style: CaptionStyleEnum.optional(),
  words: z.array(CaptionWordSchema).optional(),
});

export const DuckRangeSchema = z.object({
  startFrame: z.number().int().min(0),
  endFrame: z.number().int().min(1),
});

export const TimelineAudioSchema = z.object({
  id: z.string().min(1),
  src: z.string().min(1),
  startFrame: z.number().int().min(0).default(0),
  durationInFrames: z.number().int().min(1),
  volume: z.number().min(0).max(2).default(0.35),
  fadeInFrames: z.number().int().min(0).default(30),
  fadeOutFrames: z.number().int().min(0).default(60),
  duckVolume: z.number().min(0).max(1).optional(),
  duckRanges: z.array(DuckRangeSchema).optional(),
});

export const TimelineSchema = z.object({
  title: z.string().default("Timeline Editor"),
  fps: z.number().int().min(1).max(120).default(60),
  width: z.number().int().min(64).max(7680).default(1920),
  height: z.number().int().min(64).max(4320).default(1080),
  backgroundColor: z.string().default("#0D0E11"),
  captionStyle: CaptionStyleEnum.optional(),
  colorGrade: ColorGradeSchema.default({
    brightness: 1,
    contrast: 1,
    saturate: 1,
    vignette: 0,
  }),
  clips: z.array(TimelineClipSchema).default([]),
  texts: z.array(TimelineTextSchema).default([]),
  captions: z.array(TimelineCaptionSchema).optional(),
  audioTracks: z.array(TimelineAudioSchema).default([]),
});

export function computeClipPlacements(clips = []) {
  const placements = [];
  let cursor = 0;
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const transition = i === 0 ? "none" : (clip.transition ?? "none");
    const rawOverlap =
      transition === "none" ? 0 : (clip.transitionDurationFrames ?? 18);
    const prevDuration = i > 0 ? clips[i - 1].durationInFrames : 0;
    const overlap = Math.min(
      rawOverlap,
      Math.floor(clip.durationInFrames / 2),
      Math.floor(prevDuration / 2),
    );
    const startFrame = Math.max(0, cursor - overlap);
    placements.push({
      clip,
      startFrame,
      transition,
      transitionDurationFrames: overlap,
    });
    cursor = startFrame + clip.durationInFrames;
  }
  return placements;
}

export function computeTotalDurationInFrames(data) {
  const placements = computeClipPlacements(data.clips || []);
  const clipsEnd =
    placements.length > 0
      ? placements[placements.length - 1].startFrame +
        placements[placements.length - 1].clip.durationInFrames
      : 0;
  const textsMax = (data.texts || []).reduce(
    (max, item) => Math.max(max, item.startFrame + item.durationInFrames),
    0,
  );
  const captionsMax = (data.captions || []).reduce(
    (max, item) => Math.max(max, item.startFrame + item.durationInFrames),
    0,
  );
  const audioMax = (data.audioTracks || []).reduce(
    (max, track) => Math.max(max, track.startFrame + track.durationInFrames),
    0,
  );
  return Math.max(1, clipsEnd, textsMax, captionsMax, audioMax);
}
