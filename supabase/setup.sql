-- ZE GUIDE: Steam ログイン / 戦績 / 称号 用の表。
-- maps 表の列 (id / data / updated_at) はそのまま。maps は「読むのは誰でも、書くのは Edge Function (zeguide) だけ」にする。

create table if not exists public.players (
  steamid      text primary key,
  name         text        not null default '',
  avatar       text        not null default '',
  rounds       integer     not null default 0,
  wins         integer     not null default 0,
  playtime_min integer     not null default 0,
  credits      bigint      not null default 0,
  titles       jsonb       not null default '[]'::jsonb,
  sel_title    text        not null default '',
  stats        jsonb       not null default '{}'::jsonb,   -- {"diff":{"hard":{"r":10,"w":4}}, "cat":{"FF":{"r":3,"w":1}}}
  updated_at   timestamptz not null default now()
);

create table if not exists public.player_prefs (
  steamid    text primary key,
  sel_title  text        not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.sessions (
  token      text primary key,
  steamid    text        not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists sessions_steamid_idx on public.sessions (steamid);
create index if not exists player_prefs_updated_idx on public.player_prefs (updated_at);

alter table public.players      enable row level security;
alter table public.player_prefs enable row level security;
alter table public.sessions     enable row level security;

drop policy if exists "players are public" on public.players;
create policy "players are public" on public.players for select using (true);
drop policy if exists "prefs are public" on public.player_prefs;
create policy "prefs are public" on public.player_prefs for select using (true);
-- sessions: ポリシーなし = サイトからは読めない (Edge Function だけが使う)

-- maps: 今あるポリシーを外して「読むだけ」にする (書き込みは Edge Function が service role で行う)
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'maps' loop
    execute format('drop policy %I on public.maps', p.policyname);
  end loop;
end $$;
alter table public.maps enable row level security;
create policy "maps are public" on public.maps for select using (true);

create table if not exists public.site_admins (
  steamid text primary key,
  note    text not null default '',
  created_at timestamptz not null default now()
);
alter table public.site_admins enable row level security;

-- サーバー (ZeHud) が自動で記録したマップの情報
create table if not exists public.map_auto (
  name       text primary key,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.map_auto enable row level security;
create policy "map_auto is public" on public.map_auto for select using (true);
-- 一覧用の軽いビュー maps_list はダッシュボードで作成済み (README 参照)
