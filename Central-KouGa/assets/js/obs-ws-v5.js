// Cliente nativo para OBS WebSocket v5 (OBS Studio 28+) usando WebCrypto SHA-256.
// Roda direto na Doca Personalizada do OBS sem precisar de servidor Node.js.

async function sha256Base64(text) {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(hash);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export class ObsWsClient {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.pending = new Map();
    this.listeners = new Map();
    this.reqId = 1;
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
  }

  emit(event, data) {
    const set = this.listeners.get(event);
    if (set) set.forEach((fn) => fn(data));
  }

  async connect(url = "ws://127.0.0.1:4455", password = "", eventSubscriptions = 0xFFFFFFFF) {
    this.disconnect();
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error("Não foi possível conectar ao OBS WebSocket em " + url));
        }
      };

      ws.onclose = (ev) => {
        this.connected = false;
        this.pending.forEach(({ reject: rej }) => rej(new Error("Conexão OBS encerrada")));
        this.pending.clear();
        this.emit("close", ev);
        if (!settled) {
          settled = true;
          reject(new Error(ev.reason || `Conexão encerrada (código ${ev.code})`));
        }
      };

      ws.onmessage = async (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }

        // OpCode 0: Hello
        if (msg.op === 0) {
          const identify = {
            op: 1,
            d: {
              rpcVersion: 1,
              eventSubscriptions
            }
          };
          if (msg.d.authentication) {
            if (!password) {
              ws.close(4009, "Senha do OBS obrigatória");
              return;
            }
            const secret = await sha256Base64(password + msg.d.authentication.salt);
            identify.d.authentication = await sha256Base64(secret + msg.d.authentication.challenge);
          }
          ws.send(JSON.stringify(identify));
        }
        // OpCode 2: Identified
        else if (msg.op === 2) {
          this.connected = true;
          if (!settled) {
            settled = true;
            resolve();
          }
          this.emit("identified", msg.d);
        }
        // OpCode 5: Event
        else if (msg.op === 5) {
          this.emit(msg.d.eventType, msg.d.eventData || {});
          this.emit("*", msg.d);
        }
        // OpCode 7: RequestResponse
        else if (msg.op === 7) {
          const id = msg.d.requestId;
          const item = this.pending.get(id);
          if (item) {
            this.pending.delete(id);
            if (msg.d.requestStatus.result) {
              item.resolve(msg.d.responseData || {});
            } else {
              item.reject(new Error(msg.d.requestStatus.comment || `Erro OBS ${msg.d.requestStatus.code}`));
            }
          }
        }
      };
    });
  }

  call(requestType, requestData = {}) {
    if (!this.ws || !this.connected) {
      return Promise.reject(new Error("OBS desconectado"));
    }
    const requestId = String(this.reqId++);
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      this.ws.send(JSON.stringify({
        op: 6,
        d: { requestType, requestId, requestData }
      }));
      setTimeout(() => {
        if (this.pending.has(requestId)) {
          this.pending.delete(requestId);
          reject(new Error("Tempo esgotado na requisição OBS: " + requestType));
        }
      }, 8000);
    });
  }

  disconnect() {
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
    this.connected = false;
  }
}
