<div align="center">

<img src="./assets/antigravity.svg" alt="Antigravity" width="84" />
&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
<img src="./assets/remotion.svg" alt="Remotion" width="84" />

# Antigravity Remotion Suite

**Suíte completa de direção e automação de vídeos com Antigravity + Remotion Studio via Streamable HTTP MCP**

Conecte o **Antigravity** ao seu projeto **Remotion Studio** para editar composições `.tsx`, controlar uma timeline descritiva em PT-BR (`TimelineEditor`), normalizar áudio para YouTube (`-14 LUFS`), gerar Shorts `9:16` com legendas palavra-por-palavra, comparar thumbnails A/B/C e indexar vídeos brutos por assunto.

![Antigravity Plugin](./assets/badges/antigravity.svg)
![Remotion](./assets/badges/remotion.svg)
![MCP Streamable HTTP](./assets/badges/mcp.svg)
![Node.js](./assets/badges/node.svg)
![License: MIT](./assets/badges/license.svg)

</div>

---

## Recursos Principais

- **Modo Cortes Vertical (`ShortVertical` + `create_short_from_clip`):** gera composições `1080×1920` (`9:16`) com fundo blur, enquadramento focado, título fixo e legendas destacadas prontas para Shorts/Reels/TikTok.
- **Legendas Dinâmicas Palavra-por-Palavra (`CaptionRenderer`):** estilos `minimal-bottom`, `reels-bold` e `pill-box` sincronizados via timestamps de palavra do Whisper (`@remotion/install-whisper-cpp`) e editáveis no painel **Props (`{}`)**.
- **10 Presets Prontos & Editáveis (`Zod schema` + `Props {}`):**
  - Vídeo & Capa: `YouTubeThumbnail`, `ThumbnailLab` (comparador A/B/C Desktop + Mobile), `ShortVertical`, `LowerThirdMinimal`, `FocusZoomFrame`, `MinimalIntroOutro`.
  - Tech / Dev: `TerminalTypewriter`, `CodeBlockReveal`, `SplitScreenCompare`, `CalloutArrow`.
- **Áudio Padrão YouTube (`normalize_audio` & `auto_trim_silence`):** normalização `loudnorm=-14 LUFS`, filtro `highpass=f=80` e redução leve de ruído `afftdn` mantendo o stream de vídeo intacto (`-c:v copy`).
- **YouTube Pack (`generate_youtube_pack`):** lê `timeline.json` + legendas e cria capítulos (`00:00`), descrição SEO, 5 ideias de títulos, 3 variações de capa e atualiza `ThumbnailLab`.
- **Indexador & Busca de Vídeos (`index_footage`, `search_footage`, `insert_footage_to_timeline`):** indexa metadados, keyframes e transcrições para buscar trechos por assunto (*"onde eu falei sobre MCP?"*) e jogar direto na timeline.
- **B-Roll & Cards Automáticos (`suggest_broll_and_cards`):** cruza legendas com termos técnicos/métricas e o índice de vídeos para sugerir ou aplicar cards e B-rolls.
- **Aplicativo Desktop Windows em Rust (`desktop-app/`):** app nativo leve em **Rust + Tauri v2** (com System Tray, janela dedicada para o Remotion Studio e painéis de Áudio `-14 LUFS`, Busca & Shorts `9:16`, YouTube Pack e Fila de Renders). Baixe o instalador `.exe` / `.msi` ou versão portátil na aba **Releases**.
- **Infraestrutura Resiliente:** fila de render assíncrona (`start_render`) persistida em `render-jobs.json`, auto-reload via `node --watch` / `pm2` (`ecosystem.config.cjs`) / `systemd` (`remotion-mcp.service`) e `bake_timeline_to_tsx` para edição visual direta nas barras da timeline.

---

## Arquitetura

```mermaid
flowchart LR
    A["Antigravity (Plugin + Skill + Regras)"] -->|Streamable HTTP POST /mcp + Bearer Auth| B["remotion-studio-mcp"]
    B -->|TSX / Root.tsx / timeline.json / bake| C["Remotion Studio (npm run dev)"]
    B -->|ffprobe / loudnorm / silencedetect| D["Mídias & Áudio (-14 LUFS)"]
    B -->|Whisper.cpp| E["Legendas Palavra-por-Palavra"]
    B -->|footage-indexer & yt-pack| F["Busca Semântica + Capítulos + ThumbnailLab"]
    B -->|Fila persistida + still| G["Vídeos 16:9 / Shorts 9:16 / PNGs"]
```

---

## Estrutura do Repositório

```text
antigravity-remotion-suite/
├── .github/workflows/ci.yml               # Validação automática (Node 22)
├── assets/                                # Logos e badges em SVG
├── mcp-server/
│   ├── ecosystem.config.cjs               # PM2 com watch automático em src/
│   ├── remotion-mcp.service               # Unit systemd com node --watch
│   ├── package.json
│   └── src/
│       ├── server.js                      # Servidor MCP Streamable HTTP (34 tools)
│       ├── timelineSchema.js              # Schema Zod compartilhado
│       ├── studioUpgrades.js              # -14 LUFS, Whisper words, B-roll, render-jobs.json
│       ├── ytPackGenerator.js             # Capítulos, títulos, descrição e thumbnails A/B/C
│       └── footageIndexer.js              # Indexação ffprobe/ffmpeg + busca por assunto
├── plugin/                                # Plugin pronto para Antigravity
│   ├── plugin.json
│   ├── mcp_config.example.json
│   ├── rules/AGENTS.md
│   └── skills/remotion-studio-mcp/SKILL.md
└── studio-template/                       # Componentes e schemas para Remotion Studio
    ├── scripts/dev.mjs
    └── src/
        ├── Root.example.tsx
        ├── TimelineEditorComposition.tsx
        ├── components/CaptionRenderer.tsx
        ├── components/presets/            # 10 presets com Zod schema + Props {}
        └── data/
            ├── timelineSchema.ts
            └── timeline.example.json
```

---

## Instalação Rápida

### 1. Subir o `mcp-server` junto do seu Remotion Studio

```bash
cd mcp-server
npm install
cp .env.example .env
npm run dev
```

Ou via PM2 com reinício automático ao alterar `src/`:

```bash
pm2 start ecosystem.config.cjs && pm2 save
```

### 2. Copiar o template para o seu projeto `studio/`

Copie `studio-template/src/` para o seu projeto Remotion, renomeie `Root.example.tsx` para `Root.tsx` e `timeline.example.json` para `timeline.json`.

### 3. Instalar o plugin no Antigravity

Copie a pasta `plugin/` para `~/.gemini/config/plugins/remotion-studio-mcp/`, crie `mcp_config.json` a partir de `mcp_config.example.json` apontando para a URL do servidor e reinicie a sessão.

---

## Referência das Ferramentas MCP (34 tools)

| Grupo | Ferramentas |
| --- | --- |
| **Código & Composições** | `list_project_files`, `read_project_file`, `write_project_file`, `edit_project_file`, `create_composition`, `list_compositions`, `check_types` |
| **Mídia, Cortes & Áudio** | `list_assets`, `import_media_from_drive`, `inspect_media`, `extract_frames`, `normalize_audio`, `auto_trim_silence`, `transcribe_video` |
| **TimelineEditor & TSX** | `get_timeline`, `set_timeline`, `upsert_clip`, `remove_clip`, `upsert_text`, `remove_text`, `upsert_caption`, `remove_caption`, `upsert_audio_track`, `set_color_grade`, `bake_timeline_to_tsx` |
| **Shorts, B-Roll, YouTube & Busca** | `create_short_from_clip`, `suggest_broll_and_cards`, `generate_youtube_pack`, `index_footage`, `search_footage`, `insert_footage_to_timeline` |
| **Render & Thumbnail** | `capture_frame`, `render_thumbnail`, `start_render`, `get_render_status`, `list_render_jobs`, `render_video` |

---

## Licença

MIT — veja [LICENSE](./LICENSE).
