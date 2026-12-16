import { getSupabase, isConfigured, saveLocalConfig, createRealtimeBus, showToast } from "./supabase-client.js";

let sb = null;
let bus = null;
let obsState = { online: false, cenaAtual: "", cenas: [], audioInputs: [], fontesPorCena: {} };
let selectedSceneFilter = "";

const setupBox = document.getElementById("setup-box");
const loginBox = document.getElementById("login-box");
const appContent = document.getElementById("app-content");
const stCloud = document.getElementById("st-cloud");
const stObs = document.getElementById("st-obs");
const stLive = document.getElementById("st-live");
const btnLogout = document.getElementById("btn-logout");

// URLs dinâmicas baseadas no endereço hospedado
const baseUrl = location.href.replace(/\/[^/]*$/, "/");
document.getElementById("deck-url-input").value = baseUrl + "deck.html";
document.getElementById("deck-som-url").value = baseUrl + "deck-som.html";
document.getElementById("ponte-url").value = baseUrl + "ponte.html";

function copyInput(id) {
  const el = document.getElementById(id);
  navigator.clipboard.writeText(el.value);
  showToast("Endereço copiado!");
}
document.getElementById("btn-copy-deck").onclick = () => copyInput("deck-url-input");
document.getElementById("btn-copy-deck-som").onclick = () => copyInput("deck-som-url");
document.getElementById("btn-copy-ponte").onclick = () => copyInput("ponte-url");

// Navegação de abas
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.add("hidden"));
    btn.classList.add("active");
    document.getElementById("tab-" + btn.dataset.tab).classList.remove("hidden");
  });
});

function renderObs() {
  if (!obsState.online) {
    stObs.className = "pill live";
    stObs.innerHTML = `<span class="dot"></span> OBS Offline`;
    stLive.classList.add("hidden");
    return;
  }

  stObs.className = "pill ok";
  stObs.innerHTML = `<span class="dot"></span> OBS Online`;
  stLive.classList.toggle("hidden", !obsState.streaming);
  if (obsState.streaming) stLive.className = "pill live";

  document.getElementById("replay-info").textContent =
    `Replay Buffer: ${obsState.replayActive ? "Ligado (pronto para clipar)" : "Desligado no OBS"} · Gravação: ${obsState.recording ? "Gravando" : "Parada"}`;

  document.getElementById("btn-restore-audio").classList.toggle("hidden", !obsState.temBackupMudo);

  // Cenas
  const scenesGrid = document.getElementById("scenes-grid");
  scenesGrid.innerHTML = "";
  const activeFilter = selectedSceneFilter || obsState.cenaAtual;

  for (const c of obsState.cenas || []) {
    const b = document.createElement("button");
    b.className = "scene-btn" + (c === obsState.cenaAtual ? " active" : "");
    b.innerHTML = `<span>${c}</span>${c === obsState.cenaAtual ? '<span class="badge-live">NO AR</span>' : ""}`;
    b.onclick = () => {
      selectedSceneFilter = c;
      if (document.getElementById("chk-switch-scene").checked && bus) {
        bus.send("obs_set_scene", { cena: c });
      }
      renderObs();
    };
    scenesGrid.appendChild(b);
  }

  // Mixer
  const mixerList = document.getElementById("mixer-list");
  mixerList.innerHTML = "";
  const showAll = document.getElementById("chk-show-all-audio").checked;
  const sceneSources = new Set((obsState.fontesPorCena && obsState.fontesPorCena[activeFilter]) || []);

  const filtered = (obsState.audioInputs || []).filter((inp) => {
    if (showAll) return true;
    const low = inp.nome.toLowerCase();
    if (low.includes("mic") || low.includes("desktop") || low.includes("áudio do desktop")) return true;
    return sceneSources.has(inp.nome);
  });

  if (filtered.length === 0) {
    mixerList.innerHTML = `<p class="muted-text">Nenhuma fonte de áudio visível nesta cena. Marque "Mostrar todas" para ver o mixer completo.</p>`;
    return;
  }

  for (const inp of filtered) {
    const row = document.createElement("div");
    row.className = "mixer-row" + (inp.mudo ? " muted" : "");
    const dbText = inp.volumeDb <= -99 ? "-∞ dB" : `${inp.volumeDb.toFixed(1)} dB`;

    row.innerHTML = `
      <div class="mixer-name">${inp.nome}</div>
      <button class="btn-sm ${inp.mudo ? "btn-danger" : ""}">${inp.mudo ? "MUDO" : "ATIVO"}</button>
      <div class="mixer-controls">
        <input type="range" min="0" max="1" step="0.02" value="${Math.min(1, inp.volumeMul)}" />
        <span class="mixer-db">${dbText}</span>
      </div>
    `;

    row.querySelector("button").onclick = () => {
      if (bus) bus.send("obs_toggle_mute", { fonte: inp.nome });
    };

    const slider = row.querySelector("input[type=range]");
    slider.oninput = (e) => {
      if (bus) bus.send("obs_set_volume", { fonte: inp.nome, volumeMul: Number(e.target.value) });
    };

    mixerList.appendChild(row);
  }
}

document.getElementById("chk-show-all-audio").onchange = renderObs;
document.getElementById("btn-mute-all").onclick = () => bus && bus.send("obs_mute_all", {});
document.getElementById("btn-restore-audio").onclick = () => bus && bus.send("obs_restore_audio", {});
document.getElementById("btn-toggle-stream").onclick = () => bus && bus.send("obs_toggle_stream", {});
document.getElementById("btn-toggle-record").onclick = () => bus && bus.send("obs_toggle_record", {});

const triggerClip = () => {
  if (!bus) return;
  bus.send("obs_save_replay", {});
  showToast("✂ Pedido de clipe enviado ao OBS...");
};
document.getElementById("btn-clip-top").onclick = triggerClip;
document.getElementById("btn-clip-obs").onclick = triggerClip;

function startRealtime() {
  bus = createRealtimeBus((payload) => {
    if (payload.tipo === "obs_state") {
      obsState = payload.dados;
      renderObs();
    } else if (payload.tipo === "obs_replay_saved") {
      showToast("✂ Clipe de 15s salvo na pasta do OBS!");
    }
  }, (status) => {
    if (status === "SUBSCRIBED") {
      stCloud.className = "pill ok";
      stCloud.innerHTML = `<span class="dot"></span> Nuvem Online`;
      bus.send("obs_request_state", {});
    }
  });
}

// Setup & Auth
document.getElementById("btn-save-cfg").onclick = () => {
  const url = document.getElementById("cfg-url").value.trim();
  const key = document.getElementById("cfg-key").value.trim();
  if (!url || !key) return showToast("Preencha URL e Anon Key.");
  saveLocalConfig(url, key);
  location.reload();
};

document.getElementById("btn-do-login").onclick = async () => {
  const email = document.getElementById("in-email").value.trim();
  const password = document.getElementById("in-pass").value;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    document.getElementById("login-msg").textContent = error.message;
  } else {
    location.reload();
  }
};

btnLogout.onclick = async () => {
  await sb.auth.signOut();
  location.reload();
};

async function boot() {
  if (!isConfigured()) {
    setupBox.classList.remove("hidden");
    return;
  }
  sb = getSupabase();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    loginBox.classList.remove("hidden");
    return;
  }
  btnLogout.classList.remove("hidden");
  appContent.classList.remove("hidden");
  startRealtime();
}

boot();
