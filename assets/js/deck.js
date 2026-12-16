import { getSupabase, getStoredConfig, createRealtimeBus, showToast, isConfigured } from "./supabase-client.js";

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

let sb = null;
let bus = null;
let botoes = [];
let obsState = { online: false, cenaAtual: "", cenas: [], audioInputs: [] };
let editing = false;
let editingPadId = null;
let deferredInstall = null;

const grid = document.getElementById("deck-grid");
const pillObs = document.getElementById("deck-obs-pill");
const authModal = document.getElementById("auth-modal");
const padModal = document.getElementById("pad-modal");

// PWA install prompt
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstall = e;
  document.getElementById("btn-install-pwa").classList.remove("hidden");
});
document.getElementById("btn-install-pwa").addEventListener("click", async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  document.getElementById("btn-install-pwa").classList.add("hidden");
});

// Colunas salvas por aparelho
const selCols = document.getElementById("sel-cols");
const savedCols = localStorage.getItem("kouga_deck_cols") || "auto";
selCols.value = savedCols;
applyCols(savedCols);
selCols.addEventListener("change", () => {
  localStorage.setItem("kouga_deck_cols", selCols.value);
  applyCols(selCols.value);
});
function applyCols(v) {
  grid.className = "deck-grid" + (v !== "auto" ? " cols-" + v : "");
}

async function loadPads() {
  const { data, error } = await sb.from("deck_botoes").select("*").order("ordem", { ascending: true });
  if (error) {
    showToast("Erro ao carregar botões: " + error.message);
    return;
  }
  botoes = data || [];
  renderGrid();
}

function updateDatalists() {
  const cList = document.getElementById("obs-cenas-list");
  cList.innerHTML = (obsState.cenas || []).map((c) => `<option value="${c}">`).join("");
  const fList = document.getElementById("obs-fontes-list");
  fList.innerHTML = (obsState.audioInputs || []).map((i) => `<option value="${i.nome}">`).join("");
}

function renderGrid() {
  grid.innerHTML = "";
  if (botoes.length === 0) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:40px 16px;" class="muted-text">
      Nenhum botão ainda. Toque em <b>Editar</b> e depois em <b>+ Novo botão</b> para montar seu Deck.
    </div>`;
    return;
  }

  for (const b of botoes) {
    const el = document.createElement("button");
    el.className = "pad";

    if (b.tipo === "espaco") {
      el.classList.add("espaco");
      el.innerHTML = editing ? `<span style="color:var(--text-muted);font-size:1.2rem;">✕</span>` : "";
      el.onclick = () => {
        if (editing) deletePad(b.id);
      };
      grid.appendChild(el);
      continue;
    }

    el.style.background = `linear-gradient(145deg, ${b.cor || "#2b2b36"}, #14141a)`;
    let badge = "";

    if (b.tipo === "cena" && obsState.cenaAtual && obsState.cenaAtual === b.config?.cena) {
      el.classList.add("no-ar");
      badge = `<span class="pad-badge">NO AR</span>`;
    } else if (b.tipo === "mudo") {
      const inp = (obsState.audioInputs || []).find((i) => i.nome === b.config?.fonte);
      if (inp) {
        el.classList.add(inp.mudo ? "mudo-off" : "mudo-on");
        badge = `<span class="pad-badge">${inp.mudo ? "MUDO" : "ON"}</span>`;
      }
    }

    el.innerHTML = `${badge}<div class="pad-icon">${b.icone || "🔊"}</div><div class="pad-name">${b.nome || "Botão"}</div>`;
    el.onclick = () => {
      if (editing) {
        openPadModal(b);
      } else {
        triggerPad(b);
      }
    };
    grid.appendChild(el);
  }
}

function triggerPad(b) {
  if (!bus) return showToast("Sem conexão com a nuvem");
  if (b.tipo === "som") {
    bus.send("deck_play_sound", {
      url: b.config?.url,
      volume: b.config?.volume ?? 1,
      nome: b.nome
    });
    showToast("🔊 " + b.nome, 1200);
  } else if (b.tipo === "cena") {
    bus.send("obs_set_scene", { cena: b.config?.cena });
  } else if (b.tipo === "mudo") {
    bus.send("obs_toggle_mute", { fonte: b.config?.fonte });
  } else if (b.tipo === "clipe") {
    bus.send("obs_save_replay", {});
    showToast("✂ Salvando clipe de 15s...", 2000);
  }
}

// Modal de criação/edição
const padTipo = document.getElementById("pad-tipo");
const padNome = document.getElementById("pad-nome");
const padIcone = document.getElementById("pad-icone");
const padCor = document.getElementById("pad-cor");
const padVol = document.getElementById("pad-vol");
const padVolLabel = document.getElementById("pad-vol-label");
const padAudioFile = document.getElementById("pad-audio-file");
const padAudioAtual = document.getElementById("pad-audio-atual");
const padCenaNome = document.getElementById("pad-cena-nome");
const padMudoFonte = document.getElementById("pad-mudo-fonte");

padVol.addEventListener("input", () => {
  padVolLabel.textContent = Math.round(padVol.value * 100) + "%";
});
padTipo.addEventListener("change", syncPadFields);

function syncPadFields() {
  const t = padTipo.value;
  document.getElementById("cfg-som").classList.toggle("hidden", t !== "som");
  document.getElementById("cfg-cena").classList.toggle("hidden", t !== "cena");
  document.getElementById("cfg-mudo").classList.toggle("hidden", t !== "mudo");
}

function openPadModal(pad = null) {
  editingPadId = pad ? pad.id : null;
  document.getElementById("pad-modal-title").textContent = pad ? "Editar botão" : "Novo botão";
  document.getElementById("btn-pad-delete").classList.toggle("hidden", !pad);

  padTipo.value = pad ? pad.tipo : "som";
  padNome.value = pad ? pad.nome : "";
  padIcone.value = pad ? pad.icone : "🔊";
  padCor.value = pad ? pad.cor : "#c92a2a";
  padVol.value = pad?.config?.volume ?? 1;
  padVolLabel.textContent = Math.round(padVol.value * 100) + "%";
  padAudioFile.value = "";
  padAudioAtual.textContent = pad?.config?.url ? "Áudio atual salvo na nuvem." : "";
  padCenaNome.value = pad?.config?.cena || "";
  padMudoFonte.value = pad?.config?.fonte || "";

  syncPadFields();
  padModal.classList.add("open");
}

async function savePad() {
  const tipo = padTipo.value;
  const nome = padNome.value.trim() || "Botão";
  const icone = padIcone.value.trim() || "🔊";
  const cor = padCor.value;
  const existing = botoes.find((x) => x.id === editingPadId);
  const config = { ...(existing?.config || {}) };

  if (tipo === "som") {
    config.volume = Number(padVol.value);
    const file = padAudioFile.files[0];
    if (file) {
      const cfg = getStoredConfig();
      const ext = file.name.split(".").pop() || "mp3";
      const path = `deck-sons/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
      showToast("Enviando áudio para a nuvem...");
      const { error: upErr } = await sb.storage.from(cfg.bucket).upload(path, file, { upsert: true });
      if (upErr) return showToast("Erro upload: " + upErr.message);
      const { data: pub } = sb.storage.from(cfg.bucket).getPublicUrl(path);
      config.url = pub.publicUrl;
    } else if (!config.url) {
      return showToast("Escolha um arquivo de áudio.");
    }
  } else if (tipo === "cena") {
    config.cena = padCenaNome.value.trim();
  } else if (tipo === "mudo") {
    config.fonte = padMudoFonte.value.trim();
  }

  const id = editingPadId || "pad_" + Date.now();
  const ordem = existing ? existing.ordem : botoes.length;
  const { error } = await sb.from("deck_botoes").upsert({ id, ordem, tipo, nome, icone, cor, config });
  if (error) return showToast("Erro ao salvar: " + error.message);

  padModal.classList.remove("open");
  await loadPads();
  showToast("Botão salvo!");
}

async function deletePad(id) {
  const { error } = await sb.from("deck_botoes").delete().eq("id", id);
  if (error) return showToast("Erro ao excluir: " + error.message);
  padModal.classList.remove("open");
  await loadPads();
}

// Botões de barra
document.getElementById("btn-edit").addEventListener("click", (e) => {
  editing = !editing;
  document.body.classList.toggle("editing", editing);
  e.target.textContent = editing ? "Concluir" : "Editar";
  renderGrid();
});
document.getElementById("btn-add-pad").addEventListener("click", () => openPadModal(null));
document.getElementById("btn-add-space").addEventListener("click", async () => {
  await sb.from("deck_botoes").insert({
    id: "sp_" + Date.now(),
    ordem: botoes.length,
    tipo: "espaco"
  });
  await loadPads();
});
document.getElementById("btn-stop-all").addEventListener("click", () => {
  if (bus) bus.send("deck_stop_all", {});
  showToast("■ Todos os sons parados", 1200);
});
document.getElementById("btn-pad-cancel").addEventListener("click", () => padModal.classList.remove("open"));
document.getElementById("btn-pad-save").addEventListener("click", savePad);
document.getElementById("btn-pad-delete").addEventListener("click", () => editingPadId && deletePad(editingPadId));

// Login
document.getElementById("btn-login").addEventListener("click", async () => {
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-pass").value;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    document.getElementById("login-err").textContent = error.message;
  } else {
    authModal.classList.remove("open");
    startDeck();
  }
});

async function startDeck() {
  await loadPads();
  bus = createRealtimeBus((payload) => {
    if (payload.tipo === "obs_state") {
      obsState = payload.dados;
      pillObs.className = "pill " + (obsState.online ? "ok" : "live");
      pillObs.innerHTML = `<span class="dot"></span> ${obsState.online ? "OBS ON" : "OBS OFF"}`;
      updateDatalists();
      renderGrid();
    } else if (payload.tipo === "obs_replay_saved") {
      showToast("✂ Clipe salvo pelo OBS!");
    }
  }, (st) => {
    if (st === "SUBSCRIBED") bus.send("obs_request_state", {});
  });
}

async function boot() {
  if (!isConfigured()) {
    location.href = "./index.html";
    return;
  }
  sb = getSupabase();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    authModal.classList.add("open");
  } else {
    startDeck();
  }
}

boot();
