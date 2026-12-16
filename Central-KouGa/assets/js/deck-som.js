import { createRealtimeBus, isConfigured } from "./supabase-client.js";

const activeAudios = new Set();
const statusEl = document.getElementById("status");
const params = new URLSearchParams(location.search);
const debugMode = params.get("debug") === "1";

function showMsg(txt) {
  if (!debugMode) return;
  statusEl.textContent = txt;
  statusEl.classList.add("visivel");
  clearTimeout(statusEl._t);
  statusEl._t = setTimeout(() => statusEl.classList.remove("visivel"), 3000);
}

function stopAll() {
  activeAudios.forEach((a) => {
    try { a.pause(); a.currentTime = 0; } catch {}
  });
  activeAudios.clear();
  showMsg("Todos os sons parados");
}

function playSound(url, volume = 1, nome = "Som") {
  if (!url) return;
  const audio = new Audio(url);
  audio.volume = Math.max(0, Math.min(1, Number(volume)));
  activeAudios.add(audio);
  audio.onended = () => activeAudios.delete(audio);
  audio.onerror = () => activeAudios.delete(audio);
  audio.play().then(() => {
    showMsg("Tocando: " + nome);
  }).catch((err) => {
    showMsg("Erro áudio: " + err.message);
  });
}

if (isConfigured()) {
  createRealtimeBus((payload) => {
    if (payload.tipo === "deck_play_sound") {
      playSound(payload.dados.url, payload.dados.volume ?? 1, payload.dados.nome);
    } else if (payload.tipo === "deck_stop_all") {
      stopAll();
    }
  }, (status) => {
    if (status === "SUBSCRIBED") showMsg("Deck de sons conectado");
  });
} else {
  showMsg("Configure o Supabase no config.js");
}
