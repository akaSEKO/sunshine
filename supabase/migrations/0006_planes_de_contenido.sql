-- Sunshine · 0006: planes de contenido (compartidos entre los dos)
create table if not exists public.plans (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.plans enable row level security;
drop policy if exists "team" on public.plans;
create policy "team" on public.plans for all to authenticated using (public.is_member()) with check (public.is_member());

drop trigger if exists touch on public.plans;
create trigger touch before insert or update on public.plans for each row execute function public.touch();
alter table public.plans replica identity full;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'plans') then
    alter publication supabase_realtime add table public.plans;
  end if;
end
$$;
grant select, insert, update, delete on public.plans to authenticated;
revoke all on public.plans from anon;
grant select, insert, update, delete on public.plans to service_role;
