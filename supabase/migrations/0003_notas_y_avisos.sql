-- Sunshine · notas y notificaciones push

-- Notas (temporales y permanentes): se sincronizan como el resto de datos
create table if not exists public.notes (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.notes enable row level security;
drop policy if exists "team" on public.notes;
create policy "team" on public.notes for all to authenticated using (public.is_member()) with check (public.is_member());
drop trigger if exists touch on public.notes;
create trigger touch before insert or update on public.notes for each row execute function public.touch();
alter table public.notes replica identity full;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notes') then
    alter publication supabase_realtime add table public.notes;
  end if;
end
$$;
grant select, insert, update, delete on public.notes to authenticated;
revoke all on public.notes from anon;

-- Tablas internas del servidor de avisos: solo las usa el Worker con la clave secreta.
-- RLS activado y sin reglas = nadie más puede leerlas ni escribirlas.
create table if not exists public.push_subscriptions (
  id text primary key,
  member text not null check (member in ('jenni', 'sergio')),
  subscription jsonb not null,
  device text,
  created_at timestamptz not null default now(),
  last_ok timestamptz
);
create table if not exists public.notify_prefs (
  member text primary key check (member in ('jenni', 'sergio')),
  prefs jsonb not null default '{}'::jsonb
);
create table if not exists public.notification_log (
  key text primary key,
  created_at timestamptz not null default now()
);
create table if not exists public.app_secrets (
  key text primary key,
  value jsonb not null
);
alter table public.push_subscriptions enable row level security;
alter table public.notify_prefs enable row level security;
alter table public.notification_log enable row level security;
alter table public.app_secrets enable row level security;
revoke all on public.push_subscriptions, public.notify_prefs, public.notification_log, public.app_secrets from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.notify_prefs, public.notification_log, public.app_secrets to service_role;
