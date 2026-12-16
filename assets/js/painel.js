import { JogosController, calcularSelo } from "./jogos-engine.js";
import { getSupabase, getStoredConfig, isConfigured, saveLocalConfig, createRealtimeBus, showToast } from "./supabase-client.js";
import { getTwitchCfg, saveTwitchCfg, clearTwitchToken, parseOAuthHash, startTwitchLogin, TwitchEventSubClient, createTwitchClip } from "./twitch-cloud.js";

let sb = null;
let bus = null;
let twitchClient = null;
let jogos = null;
let obsState = { online: false, cenaAtual: "", cenas: [], audioInputs: [], fontesPorCena: {} };
let selectedSceneFilter = "";

const setupBox = document.getElementById("setup-box");
const loginBox = document.getElementById("login-box");
const appContent = document.getElementById("app-content");
const stCloud = document.getElementById("st-cloud");
const stObs = document.getElementById("st-obs");
const stTwitch = document.getElementById("st-twitch");
const stLive = document.getElementById("st-live");
const btnLogout = document.getElementById("btn-logout");

// URLs dinâmicas
const baseUrl = location.href.split("#")[0].split("?")[0].replace(/\/[^/]*$/, "/");
document.getElementById("deck-url-input").value = baseUrl + "deck.html";
document.getElementById("deck-som-url").value = baseUrl + "deck-som.html";
document.getElementById("ponte-url").value = baseUrl + "ponte.html";
document.getElementById("chat-url").value = baseUrl + "chat.html";
document.getElementById("alertas-url").value = baseUrl + "alertas.html";
document.getElementById("avatar-url").value = baseUrl + "avatar.html";
document.getElementById("resgates-url").value = baseUrl + "resgates.html";
document.getElementById("portao-url").value = baseUrl + "portao.html";
document.getElementById("duelo-url").value = baseUrl + "duelo.html";
document.getElementById("sakura-url").value = baseUrl + "sakura.html";
document.getElementById("wwe-obs-url").value = baseUrl + "wwe.html?obs=1";
document.getElementById("tga-obs-url").value = baseUrl + "tga-obs.html";

function copyInput(id) {
  navigator.clipboard.writeText(document.getElementById(id).value);
  showToast("Endereço copiado!");
}
document.getElementById("btn-copy-deck").onclick = () => copyInput("deck-url-input");
document.getElementById("btn-copy-deck-som").onclick = () => copyInput("deck-som-url");

// Abas
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.add("hidden"));
    btn.classList.add("active");
    document.getElementById("tab-" + btn.dataset.tab).classList.remove("hidden");
  });
});

// ================= OBS =================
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
    `Replay Buffer: ${obsState.replayActive ? "Ligado" : "Desligado"} · Gravação: ${obsState.recording ? "Gravando" : "Parada"}`;
  document.getElementById("btn-restore-audio").classList.toggle("hidden", !obsState.temBackupMudo);

  const scenesGrid = document.getElementById("scenes-grid");
  scenesGrid.innerHTML = "";
  const activeFilter = selectedSceneFilter || obsState.cenaAtual;

  for (const c of obsState.cenas || []) {
    const b = document.createElement("button");
    b.className = "scene-btn" + (c === obsState.cenaAtual ? " active" : "");
    b.innerHTML = `<span>${c}</span>${c === obsState.cenaAtual ? '<span class="badge-live">NO AR</span>' : ""}`;
    b.onclick = () => {
      selectedSceneFilter = c;
      if (document.getElementById("chk-switch-scene").checked && bus) bus.send("obs_set_scene", { cena: c });
      renderObs();
    };
    scenesGrid.appendChild(b);
  }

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
      </div>`;
    row.querySelector("button").onclick = () => bus && bus.send("obs_toggle_mute", { fonte: inp.nome });
    row.querySelector("input[type=range]").oninput = (e) => bus && bus.send("obs_set_volume", { fonte: inp.nome, volumeMul: Number(e.target.value) });
    mixerList.appendChild(row);
  }
}

document.getElementById("chk-show-all-audio").onchange = renderObs;
document.getElementById("btn-mute-all").onclick = () => bus && bus.send("obs_mute_all", {});
document.getElementById("btn-restore-audio").onclick = () => bus && bus.send("obs_restore_audio", {});
document.getElementById("btn-toggle-stream").onclick = () => bus && bus.send("obs_toggle_stream", {});
document.getElementById("btn-toggle-record").onclick = () => bus && bus.send("obs_toggle_record", {});

async function triggerClip() {
  if (bus) bus.send("obs_save_replay", {});
  showToast("✂ Clipando no OBS...");
  if (getTwitchCfg().accessToken) {
    try {
      const clip = await createTwitchClip();
      document.getElementById("clip-link-box").innerHTML = `Clipe Twitch criado: <a href="${clip.editUrl}" target="_blank">Editar título</a> · <a href="${clip.url}" target="_blank">${clip.url}</a>`;
      showToast("✂ Clipe criado na Twitch!");
    } catch (err) {
      document.getElementById("clip-link-box").textContent = "Twitch: " + err.message;
    }
  }
}
document.getElementById("btn-clip-top").onclick = triggerClip;
document.getElementById("btn-clip-obs").onclick = triggerClip;

// ================= TWITCH & CHAT =================
const chatFeed = document.getElementById("chat-feed");
function appendFeed(nome, texto) {
  const line = document.createElement("div");
  line.style.marginBottom = "4px";
  line.innerHTML = `<b style="color:#d4af37">${nome}:</b> ${texto}`;
  chatFeed.appendChild(line);
  chatFeed.scrollTop = chatFeed.scrollHeight;
}

const twInput = document.getElementById("tw-client-id");
twInput.value = getTwitchCfg().clientId || "";

document.getElementById("btn-tw-login").onclick = () => {
  const cid = twInput.value.trim();
  if (!cid) return showToast("Informe o Client ID da Twitch.");
  saveTwitchCfg({ clientId: cid });
  startTwitchLogin(cid);
};

async function connectTwitchEventSub() {
  if (!getTwitchCfg().accessToken) return showToast("Clique em Conectar com a Twitch primeiro.");
  twitchClient = new TwitchEventSubClient(
    (tipo, dados) => {
      if (bus) bus.send(tipo, dados);
      if (tipo === "chat_msg") {
        appendFeed(dados.nome, dados.texto);
        if (dados.mod && dados.texto.trim().toLowerCase() === "!clip") triggerClip();
        jogos?.processarMensagem(dados);
      } else if (tipo === "resgate") {
        showToast(`🎁 Resgate: ${dados.titulo} (${dados.nome})`);
        const rt = (dados.titulo || "").toLowerCase();
        if (rt.includes("sakura")) jogos?.dispararRajadaSakura(dados.nome);
        if (rt.includes("duelo")) jogos?.iniciarDuelo(3);
      }
    },
    (status, msg) => {
      document.getElementById("tw-status-text").textContent = msg;
      stTwitch.className = "pill " + (status === "online" ? "ok" : status === "connecting" ? "warn" : "live");
      stTwitch.innerHTML = `<span class="dot"></span> ${status === "online" ? "Twitch ON" : "Twitch OFF"}`;
    }
  );
  try { await twitchClient.connect(); } catch (err) { showToast("Erro Twitch: " + err.message); }
}

document.getElementById("btn-tw-connect").onclick = connectTwitchEventSub;
document.getElementById("btn-tw-logout").onclick = () => {
  twitchClient?.disconnect();
  clearTwitchToken();
  stTwitch.className = "pill";
  stTwitch.innerHTML = `<span class="dot"></span> Twitch OFF`;
  document.getElementById("tw-status-text").textContent = "Desconectado.";
};

document.getElementById("btn-chat-test").onclick = () => {
  const nome = document.getElementById("chat-test-user").value.trim() || "KouGa";
  const texto = document.getElementById("chat-test-msg").value.trim();
  if (!texto || !bus) return;
  const msgObj = { uid: "teste_" + nome.toLowerCase(), nome, texto, plataforma: "teste", cor: "#d4af37" };
  bus.send("chat_msg", msgObj);
  jogos?.processarMensagem(msgObj);
  appendFeed(nome, texto);
  document.getElementById("chat-test-msg").value = "";
};

// ================= ALERTAS =================
document.querySelectorAll("[data-test-alerta]").forEach((btn) => {
  btn.onclick = () => {
    const tipo = btn.dataset.testAlerta;
    const nome = document.getElementById("alerta-test-nome").value.trim() || "KouGa";
    const det = tipo === "seguidor" ? "Novo seguidor!" : tipo === "membro" ? "Novo membro do canal!" : "Apoiou a live!";
    if (bus) bus.send("alerta", { tipo, nome, detalhe: det });
    showToast("Alerta de teste enviado!");
  };
});

// ================= AVATARES =================
async function loadAvatares() {
  const { data } = await sb.from("avatares").select("*").order("criado_em", { ascending: false });
  const list = document.getElementById("av-list");
  list.innerHTML = "";
  for (const av of data || []) {
    const row = document.createElement("div");
    row.className = "mixer-row";
    row.innerHTML = `
      <div class="row">
        <img src="${av.boca_fechada_url}" style="width:42px;height:42px;object-fit:contain;border-radius:6px;background:#0b0b0e;" />
        <div><b>${av.nome}</b> ${av.ativo ? '<span class="pill ok" style="margin-left:6px;">ATIVO</span>' : ""}</div>
      </div>
      <div class="row">
        <button class="btn-sm btn-gold">Ativar</button>
        <button class="btn-sm btn-danger">✕</button>
      </div>`;
    row.querySelector(".btn-gold").onclick = async () => {
      await sb.from("avatares").update({ ativo: false }).neq("id", "___");
      await sb.from("avatares").update({ ativo: true }).eq("id", av.id);
      if (bus) bus.send("avatar_updated", { id: av.id });
      loadAvatares();
    };
    row.querySelector(".btn-danger").onclick = async () => {
      await sb.from("avatares").delete().eq("id", av.id);
      if (bus) bus.send("avatar_updated", {});
      loadAvatares();
    };
    list.appendChild(row);
  }
}

document.getElementById("btn-av-save").onclick = async () => {
  const nome = document.getElementById("av-nome").value.trim() || "Avatar";
  const f1 = document.getElementById("av-fechada").files[0];
  const f2 = document.getElementById("av-aberta").files[0];
  if (!f1 || !f2) return showToast("Envie as duas imagens (boca fechada e boca aberta).");
  const cfg = getStoredConfig();
  showToast("Enviando imagens do avatar...");
  const id = "av_" + Date.now();
  const up = async (file, tag) => {
    const ext = file.name.split(".").pop() || "png";
    const path = `avatares/${id}_${tag}.${ext}`;
    const { error } = await sb.storage.from(cfg.bucket).upload(path, file, { upsert: true });
    if (error) throw error;
    return sb.storage.from(cfg.bucket).getPublicUrl(path).data.publicUrl;
  };
  try {
    const [u1, u2] = await Promise.all([up(f1, "fechada"), up(f2, "aberta")]);
    await sb.from("avatares").insert({ id, nome, boca_fechada_url: u1, boca_aberta_url: u2, ativo: true });
    if (bus) bus.send("avatar_updated", { id });
    document.getElementById("av-nome").value = "";
    loadAvatares();
    showToast("Avatar salvo!");
  } catch (err) { showToast("Erro upload: " + err.message); }
};

const avLimiar = document.getElementById("av-limiar");
avLimiar.oninput = () => {
  document.getElementById("av-limiar-val").textContent = avLimiar.value + "%";
  if (bus) bus.send("avatar_config", { limiar: Number(avLimiar.value) });
};
const btnTalk = document.getElementById("btn-av-talk");
btnTalk.onmousedown = btnTalk.ontouchstart = () => bus && bus.send("avatar_force_talk", { ativo: true });
btnTalk.onmouseup = btnTalk.onmouseleave = btnTalk.ontouchend = () => bus && bus.send("avatar_force_talk", { ativo: false });
document.getElementById("btn-av-show").onclick = () => bus && bus.send("avatar_visibility", { visivel: true });

// ================= RESGATES =================
document.querySelectorAll("[data-resg]").forEach((btn) => {
  btn.onclick = () => {
    if (!bus) return;
    bus.send("resgate", {
      titulo: btn.dataset.resg,
      nome: document.getElementById("resg-nome").value.trim() || "KouGa",
      texto: document.getElementById("resg-texto").value.trim()
    });
    showToast("Resgate disparado: " + btn.dataset.resg);
  };
});

// ================= REALTIME & BOOT =================
function startRealtime() {
  bus = createRealtimeBus((payload) => {
    if (payload.tipo === "obs_state") {
      obsState = payload.dados;
      renderObs();
    } else if (payload.tipo === "obs_replay_saved") {
      showToast("✂ Clipe de 15s salvo pelo OBS!");
    }
  }, (status) => {
    if (status === "SUBSCRIBED") {
      stCloud.className = "pill ok";
      stCloud.innerHTML = `<span class="dot"></span> Nuvem Online`;
      bus.send("obs_request_state", {});
    }
  });
}

document.getElementById("btn-save-cfg").onclick = () => {
  saveLocalConfig(document.getElementById("cfg-url").value, document.getElementById("cfg-key").value);
  location.reload();
};
document.getElementById("btn-do-login").onclick = async () => {
  const { error } = await sb.auth.signInWithPassword({
    email: document.getElementById("in-email").value.trim(),
    password: document.getElementById("in-pass").value
  });
  if (error) document.getElementById("login-msg").textContent = error.message;
  else location.reload();
};
btnLogout.onclick = async () => { await sb.auth.signOut(); location.reload(); };

async function boot() {
  const gotToken = parseOAuthHash();
  if (!isConfigured()) { setupBox.classList.remove("hidden"); return; }
  sb = getSupabase();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { loginBox.classList.remove("hidden"); return; }
  btnLogout.classList.remove("hidden");
  appContent.classList.remove("hidden");
  startRealtime();
  loadAvatares();
  initJogos();
  if (gotToken || getTwitchCfg().accessToken) connectTwitchEventSub();
}

boot();


// ================= JOGOS & SELOS (FASE 3) =================
async function loadSelos() {
  const { data } = await sb.from("selos").select("*").order("pontos", { ascending: false }).limit(25);
  const el = document.getElementById("selos-list");
  if (!el) return;
  if (!data || !data.length) {
    el.innerHTML = '<p class="muted-text">Nenhum ponto registrado ainda.</p>';
    return;
  }
  el.innerHTML = data.map((s, i) => {
    const selo = calcularSelo(s.pontos);
    return `<div class="mixer-row"><div><b>#${i + 1} ${s.nome}</b> <span style="color:${selo.cor};margin-left:6px;">${selo.simbolo} ${selo.nome}</span></div><div><b>${s.pontos} pts</b></div></div>`;
  }).join("");
}

function initJogos() {
  jogos = new JogosController({
    sb, bus,
    onToast: showToast,
    onUpdate: () => {
      document.getElementById("st-portao").textContent = jogos.portao.ativo ? `Ativo (${jogos.portao.fase} · ${jogos.portao.tempoRestante}s)` : "Parado.";
      document.getElementById("st-duelo").textContent = jogos.duelo.ativo ? `Rodada ${jogos.duelo.rodada}/${jogos.duelo.totalRodadas} (${jogos.duelo.fase})` : "Parado.";
    }
  });
  document.getElementById("btn-portao-start").onclick = () => jogos.iniciarPortao();
  document.getElementById("btn-portao-stop").onclick = () => jogos.pararPortao();
  document.getElementById("btn-duelo-start").onclick = () => jogos.iniciarDuelo(3);
  document.getElementById("btn-duelo-stop").onclick = () => jogos.pararDuelo();
  document.getElementById("btn-sakura-rajada").onclick = () => jogos.dispararRajadaSakura("KouGa");
  document.getElementById("btn-selos-reload").onclick = loadSelos;
  document.getElementById("btn-simulador").onclick = (e) => {
    const on = jogos.toggleSimulador((m) => appendFeed(m.nome, m.texto));
    e.target.textContent = on ? "Desligar Espectadores de Teste" : "Ligar Espectadores de Teste";
    e.target.className = on ? "btn-danger" : "btn-primary";
  };
  loadSelos();
}
