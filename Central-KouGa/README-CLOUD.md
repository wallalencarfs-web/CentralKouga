# コウガ · Central KouGa Cloud (Fase 1)

Versão 100% na nuvem da Central KouGa — sem precisar rodar Node.js, sem terminal aberto, sem mexer em firewall e sem Tailscale.

## 1. Configurar o Supabase (Grátis)
1. Crie uma conta em https://supabase.com e clique em **New Project**.
2. Vá em **SQL Editor → New Query**, cole o conteúdo do arquivo `supabase-schema.sql` e clique em **Run**.
3. Vá em **Authentication → Users → Add user** e crie seu e-mail e senha de acesso à Central.
4. Vá em **Project Settings → API** e copie:
   - **Project URL**
   - **anon public key**
5. Abra o arquivo `config.js` e cole esses dois valores lá.

## 2. Subir o Site de Graça (HTTPS automático)
Escolha qualquer uma das opções abaixo:
- **Cloudflare Pages:** Acesse https://pages.cloudflare.com → *Create a project* → *Direct Upload* → arraste a pasta `Central-KouGa-Cloud-Fase1`.
- **GitHub Pages:** Suba esta pasta em um repositório no GitHub e ative *Settings → Pages → Branch: main*.

Em poucos segundos você terá um endereço `https://...` pronto para usar no PC, no OBS e no celular.

## 3. Ligar ao OBS Studio (uma única vez)
1. No OBS: **Ferramentas → Configurações do servidor WebSocket** → marque **Ativar servidor WebSocket** (porta `4455`) e copie a senha.
2. No OBS: **Docas → Docas de navegador personalizadas** → adicione:
   - Nome: `Ponte KouGa`
   - URL: `https://SEU-SITE/ponte.html`
3. Cole a senha do WebSocket na Doca e clique em **Salvar e Conectar**.
4. Para o Deck de Sons: crie uma **Fonte de Navegador** chamada `Deck de sons` com `https://SEU-SITE/deck-som.html` (300x100) e marque **Controlar áudio pelo OBS**.

## 4. Instalar o Deck no Celular (Wi-Fi ou 4G/5G)
1. Abra `https://SEU-SITE/deck.html` no celular e entre com seu e-mail e senha do Supabase.
2. Toque em **Editar → Instalar como app** (Android/Chrome) ou **Compartilhar → Adicionar à Tela de Início** (iPhone).
