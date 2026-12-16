import { createClient } from "https://esm.sh/@supabase/supabase-js@2.47.10";

const LS_KEY = "kouga_supabase_cfg";

export function getStoredConfig() {
  const globalCfg = window.KOUGA_CONFIG || {};
  let localCfg = {};
  try {
    localCfg = JSON.parse(localStorage.getItem(LS_KEY) || "{}");
  } catch {}
  return {
    url: (globalCfg.SUPABASE_URL || localCfg.url || "").trim(),
    anonKey: (globalCfg.SUPABASE_ANON_KEY || localCfg.anonKey || "").trim(),
    canal: globalCfg.CANAL_REALTIME || "central-kouga-v1",
    bucket: globalCfg.BUCKET_MIDIAS || "midias"
  };
}

export function saveLocalConfig(url, anonKey) {
  localStorage.setItem(LS_KEY, JSON.stringify({ url: url.trim(), anonKey: anonKey.trim() }));
}

export function isConfigured() {
  const cfg = getStoredConfig();
  return Boolean(cfg.url && cfg.anonKey);
}

let _client = null;
export function getSupabase() {
  if (_client) return _client;
  const cfg = getStoredConfig();
  if (!cfg.url || !cfg.anonKey) return null;
  _client = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
  return _client;
}

export function createRealtimeBus(onMessage, onStatus) {
  const sb = getSupabase();
  if (!sb) return null;
  const cfg = getStoredConfig();
  const channel = sb.channel(cfg.canal, {
    config: { broadcast: { self: false } }
  });

  channel.on("broadcast", { event: "kouga" }, ({ payload }) => {
    if (onMessage && payload) onMessage(payload);
  });

  channel.subscribe((status) => {
    if (onStatus) onStatus(status);
  });

  return {
    channel,
    send(tipo, dados = {}) {
      return channel.send({
        type: "broadcast",
        event: "kouga",
        payload: { tipo, dados, ts: Date.now() }
      });
    },
    destroy() {
      sb.removeChannel(channel);
    }
  };
}

export function showToast(msg, ms = 2600) {
  let el = document.getElementById("kouga-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "kouga-toast";
    el.className = "toast";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), ms);
}
