-- Songbook: облако (Supabase). Запускается один раз в SQL Editor.
-- Всё хранится в «пространствах» (spaces): у каждого пользователя есть личное
-- пространство, а группа (дуэт, бэнд) — это общее пространство с участниками.

-- ── Таблицы ──────────────────────────────────────────────────────────────

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text,
  name text default '',
  prefs jsonb,                 -- личные настройки (фон, цвета, размер…)
  history jsonb default '[]',  -- история поиска
  updated_at timestamptz default now()
);

create table if not exists public.spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('personal', 'group')),
  owner uuid not null references auth.users on delete cascade,
  invite_code text unique default upper(substr(md5(random()::text), 1, 8)),
  created_at timestamptz default now()
);

create table if not exists public.space_members (
  space_id uuid references public.spaces on delete cascade,
  user_id uuid references auth.users on delete cascade,
  role text not null default 'editor' check (role in ('admin', 'editor', 'viewer')),
  joined_at timestamptz default now(),
  primary key (space_id, user_id)
);

-- Песни и плейлисты: по строке на штуку, сама запись — как в приложении (jsonb)
create table if not exists public.songs (
  space_id uuid references public.spaces on delete cascade,
  id text,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (space_id, id)
);

create table if not exists public.playlists (
  space_id uuid references public.spaces on delete cascade,
  id text,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (space_id, id)
);

-- Порядок песен/плейлистов и «Избранное» пространства
create table if not exists public.space_meta (
  space_id uuid primary key references public.spaces on delete cascade,
  song_order jsonb not null default '[]',
  playlist_order jsonb not null default '[]',
  favs jsonb not null default '[]',
  fav_colors jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create index if not exists songs_space_updated on public.songs (space_id, updated_at);
create index if not exists playlists_space_updated on public.playlists (space_id, updated_at);

-- ── Кто что может (без рекурсии в RLS) ─────────────────────────────────────

create or replace function public.my_role(s uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from space_members where space_id = s and user_id = auth.uid()
$$;
create or replace function public.can_read(s uuid) returns boolean
language sql stable as $$ select public.my_role(s) is not null $$;
create or replace function public.can_edit(s uuid) returns boolean
language sql stable as $$ select public.my_role(s) in ('admin', 'editor') $$;
create or replace function public.is_admin(s uuid) returns boolean
language sql stable as $$ select public.my_role(s) = 'admin' $$;

-- ── Защита строк (RLS) ────────────────────────────────────────────────────

alter table public.profiles enable row level security;
alter table public.spaces enable row level security;
alter table public.space_members enable row level security;
alter table public.songs enable row level security;
alter table public.playlists enable row level security;
alter table public.space_meta enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all
  using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists "co-members profiles" on public.profiles;
create policy "co-members profiles" on public.profiles for select
  using (exists (select 1 from space_members m where m.user_id = profiles.id and public.can_read(m.space_id)));

drop policy if exists "read spaces" on public.spaces;
create policy "read spaces" on public.spaces for select using (public.can_read(id));
drop policy if exists "admin updates space" on public.spaces;
create policy "admin updates space" on public.spaces for update using (public.is_admin(id));
drop policy if exists "owner deletes group" on public.spaces;
create policy "owner deletes group" on public.spaces for delete using (owner = auth.uid() and kind = 'group');

drop policy if exists "read members" on public.space_members;
create policy "read members" on public.space_members for select using (public.can_read(space_id));
drop policy if exists "admin manages members" on public.space_members;
create policy "admin manages members" on public.space_members for update using (public.is_admin(space_id));
drop policy if exists "admin removes or self leaves" on public.space_members;
create policy "admin removes or self leaves" on public.space_members for delete
  using (public.is_admin(space_id) or user_id = auth.uid());

drop policy if exists "read songs" on public.songs;
create policy "read songs" on public.songs for select using (public.can_read(space_id));
drop policy if exists "edit songs" on public.songs;
create policy "edit songs" on public.songs for insert with check (public.can_edit(space_id));
drop policy if exists "update songs" on public.songs;
create policy "update songs" on public.songs for update using (public.can_edit(space_id)) with check (public.can_edit(space_id));

drop policy if exists "read playlists" on public.playlists;
create policy "read playlists" on public.playlists for select using (public.can_read(space_id));
drop policy if exists "edit playlists" on public.playlists;
create policy "edit playlists" on public.playlists for insert with check (public.can_edit(space_id));
drop policy if exists "update playlists" on public.playlists;
create policy "update playlists" on public.playlists for update using (public.can_edit(space_id)) with check (public.can_edit(space_id));

drop policy if exists "read meta" on public.space_meta;
create policy "read meta" on public.space_meta for select using (public.can_read(space_id));
drop policy if exists "edit meta" on public.space_meta;
create policy "edit meta" on public.space_meta for insert with check (public.can_edit(space_id));
drop policy if exists "update meta" on public.space_meta;
create policy "update meta" on public.space_meta for update using (public.can_edit(space_id)) with check (public.can_edit(space_id));

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.spaces, public.space_members,
  public.songs, public.playlists, public.space_meta to authenticated;

-- ── Новый пользователь: профиль + личное пространство ─────────────────────

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare s uuid;
begin
  insert into profiles (id, email) values (new.id, new.email) on conflict do nothing;
  insert into spaces (name, kind, owner, invite_code) values ('Мой репертуар', 'personal', new.id, null)
    returning id into s;
  insert into space_members (space_id, user_id, role) values (s, new.id, 'admin');
  insert into space_meta (space_id) values (s);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Действия с группами (вызываются из приложения) ────────────────────────

-- Создать группу: я — админ
create or replace function public.create_group(group_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare s uuid;
begin
  if auth.uid() is null then raise exception 'Нужно войти'; end if;
  insert into spaces (name, kind, owner) values (group_name, 'group', auth.uid()) returning id into s;
  insert into space_members (space_id, user_id, role) values (s, auth.uid(), 'admin');
  insert into space_meta (space_id) values (s);
  return s;
end $$;

-- Вступить по коду приглашения: новичок — редактор (админ может поменять)
create or replace function public.join_group(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare s uuid;
begin
  if auth.uid() is null then raise exception 'Нужно войти'; end if;
  select id into s from spaces where kind = 'group' and invite_code = upper(trim(code));
  if s is null then raise exception 'Нет группы с таким кодом'; end if;
  insert into space_members (space_id, user_id, role) values (s, auth.uid(), 'editor')
    on conflict do nothing;
  return s;
end $$;

-- Админ добавляет человека по почте (тот должен хоть раз войти в приложение)
create or replace function public.add_member_by_email(s uuid, member_email text, member_role text default 'editor')
returns void language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if not public.is_admin(s) then raise exception 'Только админ группы'; end if;
  if member_role not in ('admin', 'editor', 'viewer') then raise exception 'Неизвестная роль'; end if;
  select id into u from auth.users where lower(email) = lower(trim(member_email));
  if u is null then raise exception 'Этот человек ещё не входил в приложение'; end if;
  insert into space_members (space_id, user_id, role) values (s, u, member_role)
    on conflict (space_id, user_id) do update set role = excluded.role;
end $$;

-- Новый код приглашения (старый перестаёт работать)
create or replace function public.new_invite_code(s uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text := upper(substr(md5(random()::text), 1, 8));
begin
  if not public.is_admin(s) then raise exception 'Только админ группы'; end if;
  update spaces set invite_code = c where id = s and kind = 'group';
  return c;
end $$;

revoke all on function public.create_group(text), public.join_group(text),
  public.add_member_by_email(uuid, text, text), public.new_invite_code(uuid) from public, anon;
grant execute on function public.create_group(text), public.join_group(text),
  public.add_member_by_email(uuid, text, text), public.new_invite_code(uuid) to authenticated;

-- ── Живые обновления (кто-то в группе поменял песню — у всех обновилось) ──

do $$ begin
  alter publication supabase_realtime add table public.songs, public.playlists, public.space_meta, public.space_members;
exception when duplicate_object then null; end $$;

-- ── Картинки (обложки, фоны): папка = id пространства или id пользователя ─

insert into storage.buckets (id, name, public) values ('images', 'images', true)
  on conflict (id) do nothing;

drop policy if exists "upload images" on storage.objects;
create policy "upload images" on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.can_edit(((storage.foldername(name))[1])::uuid)));
drop policy if exists "replace images" on storage.objects;
create policy "replace images" on storage.objects for update to authenticated
  using (bucket_id = 'images' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.can_edit(((storage.foldername(name))[1])::uuid)));

-- ── Время правки ставит сервер (часы на телефонах могут врать) ───────────

create or replace function public.touch_updated() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists songs_touch on public.songs;
create trigger songs_touch before insert or update on public.songs
  for each row execute function public.touch_updated();
drop trigger if exists playlists_touch on public.playlists;
create trigger playlists_touch before insert or update on public.playlists
  for each row execute function public.touch_updated();
drop trigger if exists meta_touch on public.space_meta;
create trigger meta_touch before insert or update on public.space_meta
  for each row execute function public.touch_updated();

-- Перезапись картинки (upsert) требует ещё и права «видеть» файл
drop policy if exists "see images" on storage.objects;
create policy "see images" on storage.objects for select to authenticated
  using (bucket_id = 'images');

-- ── Удаление своего аккаунта (требование Apple) ───────────────────────────
-- Вместе с аккаунтом удаляются личный репертуар и группы, которые человек создал.
-- Картинки удаляет само приложение перед этим (в storage напрямую через SQL удалять нельзя).

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Нужно войти'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

drop policy if exists "delete images" on storage.objects;
create policy "delete images" on storage.objects for delete to authenticated
  using (bucket_id = 'images' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.can_edit(((storage.foldername(name))[1])::uuid)));
