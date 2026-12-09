-- Sunshine · 0007: biblioteca de poesía (los poemas que se leen de vuestro PDF en Ajustes → Poesía)
create table if not exists public.library (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.library enable row level security;
drop policy if exists "team" on public.library;
create policy "team" on public.library for all to authenticated using (public.is_member()) with check (public.is_member());

drop trigger if exists touch on public.library;
create trigger touch before insert or update on public.library for each row execute function public.touch();
alter table public.library replica identity full;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'library') then
    alter publication supabase_realtime add table public.library;
  end if;
end
$$;
grant select, insert, update, delete on public.library to authenticated;
revoke all on public.library from anon;
grant select, insert, update, delete on public.library to service_role;
