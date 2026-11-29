-- DOMI · Eliminar la cuenta desde la app
-- Pega todo este archivo en Supabase → SQL Editor → New query → Run.
-- Es seguro ejecutarlo más de una vez. Requiere haber corrido schema.sql y hogar.sql.
--
-- Borra a la persona que tiene la sesión iniciada. En cascada se borran sus registros,
-- su llave, sus hogares creados (con sus registros) y sus membresías.

create or replace function public.domi_delete_account() returns void
  language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Se requiere una sesión iniciada'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.domi_delete_account() from public, anon;
grant execute on function public.domi_delete_account() to authenticated;
