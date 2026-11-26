import { z } from "zod";

export const ColorGradeSchema = z.object({
  brightness: z.number().min(0.2).max(2.5),
  contrast: z.number().min(0.2).max(2.5),
  saturate: z.number().min(0.2).max(2.5),
  vignette: z.number().min(0).max(1),
});

export const FocusZoomSchema = z.object({
  scale: z.number().min(1).max(3),
  xPercent: z.number().min(0).max(100),
  yPercent: z.number().min(0).max(100),
});

export const TimelineClipSchema = z.object({
  id: z.string(),
  src: z.string(),
  trimBeforeFrames: z.number().int().min(0),
  durationInFrames: z.number().int().min(1),
  volume: z.number().min(0).max(2),
  muted: z.boolean(),
  playbackRate: z.number().min(0.25).max(4),
  transition: z
    .enum(["none", "fade", "slide-left", "slide-up", "zoom"])
    .optional(),
  transitionDurationFrames: z.number().int().min(0).max(120).optional(),
  zoomFocus: FocusZoomSchema.optional(),
});

export const TimelineTextSchema = z.object({
  id: z.string(),
  kicker: z.string().optional(),
  text: z.string(),
  startFrame: z.number().int().min(0),
  durationInFrames: z.number().int().min(1),
  position: z.enum(["bottom-left", "center", "top-left"]),
  animation: z.enum(["fade-slide", "fade"]),
  color: z.string(),
  fontSize: z.number().min(16).max(160),
});

export const CaptionWordSchema = z.object({
  word: z.string(),
  startFrame: z.number().int().min(0),
  endFrame: z.number().int().min(1),
});

export const CaptionStyleEnum = z.enum(["minimal-bottom", "reels-bold", "pill-box"]);

export const TimelineCaptionSchema = z.object({
  id: z.string(),
  text: z.string(),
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
  id: z.string(),
  src: z.string(),
  startFrame: z.number().int().min(0),
  durationInFrames: z.number().int().min(1),
  volume: z.number().min(0).max(2),
  fadeInFrames: z.number().int().min(0),
  fadeOutFrames: z.number().int().min(0),
  duckVolume: z.number().min(0).max(1).optional(),
  duckRanges: z.array(DuckRangeSchema).optional(),
});

export const TimelineSchema = z.object({
  title: z.string(),
  fps: z.number().int().min(1).max(120),
  width: z.number().int().min(64).max(7680),
  height: z.number().int().min(64).max(4320),
  backgroundColor: z.string(),
  captionStyle: CaptionStyleEnum.optional(),
  colorGrade: ColorGradeSchema,
  clips: z.array(TimelineClipSchema),
  texts: z.array(TimelineTextSchema),
  captions: z.array(TimelineCaptionSchema).optional(),
  audioTracks: z.array(TimelineAudioSchema),
});

export type TimelineData = z.infer<typeof TimelineSchema>;
export type TimelineClip = z.infer<typeof TimelineClipSchema>;
export type TimelineText = z.infer<typeof TimelineTextSchema>;
export type TimelineCaption = z.infer<typeof TimelineCaptionSchema>;
export type CaptionWord = z.infer<typeof CaptionWordSchema>;
export type CaptionStyle = z.infer<typeof CaptionStyleEnum>;
export type TimelineAudio = z.infer<typeof TimelineAudioSchema>;

export interface ComputedClipPlacement {
  readonly clip: TimelineClip;
  readonly startFrame: number;
  readonly transition: "none" | "fade" | "slide-left" | "slide-up" | "zoom";
  readonly transitionDurationFrames: number;
}

export function computeClipPlacements(
  clips: readonly TimelineClip[],
): ComputedClipPlacement[] {
  const placements: ComputedClipPlacement[] = [];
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

export function computeTotalDurationInFrames(data: TimelineData): number {
  const placements = computeClipPlacements(data.clips);
  const clipsEnd =
    placements.length > 0
      ? placements[placements.length - 1].startFrame +
        placements[placements.length - 1].clip.durationInFrames
      : 0;
  const textsMax = data.texts.reduce(
    (max, item) => Math.max(max, item.startFrame + item.durationInFrames),
    0,
  );
  const captionsMax = (data.captions ?? []).reduce(
    (max, item) => Math.max(max, item.startFrame + item.durationInFrames),
    0,
  );
  const audioMax = data.audioTracks.reduce(
    (max, track) => Math.max(max, track.startFrame + track.durationInFrames),
    0,
  );
  return Math.max(1, clipsEnd, textsMax, captionsMax, audioMax);
}
