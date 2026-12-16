// Integração Twitch 100% no navegador (OAuth Implicit + EventSub WebSocket)
// Sem servidor local: roda direto no Painel ou na Doca e envia eventos via Supabase Realtime.

const LS_TWITCH = "kouga_twitch_cfg";
const SCOPES = [
  "user:read:chat",
  "channel:read:redemptions",
  "moderator:read:followers",
  "channel:read:subscriptions",
  "bits:read",
  "clips:edit"
].join(" ");

export function getTwitchCfg() {
  try {
    return JSON.parse(localStorage.getItem(LS_TWITCH) || "{}");
  } catch {
    return {};
  }
}

export function saveTwitchCfg(patch) {
  const cur = getTwitchCfg();
  const next = { ...cur, ...patch };
  localStorage.setItem(LS_TWITCH, JSON.stringify(next));
  return next;
}

export function clearTwitchToken() {
  const cur = getTwitchCfg();
  delete cur.accessToken;
  delete cur.userId;
  delete cur.login;
  localStorage.setItem(LS_TWITCH, JSON.stringify(cur));
}

// Captura #access_token=... ao voltar do login da Twitch
export function parseOAuthHash() {
  if (!location.hash || !location.hash.includes("access_token=")) return null;
  const params = new URLSearchParams(location.hash.slice(1));
  const token = params.get("access_token");
  if (token) {
    saveTwitchCfg({ accessToken: token });
    history.replaceState(null, "", location.pathname + location.search);
    return token;
  }
  return null;
}

export function startTwitchLogin(clientId) {
  const redirectUri = location.origin + location.pathname;
  const url =
    "https://id.twitch.tv/oauth2/authorize" +
    `?client_id=${encodeURIComponent(clientId)}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&response_type=token` +
    `&scope=${encodeURIComponent(SCOPES)}`;
  location.href = url;
}

async function twitchApi(path, { method = "GET", body = null } = {}) {
  const cfg = getTwitchCfg();
  if (!cfg.clientId || !cfg.accessToken) throw new Error("Twitch não autenticada");
  const res = await fetch("https://api.twitch.tv/helix" + path, {
    method,
    headers: {
      "Client-Id": cfg.clientId,
      "Authorization": "Bearer " + cfg.accessToken,
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || `Twitch HTTP ${res.status}`);
  return json;
}

export async function validateAndLoadUser() {
  const res = await twitchApi("/users");
  const user = res.data && res.data[0];
  if (!user) throw new Error("Usuário Twitch não encontrado");
  saveTwitchCfg({ userId: user.id, login: user.login, displayName: user.display_name });
  return user;
}

export async function createTwitchClip() {
  const cfg = getTwitchCfg();
  if (!cfg.userId) await validateAndLoadUser();
  const id = getTwitchCfg().userId;
  const res = await twitchApi(`/clips?broadcaster_id=${encodeURIComponent(id)}`, { method: "POST" });
  const clip = res.data && res.data[0];
  if (!clip) throw new Error("Não foi possível criar o clipe (a live está online?)");
  return {
    id: clip.id,
    editUrl: clip.edit_url,
    url: `https://clips.twitch.tv/${clip.id}`
  };
}

export class TwitchEventSubClient {
  constructor(onEvent, onStatus) {
    this.ws = null;
    this.onEvent = onEvent;
    this.onStatus = onStatus;
    this.sessionId = null;
    this.seenFollowers = new Set();
  }

  async connect() {
    this.disconnect();
    const user = await validateAndLoadUser();
    this.userId = user.id;
    this.onStatus?.("connecting", `Conectando EventSub (${user.login})...`);

    const ws = new WebSocket("wss://eventsub.wss.twitch.tv/ws");
    this.ws = ws;

    ws.onmessage = async (ev) => {
      const msg = JSON.parse(ev.data);
      const type = msg.metadata?.message_type;

      if (type === "session_welcome") {
        this.sessionId = msg.payload.session.id;
        await this.subscribeAll();
        this.onStatus?.("online", `Twitch conectada (${user.login})`);
      } else if (type === "notification") {
        this.handleNotification(msg.payload.subscription.type, msg.payload.event);
      } else if (type === "session_reconnect") {
        const nextUrl = msg.payload.session.reconnect_url;
        if (nextUrl) {
          this.ws.close();
          this.ws = new WebSocket(nextUrl);
        }
      }
    };

    ws.onclose = () => {
      this.onStatus?.("offline", "Twitch desconectada");
    };
  }

  async subscribe(type, version, condition) {
    try {
      await twitchApi("/eventsub/subscriptions", {
        method: "POST",
        body: {
          type,
          version,
          condition,
          transport: { method: "websocket", session_id: this.sessionId }
        }
      });
    } catch (err) {
      console.warn("Falha ao assinar", type, err.message);
    }
  }

  async subscribeAll() {
    const uid = this.userId;
    await Promise.all([
      this.subscribe("channel.chat.message", "1", { broadcaster_user_id: uid, user_id: uid }),
      this.subscribe("channel.follow", "2", { broadcaster_user_id: uid, moderator_user_id: uid }),
      this.subscribe("channel.subscribe", "1", { broadcaster_user_id: uid }),
      this.subscribe("channel.subscription.gift", "1", { broadcaster_user_id: uid }),
      this.subscribe("channel.subscription.message", "1", { broadcaster_user_id: uid }),
      this.subscribe("channel.cheer", "1", { broadcaster_user_id: uid }),
      this.subscribe("channel.raid", "1", { to_broadcaster_user_id: uid }),
      this.subscribe("channel.channel_points_custom_reward_redemption.add", "1", { broadcaster_user_id: uid })
    ]);
  }

  handleNotification(subType, ev) {
    if (subType === "channel.chat.message") {
      const badges = (ev.badges || []).map((b) => b.set_id);
      this.onEvent?.("chat_msg", {
        id: ev.message_id,
        uid: ev.chatter_user_id,
        nome: ev.chatter_user_name,
        cor: ev.color || "#d4af37",
        texto: ev.message?.text || "",
        fragments: ev.message?.fragments || [],
        mod: badges.includes("moderator") || badges.includes("broadcaster"),
        sub: badges.includes("subscriber") || badges.includes("founder"),
        plataforma: "twitch"
      });
    } else if (subType === "channel.follow") {
      if (this.seenFollowers.has(ev.user_id)) return;
      this.seenFollowers.add(ev.user_id);
      this.onEvent?.("alerta", { tipo: "seguidor", nome: ev.user_name, detalhe: "Novo seguidor!" });
    } else if (subType === "channel.subscribe") {
      this.onEvent?.("alerta", { tipo: "membro", nome: ev.user_name, detalhe: ev.is_gift ? "Inscrição de presente!" : "Novo membro!" });
    } else if (subType === "channel.subscription.gift") {
      this.onEvent?.("alerta", { tipo: "apoio", nome: ev.is_anonymous ? "Anônimo" : ev.user_name, detalhe: `Presenteou ${ev.total} inscrições!` });
    } else if (subType === "channel.subscription.message") {
      this.onEvent?.("alerta", { tipo: "apoio", nome: ev.user_name, detalhe: `Renovou por ${ev.cumulative_months} meses!` });
    } else if (subType === "channel.cheer") {
      this.onEvent?.("alerta", { tipo: "apoio", nome: ev.is_anonymous ? "Anônimo" : ev.user_name, detalhe: `Apoiou com ${ev.bits} bits!` });
    } else if (subType === "channel.raid") {
      this.onEvent?.("alerta", { tipo: "apoio", nome: ev.from_broadcaster_user_name, detalhe: `Raid com ${ev.viewers} pessoas!` });
    } else if (subType === "channel.channel_points_custom_reward_redemption.add") {
      this.onEvent?.("resgate", {
        titulo: ev.reward?.title || "",
        nome: ev.user_name,
        texto: ev.user_input || "",
        custo: ev.reward?.cost || 0
      });
    }
  }

  disconnect() {
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
  }
}
