-- Permisos de las tablas para usuarios con sesión iniciada.
-- (Los proyectos nuevos de Supabase no los conceden por defecto.)
-- La seguridad real la siguen poniendo las reglas RLS: solo Jenni y Sergio (public.members).
grant usage on schema public to authenticated;
grant select on public.members to authenticated;
grant select, insert, update, delete on
  public.clients, public.rules, public.tasks, public.posts, public.ideas, public.flash,
  public.shoots, public.meetings, public.projects, public.holidays, public.deleted
to authenticated;
revoke all on
  public.members, public.clients, public.rules, public.tasks, public.posts, public.ideas, public.flash,
  public.shoots, public.meetings, public.projects, public.holidays, public.deleted
from anon;


insert into public.members (user_id, name, email)
select id, 'jenni', email from auth.users where lower(email) = lower('jloppalacios@gmail.com')
on conflict (user_id) do update set name = excluded.name, email = excluded.email;

insert into public.members (user_id, name, email)
select id, 'sergio', email from auth.users where lower(email) = lower('serlordyt@gmail.com')
on conflict (user_id) do update set name = excluded.name, email = excluded.email;

select name, email from public.members;
