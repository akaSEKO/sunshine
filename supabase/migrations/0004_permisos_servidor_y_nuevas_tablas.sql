-- Sunshine · 0004
-- 1) Arreglo de notificaciones: el servidor de avisos (clave secreta = rol service_role)
--    no tenía permiso para leer las tablas creadas en 0001/0002. Sin esto no puede
--    comprobar quién activa las notificaciones ni preparar los avisos programados.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;

-- 2) Quién es el usuario actual (jenni / sergio)
create or replace function public.current_member()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select name from public.members where user_id = auth.uid();
$$;
revoke all on function public.current_member() from public;
grant execute on function public.current_member() to authenticated;

-- 3) Journal personal (rutina y diario): cada uno solo ve lo suyo
create table if not exists public.personal (
  id text primary key,
  owner text not null check (owner in ('jenni', 'sergio')),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.personal enable row level security;
drop policy if exists "own" on public.personal;
create policy "own" on public.personal for all to authenticated
  using (owner = public.current_member()) with check (owner = public.current_member());

-- 4) Cobros y gastos (compartido entre los dos)
create table if not exists public.finance (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.finance enable row level security;
drop policy if exists "team" on public.finance;
create policy "team" on public.finance for all to authenticated using (public.is_member()) with check (public.is_member());

do $$
declare
  t text;
begin
  foreach t in array array['personal', 'finance']
  loop
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before insert or update on public.%I for each row execute function public.touch()', t);
    execute format('alter table public.%I replica identity full', t);
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;
grant select, insert, update, delete on public.personal, public.finance to authenticated;
revoke all on public.personal, public.finance from anon;
grant select, insert, update, delete on public.personal, public.finance to service_role;
