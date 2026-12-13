-- ── Удаление своего аккаунта (требование Apple) ───────────────────────────
-- Вместе с аккаунтом удаляются личный репертуар и группы, которые человек создал.

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Нужно войти'; end if;
  delete from storage.objects where bucket_id = 'images'
    and (storage.foldername(name))[1] in (
      select auth.uid()::text union select id::text from spaces where owner = auth.uid());
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
