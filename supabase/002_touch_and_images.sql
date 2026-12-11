-- -- ── Время правки ставит сервер (часы на телефонах могут врать) ───────────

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
