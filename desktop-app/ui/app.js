const { invoke } = window.__TAURI__.core;

const logEl = document.getElementById("activity-log");
const healthPill = document.getElementById("health-pill");
const drawer = document.getElementById("settings-drawer");

function log(message) {
  const ts = new Date().toLocaleTimeString("pt-BR");
  logEl.textContent = `[${ts}] ${message}\n${logEl.textContent}`.slice(0, 8000);
}

async function callTool(toolName, args = {}) {
  log(`Executando ${toolName}...`);
  try {
    const res = await invoke("call_mcp_tool", { toolName, arguments: args });
    log(`✔ ${toolName} concluído`);
    return res;
  } catch (err) {
    log(`✖ Erro em ${toolName}: ${err}`);
    throw err;
  }
}

async function refreshHealth() {
  const mcpUrl = document.getElementById("input-mcp-url").value;
  const authToken = document.getElementById("input-auth-token").value;
  const h = await invoke("check_server_health", { mcpUrl, authToken });
  if (h.ok) {
    healthPill.textContent = `Online · v${h.version || "?"}`;
    healthPill.className = "pill online";
  } else {
    healthPill.textContent = "Desconectado";
    healthPill.className = "pill offline";
    if (h.error) log(h.error);
  }
}

async function loadAssets() {
  const res = await callTool("list_assets");
  const select = document.getElementById("select-asset");
  select.innerHTML = "";
  for (const f of res.files || []) {
    const opt = document.createElement("option");
    opt.value = f.src;
    opt.textContent = `${f.src} (${(f.sizeBytes / 1024 / 1024).toFixed(1)} MB)`;
    select.appendChild(opt);
  }
}

async function loadTimeline() {
  const res = await callTool("get_timeline");
  const t = res.timeline;
  document.getElementById("timeline-summary").innerHTML = `
    <strong>${t.title}</strong> · ${t.width}×${t.height} @ ${t.fps}fps<br/>
    Duração total: <strong>${res.totalDurationSeconds}s</strong> (${res.totalDurationInFrames} frames)<br/>
    Clipes: ${t.clips.length} · Textos: ${t.texts.length} · Legendas: ${(t.captions || []).length} · Áudios: ${t.audioTracks.length}
  `;
}

async function loadJobs() {
  const res = await callTool("list_render_jobs");
  const list = document.getElementById("jobs-list");
  list.innerHTML = "";
  if (!res.jobs || res.jobs.length === 0) {
    list.innerHTML = '<div class="muted-box">Nenhum render iniciado nesta sessão.</div>';
    return;
  }
  for (const job of [...res.jobs].reverse()) {
    const item = document.createElement("div");
    item.className = "result-item";
    item.innerHTML = `
      <div>
        <div class="result-meta">${job.compositionId} · ${job.status.toUpperCase()} (${job.progressPercent}%)</div>
        <div><code>${job.outPath}</code></div>
      </div>
      <div>${job.sizeBytes ? `${(job.sizeBytes / 1024 / 1024).toFixed(1)} MB` : ""}</div>
    `;
    list.appendChild(item);
  }
}

// Tabs
for (const btn of document.querySelectorAll(".tab")) {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
  });
}

document.getElementById("btn-toggle-settings").addEventListener("click", () => {
  drawer.classList.toggle("hidden");
});

document.getElementById("btn-save-settings").addEventListener("click", async () => {
  const settings = {
    mcpUrl: document.getElementById("input-mcp-url").value.trim(),
    studioUrl: document.getElementById("input-studio-url").value.trim(),
    authToken: document.getElementById("input-auth-token").value,
  };
  await invoke("save_settings", { settings });
  log("Configurações salvas.");
  await refreshHealth();
});

document.getElementById("btn-open-studio").addEventListener("click", async () => {
  const studioUrl = document.getElementById("input-studio-url").value.trim();
  await invoke("open_studio_window", { studioUrl });
});

document.getElementById("btn-refresh-assets").addEventListener("click", loadAssets);
document.getElementById("btn-refresh-timeline").addEventListener("click", loadTimeline);
document.getElementById("btn-refresh-jobs").addEventListener("click", loadJobs);
document.getElementById("btn-clear-log").addEventListener("click", () => {
  logEl.textContent = "";
});

document.getElementById("btn-normalize").addEventListener("click", async () => {
  const src = document.getElementById("select-asset").value;
  if (!src) return;
  const denoise = document.getElementById("chk-denoise").checked;
  const res = await callTool("normalize_audio", { src, denoise });
  log(`Áudio normalizado: ${res.outputSrc}`);
  await loadAssets();
});

document.getElementById("btn-trim-silence").addEventListener("click", async () => {
  const src = document.getElementById("select-asset").value;
  if (!src) return;
  const res = await callTool("auto_trim_silence", {
    src,
    applyToTimeline: true,
    transition: "fade",
  });
  log(`Silêncios cortados: ${res.activeSegmentsCount} segmentos aplicados`);
  await loadTimeline();
});

document.getElementById("btn-transcribe").addEventListener("click", async () => {
  const src = document.getElementById("select-asset").value;
  if (!src) return;
  const captionStyle = document.getElementById("select-caption-style").value;
  const res = await callTool("transcribe_video", {
    src,
    applyCaptionsToTimeline: true,
    captionStyle,
  });
  log(`Whisper: ${res.captionsCount} legendas (${captionStyle})`);
  await loadTimeline();
});

document.getElementById("btn-suggest-broll").addEventListener("click", async () => {
  const res = await callTool("suggest_broll_and_cards", {
    applyCardsToTimeline: true,
  });
  log(`Aplicados ${res.suggestionsCount} cards/sugestões na timeline.`);
  await loadTimeline();
});

document.getElementById("btn-index-footage").addEventListener("click", async () => {
  const res = await callTool("index_footage", { extractKeyframes: true });
  log(`Indexação concluída: ${res.count} vídeos (${res.reindexedCount} novos).`);
});

document.getElementById("btn-search-footage").addEventListener("click", async () => {
  const query = document.getElementById("input-search-query").value.trim();
  if (!query) return;
  const res = await callTool("search_footage", { query });
  const container = document.getElementById("search-results");
  container.innerHTML = "";
  if (!res.matches || res.matches.length === 0) {
    container.innerHTML = '<div class="muted-box">Nenhum trecho encontrado.</div>';
    return;
  }

  for (const m of res.matches) {
    const row = document.createElement("div");
    row.className = "result-item";
    row.innerHTML = `
      <div>
        <div class="result-meta">${m.src} · ${m.timestamp} (score ${m.score})</div>
        <div>${m.matchedText}</div>
      </div>
      <div class="result-actions">
        <button class="btn small btn-insert">Inserir Clipe</button>
        <button class="btn primary small btn-short">Criar Short 9:16</button>
      </div>
    `;
    row.querySelector(".btn-insert").addEventListener("click", async () => {
      await callTool("insert_footage_to_timeline", {
        src: m.src,
        startSec: m.startSec,
        endSec: m.endSec,
      });
      await loadTimeline();
    });
    row.querySelector(".btn-short").addEventListener("click", async () => {
      const compId = `Short_${Date.now().toString().slice(-4)}`;
      const created = await callTool("create_short_from_clip", {
        compositionId: compId,
        src: m.src,
        startSec: m.startSec,
        endSec: Math.min(m.startSec + 45, Math.max(m.endSec, m.startSec + 15)),
      });
      log(`Short vertical criado: ${created.compositionId}`);
    });
    container.appendChild(row);
  }
});

document.getElementById("btn-gen-yt-pack").addEventListener("click", async () => {
  const topic = document.getElementById("input-yt-topic").value.trim();
  const channelName = document.getElementById("input-yt-channel").value.trim();
  const applyThumb = document.getElementById("chk-apply-thumb").checked;

  const pack = await callTool("generate_youtube_pack", {
    topic: topic || undefined,
    channelName: channelName || undefined,
    applyToYouTubeThumbnail: applyThumb,
    updateThumbnailLab: applyThumb,
  });

  const out = document.getElementById("yt-pack-output");
  out.innerHTML = `
    <div class="yt-card">
      <h3>Ideias de Título</h3>
      <pre>${(pack.titleIdeas || []).map((t, i) => `${i + 1}. ${t}`).join("\n")}</pre>
    </div>
    <div class="yt-card">
      <h3>Capítulos & Descrição</h3>
      <pre>${pack.description || ""}</pre>
    </div>
    <div class="yt-card">
      <h3>Variações de Capa (A/B/C)</h3>
      <pre>${(pack.thumbnailVariations || []).map((v) => `• ${v.label}: "${v.props.headline}"`).join("\n")}</pre>
    </div>
  `;
});

document.getElementById("btn-start-render").addEventListener("click", async () => {
  const compositionId = document.getElementById("input-render-comp").value.trim() || "TimelineEditor";
  const filename = document.getElementById("input-render-file").value.trim() || "video-final.mp4";
  const saveToDrive = document.getElementById("chk-save-drive").checked;
  const res = await callTool("start_render", { compositionId, filename, saveToDrive });
  log(`Render iniciado: jobId=${res.jobId}`);
  await loadJobs();
});

window.addEventListener("DOMContentLoaded", async () => {
  const settings = await invoke("get_settings");
  document.getElementById("input-mcp-url").value = settings.mcpUrl || "http://localhost:3333/mcp";
  document.getElementById("input-studio-url").value = settings.studioUrl || "http://localhost:3000";
  document.getElementById("input-auth-token").value = settings.authToken || "";
  await refreshHealth();
});
