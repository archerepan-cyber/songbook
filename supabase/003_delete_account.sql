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
