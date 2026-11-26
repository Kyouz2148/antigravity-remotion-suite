---
name: remotion-studio-mcp
description: >-
  Full-featured Remotion Studio editing via the remote Streamable HTTP MCP
  server (`remotion-studio` v3). Use whenever the user asks to create, inspect,
  edit, auto-cut silences, transcribe captions with Whisper, bake timelines to
  TSX, generate thumbnails, verify, or render ANY Remotion composition or
  timeline in their server Remotion project.
---

# Remotion Studio MCP Workflow (v3 Pro)

Use the `remotion-studio` MCP tools (`http://localhost:3333/mcp`) to work
directly on `./studio` on the server SSD so Remotion
Studio (`npm run dev`) reloads live.

## Mandatory Timeline & Editability Standards

1. **Everything must be clearly described on the timeline**:
   - Always pass a descriptive `name="..."` prop on every `<Sequence>`,
     `<Series.Sequence>`, `<Video>`, `<OffthreadVideo>`, `<Audio>`, and `<Img>`.
2. **Everything created by the agent must remain editable by the user**:
   - Register a Zod `schema` and `defaultProps` on `<Composition>` in
     `src/Root.tsx` so texts, colors, sizes, timings, and audio levels are
     editable in Remotion Studio's **Props (`{}`)** form.
   - Use explicit `<Sequence name="...">` blocks in TSX (or call
     `bake_timeline_to_tsx`) whenever the user wants to drag, trim, split, or
     transform individual bars directly on the Studio timeline.
   - Always `read_project_file` before editing `.tsx` files to preserve manual
     user changes.

## Workflows

1. **Auto-editing & Captions (`TimelineEditor`)**:
   - Probe & preview: `list_assets`, `inspect_media`, `extract_frames`.
   - Remove pauses automatically: `auto_trim_silence` (`applyToTimeline: true`,
     optional `transition`: `"fade"`, `"slide-left"`, `"slide-up"`, `"zoom"`).
   - Generate speech captions: `transcribe_video` (`@remotion/install-whisper-cpp`),
     or edit manually with `upsert_caption` / `remove_caption`.
   - Clips, minimalist texts, focus zoom, color grade & music ducking:
     `upsert_clip`, `upsert_text`, `upsert_audio_track` (`duckRanges`,
     `duckVolume`), `set_color_grade`.
   - Convert to full editable TSX anytime: `bake_timeline_to_tsx`.
2. **Custom TSX Compositions & Presets**:
   - Inspect/edit: `list_compositions`, `list_project_files`, `read_project_file`,
     `create_composition`, `write_project_file`, `edit_project_file`.
   - Presets available in `src/components/presets/`: `LowerThirdMinimal`,
     `FocusZoomFrame`, `MinimalIntroOutro`, `YouTubeThumbnail`, `ThumbnailLab`,
     `ShortVertical`, `TerminalTypewriter`, `CodeBlockReveal`,
     `SplitScreenCompare`, `CalloutArrow`.
   - Validate TypeScript: `check_types`.
3. **Visual Verification, Thumbnails, Shorts, Audio, YouTube Pack, Footage Search & Async Renders**:
   - Verify frames: `capture_frame` on target `compositionId`.
   - Export 1280×720 thumbnail or A/B/C comparison: `render_thumbnail` (`YouTubeThumbnail` / `ThumbnailLab`).
   - Normalize audio (`-14 LUFS` + optional denoise): `normalize_audio` or `auto_trim_silence` (`normalizeAudio: true`).
   - Create vertical `9:16` (`1080×1920`) Shorts/Reels: `create_short_from_clip`.
   - Suggest/apply B-roll & timed cards from Whisper captions: `suggest_broll_and_cards`.
   - Generate YouTube chapters, description, title ideas, and A/B/C `YouTubeThumbnail` `defaultProps` (plus update `ThumbnailLab`): `generate_youtube_pack`.
   - Index & search raw videos by spoken topic or filename and cut straight into `TimelineEditor`: `index_footage`, `search_footage`, `insert_footage_to_timeline`.
   - Export video: `render_video` (short clips) or `start_render` +
     `get_render_status` / `list_render_jobs` (long YouTube videos, persisted to `studio/out/render-jobs.json`, with
     `saveToDrive: true` to export directly to Google Drive).
