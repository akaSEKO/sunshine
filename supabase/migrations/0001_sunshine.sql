-- Sunshine · esquema inicial
-- Cada entidad se guarda como un documento JSON (columna data) con un id estable.
-- Las tareas generadas por reglas tienen id determinista (regla:fecha): nunca se duplican.
-- Solo los usuarios dados de alta en public.members (Jenni y Sergio) pueden leer o escribir.

-- ---------- Miembros ----------
create table if not exists public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null unique check (name in ('jenni', 'sergio')),
  email text not null,
  created_at timestamptz not null default now()
);

create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.members where user_id = auth.uid());
$$;

revoke all on function public.is_member() from public;
grant execute on function public.is_member() to authenticated;

alter table public.members enable row level security;
drop policy if exists "members read" on public.members;
create policy "members read" on public.members for select to authenticated using (public.is_member());

-- ---------- Marca de actualización ----------
create or replace function public.touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

-- ---------- Tablas de documentos ----------
do $$
declare
  t text;
begin
  foreach t in array array['clients', 'rules', 'posts', 'ideas', 'flash', 'shoots', 'meetings', 'projects', 'holidays', 'deleted']
  loop
    execute format($f$
      create table if not exists public.%1$I (
        id text primary key,
        data jsonb not null default '{}'::jsonb,
        updated_at timestamptz not null default now(),
        updated_by uuid
      )$f$, t);
  end loop;
end
$$;

create table if not exists public.tasks (
  id text primary key,
  date date not null,
  client_id text,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index if not exists tasks_date_idx on public.tasks (date);
create index if not exists tasks_client_idx on public.tasks (client_id, date);

-- ---------- Seguridad, marcas y tiempo real ----------
do $$
declare
  t text;
begin
  foreach t in array array['clients', 'rules', 'tasks', 'posts', 'ideas', 'flash', 'shoots', 'meetings', 'projects', 'holidays', 'deleted']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "team" on public.%I', t);
    execute format('create policy "team" on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before insert or update on public.%I for each row execute function public.touch()', t);
    execute format('alter table public.%I replica identity full', t);
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (
         select 1 from pg_publication_tables
         where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
       ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;

-- ---------- Archivos (imágenes, PDFs, logotipos) ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', false, 10485760)
on conflict (id) do nothing;

drop policy if exists "team media read" on storage.objects;
drop policy if exists "team media write" on storage.objects;
drop policy if exists "team media update" on storage.objects;
drop policy if exists "team media delete" on storage.objects;
create policy "team media read" on storage.objects for select to authenticated using (bucket_id = 'media' and public.is_member());
create policy "team media write" on storage.objects for insert to authenticated with check (bucket_id = 'media' and public.is_member());
create policy "team media update" on storage.objects for update to authenticated using (bucket_id = 'media' and public.is_member());
create policy "team media delete" on storage.objects for delete to authenticated using (bucket_id = 'media' and public.is_member());
