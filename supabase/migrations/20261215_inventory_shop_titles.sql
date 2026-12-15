-- 0.99.75: inventory / shop / title progress (additive only; maps is not touched)
alter table public.players add column if not exists profile jsonb not null default '{}'::jsonb;

alter table public.player_prefs add column if not exists sel_mvp text;
alter table public.player_prefs add column if not exists mvp_at timestamptz;
alter table public.player_prefs add column if not exists sel_human text;
alter table public.player_prefs add column if not exists sel_zombie text;
alter table public.player_prefs add column if not exists skin_at timestamptz;

-- small public key/value store (mvp catalog, skin catalog, server heartbeat)
create table if not exists public.site_kv (
  key text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.site_kv enable row level security;
drop policy if exists "site_kv is public" on public.site_kv;
create policy "site_kv is public" on public.site_kv for select using (true);

-- purchase reservations made on the site, applied by the game server
-- (no public policies: only the Edge Function with the service role reads/writes)
create table if not exists public.purchases (
  id bigint generated always as identity primary key,
  steamid text not null,
  kind text not null check (kind in ('skin', 'mvp')),
  item text not null,
  price bigint not null default 0,
  status text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  msg text,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists purchases_status_created on public.purchases (status, created_at);
create index if not exists purchases_steamid_created on public.purchases (steamid, created_at desc);
alter table public.purchases enable row level security;
