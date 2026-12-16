# コウガ · Central KouGa Cloud (Versão Completa — Fases 1 a 4)

Parabéns! Esta pasta contém a **Central KouGa 100% na nuvem**, sem necessidade de servidor local Node.js, sem liberar firewall e sem Tailscale.

## O que está incluso
- **Fase 1:** Base Supabase (Auth + Realtime + Storage), Ponte OBS via Doca Personalizada (`ponte.html`), Mixer de Áudio, Cenas, Clipe 15s (Replay Buffer) e Deck PWA (`deck.html` + `deck-som.html`).
- **Fase 2:** Twitch OAuth + EventSub no navegador, Chat com Ventania de Sakura (`chat.html`), Alertas (`alertas.html`), Avatar PNGtuber (`avatar.html`) e Resgates de Pontos (`resgates.html`).
- **Fase 3:** Jogos de Chat (`portao.html`, `duelo.html`, `sakura.html`), Simulador de Espectadores e Ranking de Selos na nuvem.
- **Fase 4:** Palpites WWE (`wwe.html` + `wwe.html?obs=1` para React 1376×774) e Bolão TGA (`tga.html`, `tga-obs.html` e `tga-participar.html` integrado direto ao Supabase).

## Como atualizar no GitHub Pages
1. Copie o seu arquivo `config.js` preenchido para dentro desta pasta `Central-KouGa-Cloud-Fase4`.
2. Suba os arquivos no repositório do GitHub via **Add file → Upload files** e clique em **Commit changes**.
