import { type CalculateMetadataFunction, Composition, Folder } from "remotion";
import { TimelineEditorComposition } from "./TimelineEditorComposition";
import {
  CalloutArrow,
  CalloutArrowDefaults,
  CalloutArrowSchema,
} from "./components/presets/CalloutArrow";
import {
  CodeBlockReveal,
  CodeBlockRevealDefaults,
  CodeBlockRevealSchema,
} from "./components/presets/CodeBlockReveal";
import {
  FocusZoomFrame,
  FocusZoomFrameDefaults,
  FocusZoomFrameSchema,
} from "./components/presets/FocusZoomFrame";
import {
  LowerThirdMinimal,
  LowerThirdMinimalDefaults,
  LowerThirdMinimalSchema,
} from "./components/presets/LowerThirdMinimal";
import {
  MinimalIntroOutro,
  MinimalIntroOutroDefaults,
  MinimalIntroOutroSchema,
} from "./components/presets/MinimalIntroOutro";
import {
  ShortVertical,
  ShortVerticalDefaults,
  type ShortVerticalProps,
  ShortVerticalSchema,
} from "./components/presets/ShortVertical";
import {
  SplitScreenCompare,
  SplitScreenCompareDefaults,
  SplitScreenCompareSchema,
} from "./components/presets/SplitScreenCompare";
import {
  TerminalTypewriter,
  TerminalTypewriterDefaults,
  TerminalTypewriterSchema,
} from "./components/presets/TerminalTypewriter";
import {
  ThumbnailLab,
  ThumbnailLabDefaults,
  ThumbnailLabSchema,
} from "./components/presets/ThumbnailLab";
import {
  YouTubeThumbnail,
  YouTubeThumbnailDefaults,
  YouTubeThumbnailSchema,
} from "./components/presets/YouTubeThumbnail";
import timelineData from "./data/timeline.json";
import {
  computeTotalDurationInFrames,
  type TimelineData,
  TimelineSchema,
} from "./data/timelineSchema";

const calculateTimelineMetadata: CalculateMetadataFunction<TimelineData> = ({
  props,
}) => {
  return {
    durationInFrames: computeTotalDurationInFrames(props),
    fps: props.fps,
    width: props.width,
    height: props.height,
  };
};

const calculateShortMetadata: CalculateMetadataFunction<ShortVerticalProps> = ({
  props,
}) => {
  return {
    durationInFrames: Math.max(1, props.durationInFrames),
  };
};

export const RemotionRoot: React.FC = () => {
  const defaultTimeline = TimelineSchema.parse(timelineData);

  return (
    <>
      <Composition
        id="TimelineEditor"
        component={TimelineEditorComposition}
        schema={TimelineSchema}
        defaultProps={defaultTimeline}
        calculateMetadata={calculateTimelineMetadata}
        durationInFrames={computeTotalDurationInFrames(defaultTimeline)}
        fps={defaultTimeline.fps}
        width={defaultTimeline.width}
        height={defaultTimeline.height}
      />
      <Composition
        id="ShortVertical"
        component={ShortVertical}
        schema={ShortVerticalSchema}
        defaultProps={ShortVerticalDefaults}
        calculateMetadata={calculateShortMetadata}
        durationInFrames={ShortVerticalDefaults.durationInFrames}
        fps={60}
        width={1080}
        height={1920}
      />
      <Composition
        id="YouTubeThumbnail"
        component={YouTubeThumbnail}
        schema={YouTubeThumbnailSchema}
        defaultProps={YouTubeThumbnailDefaults}
        durationInFrames={1}
        fps={60}
        width={1280}
        height={720}
      />
      <Composition
        id="ThumbnailLab"
        component={ThumbnailLab}
        schema={ThumbnailLabSchema}
        defaultProps={ThumbnailLabDefaults}
        durationInFrames={1}
        fps={60}
        width={1920}
        height={1080}
      />
      <Folder name="Elements">
        <Composition
          id="LowerThirdMinimal"
          component={LowerThirdMinimal}
          schema={LowerThirdMinimalSchema}
          defaultProps={LowerThirdMinimalDefaults}
          durationInFrames={180}
          fps={60}
          width={1920}
          height={1080}
        />
        <Composition
          id="FocusZoomFrame"
          component={FocusZoomFrame}
          schema={FocusZoomFrameSchema}
          defaultProps={FocusZoomFrameDefaults}
          durationInFrames={180}
          fps={60}
          width={1920}
          height={1080}
        />
        <Composition
          id="MinimalIntroOutro"
          component={MinimalIntroOutro}
          schema={MinimalIntroOutroSchema}
          defaultProps={MinimalIntroOutroDefaults}
          durationInFrames={180}
          fps={60}
          width={1920}
          height={1080}
        />
        <Composition
          id="TerminalTypewriter"
          component={TerminalTypewriter}
          schema={TerminalTypewriterSchema}
          defaultProps={TerminalTypewriterDefaults}
          durationInFrames={240}
          fps={60}
          width={1920}
          height={1080}
        />
        <Composition
          id="CodeBlockReveal"
          component={CodeBlockReveal}
          schema={CodeBlockRevealSchema}
          defaultProps={CodeBlockRevealDefaults}
          durationInFrames={240}
          fps={60}
          width={1920}
          height={1080}
        />
        <Composition
          id="SplitScreenCompare"
          component={SplitScreenCompare}
          schema={SplitScreenCompareSchema}
          defaultProps={SplitScreenCompareDefaults}
          durationInFrames={240}
          fps={60}
          width={1920}
          height={1080}
        />
        <Composition
          id="CalloutArrow"
          component={CalloutArrow}
          schema={CalloutArrowSchema}
          defaultProps={CalloutArrowDefaults}
          durationInFrames={180}
          fps={60}
          width={1920}
          height={1080}
        />
      </Folder>
    </>
  );
};
