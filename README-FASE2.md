# コウガ · Central KouGa Cloud (Fase 2)

## Como atualizar no GitHub Pages (sem perder sua configuração)
1. Copie o seu arquivo `config.js` preenchido da Fase 1 para dentro desta pasta `Central-KouGa-Cloud-Fase2` (substituindo o `config.js` vazio).
2. No seu repositório do GitHub, clique em **Add file → Upload files** e arraste todos os arquivos desta pasta para atualizar o site.
3. Não precisa rodar nenhum SQL novo no Supabase (o banco da Fase 1 já tem todas as tabelas prontas!).

## Configurar a Twitch (uma única vez)
1. Acesse https://dev.twitch.tv/console/apps e abra (ou crie) seu aplicativo.
2. Em **OAuth Redirect URLs**, adicione exatamente o endereço do seu painel no GitHub Pages (ex: `https://SEU-USUARIO.github.io/central-kouga/`).
3. Na aba **Twitch & Chat** da Central KouGa, cole seu **Client ID** e clique em **Conectar com a Twitch**.

## Novas Fontes para o OBS (copie da aba "Fontes do OBS")
- **Chat (`chat.html`):** 424×500 (React), 420×476 (Jogo) ou 516×857 (Conversa).
- **Alertas (`alertas.html`):** 856×336 (marque *Controlar áudio pelo OBS*).
- **Avatar PNGtuber (`avatar.html`):** 1920×1080.
- **Resgates (`resgates.html`):** 1920×1080 (marque *Controlar áudio pelo OBS*).
