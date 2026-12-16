-- ============================================================================
-- CENTRAL KOUGA CLOUD — SCHEMA DO BANCO DE DADOS (SUPABASE)
-- Execute este script no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- 1. Armazenamento chave-valor (configurações gerais, resgates, alertas, estado)
create table if not exists public.kv_store (
  chave text primary key,
  valor jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

-- 2. Ranking de Selos (Sumi, Torii, Ouro)
create table if not exists public.selos (
  uid text primary key,
  nome text not null,
  pontos integer not null default 0,
  atualizado_em timestamptz not null default now()
);

-- 3. Avatares PNGtuber
create table if not exists public.avatares (
  id text primary key,
  nome text not null,
  boca_fechada_url text not null,
  boca_aberta_url text not null,
  poses jsonb not null default '{}'::jsonb,
  ativo boolean not null default false,
  criado_em timestamptz not null default now()
);

-- 4. Botões do Deck (sincronizados na nuvem entre PC e celular)
create table if not exists public.deck_botoes (
  id text primary key,
  ordem integer not null default 0,
  tipo text not null, -- 'som', 'cena', 'mudo', 'avatar', 'clipe', 'espaco'
  nome text default '',
  icone text default '🔊',
  cor text default '#c92a2a',
  config jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);

-- 5. Eventos Especiais (WWE e TGA)
create table if not exists public.eventos (
  id text primary key, -- 'wwe' ou 'tga'
  dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

-- 6. Participantes do Bolão (TGA / WWE)
create table if not exists public.bolao_participantes (
  id uuid primary key default gen_random_uuid(),
  evento_id text not null,
  nome text not null,
  palpites jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);

-- ============================================================================
-- SEGURANÇA (ROW LEVEL SECURITY)
-- Apenas usuários autenticados (você) podem alterar configurações, deck e dados.
-- Overlays públicos podem ler apenas o necessário (ou usar sua sessão).
-- ============================================================================

alter table public.kv_store enable row level security;
alter table public.selos enable row level security;
alter table public.avatares enable row level security;
alter table public.deck_botoes enable row level security;
alter table public.eventos enable row level security;
alter table public.bolao_participantes enable row level security;

-- Políticas para dono autenticado (acesso total)
create policy "Auth full kv_store" on public.kv_store
  for all to authenticated using (true) with check (true);

create policy "Auth full selos" on public.selos
  for all to authenticated using (true) with check (true);

create policy "Auth full avatares" on public.avatares
  for all to authenticated using (true) with check (true);

create policy "Auth full deck_botoes" on public.deck_botoes
  for all to authenticated using (true) with check (true);

create policy "Auth full eventos" on public.eventos
  for all to authenticated using (true) with check (true);

create policy "Auth full bolao" on public.bolao_participantes
  for all to authenticated using (true) with check (true);

-- Leitura pública controlada para overlays e bolão (apenas SELECT)
create policy "Public read selos" on public.selos
  for select to anon using (true);

create policy "Public read avatares" on public.avatares
  for select to anon using (true);

create policy "Public read eventos" on public.eventos
  for select to anon using (true);

-- Permitir que o público envie palpites no bolão
create policy "Public insert bolao" on public.bolao_participantes
  for insert to anon with check (true);

create policy "Public read bolao" on public.bolao_participantes
  for select to anon using (true);

-- ============================================================================
-- STORAGE (BUCKET DE MÍDIAS)
-- Crie um bucket público chamado 'midias' no painel Storage do Supabase
-- ou execute os comandos abaixo se tiver permissão no schema storage:
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('midias', 'midias', true)
on conflict (id) do nothing;

create policy "Public read midias" on storage.objects
  for select to public using (bucket_id = 'midias');

create policy "Auth upload midias" on storage.objects
  for insert to authenticated with check (bucket_id = 'midias');

create policy "Auth update midias" on storage.objects
  for update to authenticated using (bucket_id = 'midias');

create policy "Auth delete midias" on storage.objects
  for delete to authenticated using (bucket_id = 'midias');
