// Motor Cloud dos Jogos de Chat da Central KouGa (Portão, Duelo, Sakura) + Selos + Simulador

export const CAPITULOS_PORTAO = [
  {
    id: 1,
    titulo: "Capítulo I · O Torii na Neblina",
    texto: "Um torii carmim surge no meio da névoa. Três caminhos se abrem diante do viajante.",
    opcoes: ["Seguir pela trilha das lanternas", "Entrar na floresta de bambu", "Atravessar a ponte de madeira"]
  },
  {
    id: 2,
    titulo: "Capítulo II · O Guardião Silencioso",
    texto: "Uma estátua de raposa segura um pergaminho selado. O vento sussurra um enigma.",
    opcoes: ["Fazer uma reverência respeitosa", "Ler o pergaminho em voz alta", "Oferecer uma pétala de sakura"]
  },
  {
    id: 3,
    titulo: "Capítulo III · A Encruzilhada do Vento",
    texto: "O som distante de um taiko ecoa pelas montanhas. A noite começa a cair.",
    opcoes: ["Seguir o som do taiko", "Acender uma lanterna de papel", "Subir as escadas de pedra"]
  },
  {
    id: 4,
    titulo: "Capítulo IV · O Lago Espelhado",
    texto: "Na água imóvel, o reflexo mostra um templo dourado que não existe no céu.",
    opcoes: ["Tocar a superfície da água", "Lançar uma moeda antiga", "Contornar a margem em silêncio"]
  },
  {
    id: 5,
    titulo: "Capítulo V · A Lâmina Adormecida",
    texto: "Uma katana cravada numa rocha brilha sob a lua cheia, cercada por pétalas.",
    opcoes: ["Empunhar a katana", "Meditar diante da rocha", "Deixar a lâmina descansar"]
  },
  {
    id: 6,
    titulo: "Capítulo VI · O Portão Interior",
    texto: "As portas do santuário se entreabrem revelando três selos luminosos.",
    opcoes: ["Tocar o Selo Sumi (Tinta)", "Tocar o Selo Torii (Carmim)", "Tocar o Selo Ouro (Sol)"]
  },
  {
    id: 7,
    titulo: "Capítulo VII · O Último Passo",
    texto: "A névoa se dissipa por completo. O destino da jornada depende da escolha final.",
    opcoes: ["Tocar o grande gongo", "Abrir o santuário para todos", "Guardar o segredo do portão"]
  }
];

export const FINAIS_PORTAO = [
  "Final do Amanhecer · O gongo ecoa pelo vale e o santuário desperta em luz dourada!",
  "Final da Florada · As cerejeiras florescem de uma só vez, cobrindo o portão de sakura!",
  "Final do Guardião · O viajante recebe o Selo Triplo e se torna lenda da KouGa!"
];

export function calcularSelo(pontos) {
  if (pontos >= 200) return { nome: "Ouro", nivel: 3, simbolo: "▲▲▲", cor: "#d4af37" };
  if (pontos >= 50)  return { nome: "Torii", nivel: 2, simbolo: "▲▲", cor: "#e03131" };
  return { nome: "Sumi", nivel: 1, simbolo: "▲", cor: "#b8b4c2" };
}

export class JogosController {
  constructor({ sb, bus, onUpdate, onToast }) {
    this.sb = sb;
    this.bus = bus;
    this.onUpdate = onUpdate;
    this.onToast = onToast;

    // Estado Portão
    this.portao = {
      ativo: false,
      fase: "parado", // 'votando' | 'resultado' | 'fim' | 'parado'
      capIdx: 0,
      votos: [0, 0, 0],
      votantes: new Set(),
      vencedorIdx: null,
      tempoRestante: 0,
      finalTexto: ""
    };
    this._portaoTimer = null;

    // Estado Duelo
    this.duelo = {
      ativo: false,
      fase: "parado", // 'espera' | 'corte' | 'resultado' | 'parado'
      rodada: 0,
      totalRodadas: 3,
      queimados: new Set(),
      vencedor: null,
      tempoMs: 0,
      sinalTs: 0,
      placar: {}
    };
    this._dueloTimer = null;

    // Estado Sakura
    this.sakura = {
      ativo: true,
      atual: 0,
      meta: 15,
      floradas: 0,
      cooldowns: new Map()
    };

    // Simulador
    this.simuladorAtivo = false;
    this._simTimer = null;
  }

  async addPontos(uid, nome, delta) {
    if (!this.sb || !uid || !delta) return;
    try {
      const { data } = await this.sb.from("selos").select("pontos").eq("uid", String(uid)).maybeSingle();
      const total = (data?.pontos || 0) + delta;
      await this.sb.from("selos").upsert({
        uid: String(uid),
        nome: nome || "Visitante",
        pontos: total,
        atualizado_em: new Date().toISOString()
      });
    } catch (err) {
      console.warn("Erro ao salvar selos:", err.message);
    }
  }

  broadcast(tipo, dados) {
    if (this.bus) this.bus.send(tipo, dados);
    this.onUpdate?.();
  }

  // ==================== ATRAVESSE O PORTÃO ====================
  iniciarPortao() {
    clearInterval(this._portaoTimer);
    this.portao = {
      ativo: true,
      fase: "votando",
      capIdx: 0,
      votos: [0, 0, 0],
      votantes: new Set(),
      vencedorIdx: null,
      tempoRestante: 20,
      finalTexto: ""
    };
    this._emitPortao();
    this._rodarTimerPortao();
  }

  pararPortao() {
    clearInterval(this._portaoTimer);
    this.portao.ativo = false;
    this.portao.fase = "parado";
    this._emitPortao();
  }

  _rodarTimerPortao() {
    clearInterval(this._portaoTimer);
    this._portaoTimer = setInterval(() => {
      this.portao.tempoRestante--;
      if (this.portao.tempoRestante <= 0) {
        if (this.portao.fase === "votando") {
          const max = Math.max(...this.portao.votos);
          const idx = max > 0 ? this.portao.votos.indexOf(max) : Math.floor(Math.random() * 3);
          this.portao.vencedorIdx = idx;
          this.portao.fase = "resultado";
          this.portao.tempoRestante = 5;
        } else if (this.portao.fase === "resultado") {
          if (this.portao.capIdx + 1 >= CAPITULOS_PORTAO.length) {
            this.portao.fase = "fim";
            this.portao.finalTexto = FINAIS_PORTAO[this.portao.vencedorIdx % FINAIS_PORTAO.length];
            this.portao.tempoRestante = 10;
          } else {
            this.portao.capIdx++;
            this.portao.fase = "votando";
            this.portao.votos = [0, 0, 0];
            this.portao.votantes = new Set();
            this.portao.vencedorIdx = null;
            this.portao.tempoRestante = 20;
          }
        } else if (this.portao.fase === "fim") {
          this.pararPortao();
          return;
        }
      }
      this._emitPortao();
    }, 1000);
  }

  _emitPortao() {
    const cap = CAPITULOS_PORTAO[this.portao.capIdx] || CAPITULOS_PORTAO[0];
    this.broadcast("jogo_portao", {
      ativo: this.portao.ativo,
      fase: this.portao.fase,
      capitulo: cap,
      votos: this.portao.votos,
      vencedorIdx: this.portao.vencedorIdx,
      tempoRestante: this.portao.tempoRestante,
      finalTexto: this.portao.finalTexto
    });
  }

  // ==================== DUELO DE KATANA ====================
  iniciarDuelo(rodadas = 3) {
    clearTimeout(this._dueloTimer);
    this.duelo = {
      ativo: true,
      fase: "espera",
      rodada: 1,
      totalRodadas: rodadas,
      queimados: new Set(),
      vencedor: null,
      tempoMs: 0,
      sinalTs: 0,
      placar: {}
    };
    this._agendarCorte();
  }

  pararDuelo() {
    clearTimeout(this._dueloTimer);
    this.duelo.ativo = false;
    this.duelo.fase = "parado";
    this._emitDuelo();
  }

  _agendarCorte() {
    this.duelo.fase = "espera";
    this.duelo.queimados = new Set();
    this.duelo.vencedor = null;
    this._emitDuelo();

    const esperaMs = 3000 + Math.floor(Math.random() * 4500);
    this._dueloTimer = setTimeout(() => {
      if (!this.duelo.ativo) return;
      this.duelo.fase = "corte";
      this.duelo.sinalTs = Date.now();
      this._emitDuelo();

      // Se ninguém cortar em 10s, encerra a rodada
      this._dueloTimer = setTimeout(() => {
        if (this.duelo.fase === "corte") this._finalizarRodadaDuelo(null, 0);
      }, 10000);
    }, esperaMs);
  }

  _finalizarRodadaDuelo(vencedor, tempoMs) {
    clearTimeout(this._dueloTimer);
    this.duelo.fase = "resultado";
    this.duelo.vencedor = vencedor;
    this.duelo.tempoMs = tempoMs;
    if (vencedor) {
      this.duelo.placar[vencedor.nome] = (this.duelo.placar[vencedor.nome] || 0) + 1;
      this.addPontos(vencedor.uid, vencedor.nome, 15);
    }
    this._emitDuelo();

    this._dueloTimer = setTimeout(() => {
      if (!this.duelo.ativo) return;
      if (this.duelo.rodada >= this.duelo.totalRodadas) {
        this.pararDuelo();
      } else {
        this.duelo.rodada++;
        this._agendarCorte();
      }
    }, 4500);
  }

  _emitDuelo(extra = {}) {
    this.broadcast("jogo_duelo", {
      ativo: this.duelo.ativo,
      fase: this.duelo.fase,
      rodada: this.duelo.rodada,
      totalRodadas: this.duelo.totalRodadas,
      vencedor: this.duelo.vencedor,
      tempoMs: this.duelo.tempoMs,
      placar: this.duelo.placar,
      ...extra
    });
  }

  // ==================== CHUVA DE SAKURA ====================
  dispararRajadaSakura(nome = "Chat", qtd = 18) {
    this.sakura.atual += 5;
    let floresceu = false;
    if (this.sakura.atual >= this.sakura.meta) {
      this.sakura.floradas++;
      this.sakura.atual = 0;
      this.sakura.meta += 5;
      floresceu = true;
    }
    this.broadcast("jogo_sakura", {
      tipo: "rajada",
      nome,
      qtd,
      atual: this.sakura.atual,
      meta: this.sakura.meta,
      floradas: this.sakura.floradas,
      floresceu
    });
  }

  // ==================== PROCESSAR MENSAGEM DO CHAT ====================
  processarMensagem(m) {
    const txt = (m.texto || "").trim().toLowerCase();
    const uid = m.uid || m.nome;
    const nome = m.nome || "Visitante";

    // 1. Portão (!1 !2 !3)
    if (this.portao.ativo && this.portao.fase === "votando") {
      const match = txt.match(/^!([123])/);
      if (match && !this.portao.votantes.has(uid)) {
        const idx = Number(match[1]) - 1;
        this.portao.votantes.add(uid);
        this.portao.votos[idx]++;
        this.addPontos(uid, nome, 5);
        this._emitPortao();
      }
    }

    // 2. Duelo (!corta)
    if (this.duelo.ativo && txt.startsWith("!corta")) {
      if (this.duelo.fase === "espera") {
        if (!this.duelo.queimados.has(uid)) {
          this.duelo.queimados.add(uid);
          this._emitDuelo({ sacouCedo: nome });
        }
      } else if (this.duelo.fase === "corte" && !this.duelo.queimados.has(uid)) {
        const ms = Date.now() - this.duelo.sinalTs;
        this._finalizarRodadaDuelo({ uid, nome }, ms);
      }
    }

    // 3. Sakura (qualquer mensagem com cooldown de 5s)
    if (this.sakura.ativo) {
      const now = Date.now();
      const last = this.sakura.cooldowns.get(uid) || 0;
      if (now - last > 5000) {
        this.sakura.cooldowns.set(uid, now);
        this.sakura.atual++;
        let floresceu = false;
        if (this.sakura.atual >= this.sakura.meta) {
          this.sakura.floradas++;
          this.sakura.atual = 0;
          this.sakura.meta += 5;
          floresceu = true;
        }
        this.addPontos(uid, nome, 2);
        this.broadcast("jogo_sakura", {
          tipo: "petala",
          nome,
          atual: this.sakura.atual,
          meta: this.sakura.meta,
          floradas: this.sakura.floradas,
          floresceu
        });
      }
    }
  }

  // ==================== SIMULADOR DE ESPECTADORES ====================
  toggleSimulador(onMsgCallback) {
    this.simuladorAtivo = !this.simuladorAtivo;
    clearInterval(this._simTimer);
    if (!this.simuladorAtivo) return false;

    const bots = ["Kenji", "Hana", "Taro", "Yuki", "Sora", "Akira"];
    const frases = ["Salve KouGa!", "Boa demais essa live!", "Olha o corte!", "Brabo!", "Que cena linda 🌸", "GG!"];

    this._simTimer = setInterval(() => {
      const nome = bots[Math.floor(Math.random() * bots.length)];
      let texto = frases[Math.floor(Math.random() * frases.length)];

      if (this.duelo.ativo && this.duelo.fase === "corte") {
        texto = "!corta";
      } else if (this.portao.ativo && this.portao.fase === "votando" && Math.random() < 0.7) {
        texto = "!" + (1 + Math.floor(Math.random() * 3));
      }

      const msg = { uid: "bot_" + nome.toLowerCase(), nome, texto, plataforma: "teste", cor: "#d4af37" };
      this.processarMensagem(msg);
      if (this.bus) this.bus.send("chat_msg", msg);
      onMsgCallback?.(msg);
    }, 2400);

    return true;
  }
}
