import { ObsWsClient } from "./obs-ws-v5.js";
import { createRealtimeBus, isConfigured } from "./supabase-client.js";

const LS_OBS = "kouga_obs_bridge_cfg";
const obs = new ObsWsClient();
let bus = null;
let mutedBackup = null;
let reconnectTimer = null;
let lastVoiceSent = 0;

const elUrl = document.getElementById("obs-url");
const elPass = document.getElementById("obs-pass");
const elMic = document.getElementById("obs-mic");
const elAutoReplay = document.getElementById("obs-auto-replay");
const elLog = document.getElementById("log");
const stCloud = document.getElementById("st-cloud");
const stObs = document.getElementById("st-obs");
const stReplay = document.getElementById("st-replay");
const micFill = document.getElementById("mic-fill");

function log(msg) {
  const time = new Date().toLocaleTimeString("pt-BR");
  elLog.innerHTML = `[${time}] ${msg}<br>` + elLog.innerHTML;
}

function setPill(el, cls, text) {
  el.className = "pill " + cls;
  el.innerHTML = `<span class="dot"></span> ${text}`;
}

function loadObsCfg() {
  try {
    const saved = JSON.parse(localStorage.getItem(LS_OBS) || "{}");
    if (saved.url) elUrl.value = saved.url;
    if (saved.pass) elPass.value = saved.pass;
    if (saved.mic) elMic.value = saved.mic;
    if (typeof saved.autoReplay === "boolean") elAutoReplay.checked = saved.autoReplay;
  } catch {}
}

function saveObsCfg() {
  localStorage.setItem(LS_OBS, JSON.stringify({
    url: elUrl.value.trim() || "ws://127.0.0.1:4455",
    pass: elPass.value,
    mic: elMic.value.trim() || "Mic/Aux",
    autoReplay: elAutoReplay.checked
  }));
}

// Coleta estado completo do OBS (cenas, fontes de áudio, status live/rec/replay)
async function collectObsState() {
  if (!obs.connected) return { online: false };

  const [scenesRes, inputsRes, streamRes, recordRes, replayRes] = await Promise.all([
    obs.call("GetSceneList"),
    obs.call("GetInputList"),
    obs.call("GetStreamStatus").catch(() => ({ outputActive: false })),
    obs.call("GetRecordStatus").catch(() => ({ outputActive: false })),
    obs.call("GetReplayBufferStatus").catch(() => ({ outputActive: false }))
  ]);

  const cenas = (scenesRes.scenes || []).map((s) => s.sceneName).reverse();
  const cenaAtual = scenesRes.currentProgramSceneName || "";

  // Filtra apenas fontes que possuem áudio (tentando ler volume/mute)
  const audioInputs = [];
  for (const inp of inputsRes.inputs || []) {
    try {
      const [vol, mute] = await Promise.all([
        obs.call("GetInputVolume", { inputName: inp.inputName }),
        obs.call("GetInputMute", { inputName: inp.inputName })
      ]);
      audioInputs.push({
        nome: inp.inputName,
        tipo: inp.inputKind,
        mudo: Boolean(mute.inputMuted),
        volumeMul: Number(vol.inputVolumeMul ?? 1),
        volumeDb: Number(vol.inputVolumeDb ?? 0)
      });
    } catch {
      // Fontes sem áudio (imagem, texto, etc.) são ignoradas automaticamente
    }
  }

  // Descobre quais fontes pertencem a cada cena (para filtro por cena)
  const fontesPorCena = {};
  for (const c of cenas) {
    try {
      const items = await obs.call("GetSceneItemList", { sceneName: c });
      fontesPorCena[c] = (items.sceneItems || []).map((i) => i.sourceName);
    } catch {
      fontesPorCena[c] = [];
    }
  }

  // Ordena microfone e desktop primeiro
  audioInputs.sort((a, b) => {
    const score = (n) => {
      const l = n.toLowerCase();
      if (l.includes("mic")) return 0;
      if (l.includes("desktop") || l.includes("áudio do desktop") || l.includes("audio do desktop")) return 1;
      return 2;
    };
    return score(a.nome) - score(b.nome) || a.nome.localeCompare(b.nome);
  });

  setPill(stReplay, replayRes.outputActive ? "ok" : "", replayRes.outputActive ? "Replay ON" : "Replay OFF");

  return {
    online: true,
    cenaAtual,
    cenas,
    audioInputs,
    fontesPorCena,
    streaming: Boolean(streamRes.outputActive),
    recording: Boolean(recordRes.outputActive),
    replayActive: Boolean(replayRes.outputActive),
    temBackupMudo: Boolean(mutedBackup && mutedBackup.length > 0)
  };
}

async function broadcastState() {
  if (!bus) return;
  try {
    const estado = await collectObsState();
    await bus.send("obs_state", estado);
  } catch (err) {
    log("Erro ao sincronizar estado: " + err.message);
  }
}

async function handleRemoteCommand(payload) {
  if (!payload || !payload.tipo) return;
  const { tipo, dados = {} } = payload;

  if (tipo === "obs_request_state") {
    await broadcastState();
    return;
  }

  if (!obs.connected) return;

  try {
    switch (tipo) {
      case "obs_set_scene":
        await obs.call("SetCurrentProgramScene", { sceneName: dados.cena });
        log(`Cena alterada para: ${dados.cena}`);
        break;

      case "obs_toggle_mute":
        await obs.call("ToggleInputMute", { inputName: dados.fonte });
        log(`Alternado mudo: ${dados.fonte}`);
        break;

      case "obs_set_volume":
        await obs.call("SetInputVolume", {
          inputName: dados.fonte,
          inputVolumeMul: Math.max(0, Math.min(1, Number(dados.volumeMul)))
        });
        break;

      case "obs_mute_all": {
        const estado = await collectObsState();
        mutedBackup = estado.audioInputs.filter((i) => !i.mudo).map((i) => i.nome);
        for (const nome of mutedBackup) {
          await obs.call("SetInputMute", { inputName: nome, inputMuted: true });
        }
        log(`Silenciadas ${mutedBackup.length} fontes.`);
        break;
      }

      case "obs_restore_audio": {
        if (mutedBackup && mutedBackup.length) {
          for (const nome of mutedBackup) {
            await obs.call("SetInputMute", { inputName: nome, inputMuted: false }).catch(() => {});
          }
          log(`Restaurado som de ${mutedBackup.length} fontes.`);
          mutedBackup = null;
        }
        break;
      }

      case "obs_save_replay":
        await obs.call("SaveReplayBuffer");
        log("Clipe (Replay Buffer) salvo no PC!");
        if (bus) bus.send("obs_replay_saved", { ok: true });
        break;

      case "obs_toggle_stream":
        await obs.call("ToggleStream");
        break;

      case "obs_toggle_record":
        await obs.call("ToggleRecord");
        break;

      case "obs_set_source_visible": {
        // Útil para esconder/mostrar modelo VTuber nas reações (Fase 2)
        const cenas = dados.cena ? [dados.cena] : (await obs.call("GetSceneList")).scenes.map((s) => s.sceneName);
        for (const sceneName of cenas) {
          try {
            const { sceneItemId } = await obs.call("GetSceneItemId", {
              sceneName,
              sourceName: dados.fonte
            });
            await obs.call("SetSceneItemEnabled", {
              sceneName,
              sceneItemId,
              sceneItemEnabled: Boolean(dados.visivel)
            });
          } catch {}
        }
        break;
      }
    }
    await broadcastState();
  } catch (err) {
    log("Erro comando " + tipo + ": " + err.message);
  }
}

async function connectObs() {
  clearTimeout(reconnectTimer);
  saveObsCfg();
  const url = elUrl.value.trim() || "ws://127.0.0.1:4455";
  const pass = elPass.value;

  setPill(stObs, "warn", "Conectando OBS...");
  try {
    // EventSubscriptions: General | Scenes | Inputs | Outputs | InputVolumeMeters (1 << 16)
    const subs = 1 | 4 | 8 | 64 | 65536;
    await obs.connect(url, pass, subs);
    setPill(stObs, "ok", "OBS Conectado");
    log("Conectado ao OBS WebSocket.");

    if (elAutoReplay.checked) {
      const rp = await obs.call("GetReplayBufferStatus").catch(() => ({ outputActive: false }));
      if (!rp.outputActive) {
        await obs.call("StartReplayBuffer").catch(() => log("Aviso: ative o Replay Buffer nas configurações do OBS."));
      }
    }
    await broadcastState();
  } catch (err) {
    setPill(stObs, "live", "OBS Offline");
    log("Falha OBS: " + err.message);
    if (!err.message.toLowerCase().includes("senha") && !err.message.includes("4009")) {
      reconnectTimer = setTimeout(connectObs, 5000);
    }
  }
}

// Eventos vindos do próprio OBS
obs.on("CurrentProgramSceneChanged", () => broadcastState());
obs.on("InputMuteStateChanged", () => broadcastState());
obs.on("InputVolumeChanged", () => broadcastState());
obs.on("StreamStateChanged", () => broadcastState());
obs.on("RecordStateChanged", () => broadcastState());
obs.on("ReplayBufferStateChanged", () => broadcastState());
obs.on("close", () => {
  setPill(stObs, "live", "OBS Desconectado");
  if (bus) bus.send("obs_state", { online: false });
  reconnectTimer = setTimeout(connectObs, 5000);
});

// Medidor de voz (para o PNGtuber)
obs.on("InputVolumeMeters", (data) => {
  const target = (elMic.value || "Mic/Aux").toLowerCase();
  const mic = (data.inputs || []).find((i) => i.inputName.toLowerCase() === target);
  if (!mic) return;
  const levels = mic.inputLevelsMul || [];
  let peak = 0;
  for (const ch of levels) {
    if (Array.isArray(ch) && ch[1] > peak) peak = ch[1];
  }
  const pct = Math.min(100, Math.round(Math.pow(peak, 0.5) * 100));
  micFill.style.width = pct + "%";

  const now = Date.now();
  if (bus && now - lastVoiceSent > 70) {
    lastVoiceSent = now;
    bus.send("obs_voice_level", { nivel: pct });
  }
});

// Inicialização
function initCloud() {
  if (!isConfigured()) {
    setPill(stCloud, "live", "Configure Supabase");
    log("Preencha SUPABASE_URL e SUPABASE_ANON_KEY no config.js (ou pelo painel).");
    return;
  }
  bus = createRealtimeBus(handleRemoteCommand, (status) => {
    if (status === "SUBSCRIBED") {
      setPill(stCloud, "ok", "Nuvem Online");
      log("Conectado ao barramento em tempo real (Supabase).");
      broadcastState();
    } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
      setPill(stCloud, "live", "Erro Nuvem");
    }
  });
}

document.getElementById("btn-connect").addEventListener("click", connectObs);
document.getElementById("btn-sync").addEventListener("click", broadcastState);

loadObsCfg();
initCloud();
connectObs();
