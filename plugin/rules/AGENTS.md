# Remotion Studio MCP Rules

When working on any video, composition, or component in the user's Remotion project (`http://localhost:3333/mcp`):

- Always inspect available compositions (`list_compositions`), project files (`list_project_files`, `read_project_file`), and media assets (`list_assets`, `inspect_media`) before making edits.
- **Clear timeline descriptions (mandatory):** Every `<Sequence>`, `<Series.Sequence>`, `<Video>`, `<OffthreadVideo>`, `<Audio>`, or `<Img>` generated or edited by the agent MUST include a clear, human-readable `name="..."` prop (e.g. `name="🎬 Vídeo Principal"`, `name="✍️ Título: Introdução"`, `name="💬 Legenda: ..."`, `name="🎵 Trilha de Fundo"`). Never leave generic unnamed timeline layers.
- **Always editable in Remotion Studio (mandatory):**
  - Expose configurable values (texts, colors, font sizes, timings, volumes) via a Zod `schema` + `defaultProps` on `<Composition>` in `src/Root.tsx` so the user can edit them in Remotion Studio's visual **Props (`{}`)** panel.
  - Use the reusable presets in `src/components/presets/` (`LowerThirdMinimal`, `FocusZoomFrame`, `MinimalIntroOutro`, `YouTubeThumbnail`, `ThumbnailLab`, `ShortVertical`, `TerminalTypewriter`, `CodeBlockReveal`, `SplitScreenCompare`, `CalloutArrow`) when appropriate.
  - When building or editing custom `.tsx` compositions meant to be tweaked directly on the Studio timeline (dragging, trimming, splitting, Transform/Crop), write explicit named `<Sequence name="...">` blocks in TSX (or use `bake_timeline_to_tsx` to convert `TimelineEditor` into an explicit `.tsx` composition), and always `read_project_file` first so manual Studio edits are preserved.
  - For `TimelineEditor` quick edits, use the structured timeline tools (`get_timeline`, `upsert_clip`, `remove_clip`, `upsert_text`, `remove_text`, `upsert_caption`, `remove_caption`, `upsert_audio_track`, `set_color_grade`, `set_timeline`, `auto_trim_silence`, `normalize_audio`, `transcribe_video`, `create_short_from_clip`, `suggest_broll_and_cards`, `generate_youtube_pack`, `index_footage`, `search_footage`, `insert_footage_to_timeline`).
- Before cutting raw footage, use `inspect_media` and `extract_frames` so cuts never land on blank or blurry frames.
- After making code or visual changes, run `check_types` (`tsc --noEmit`) when `.ts`/`.tsx` files changed and verify key frames with `capture_frame` on the target `compositionId` before concluding.
- Only run `render_video` / `start_render` / `render_thumbnail` when the user asks to export. Use `start_render` + `get_render_status` for long videos.
