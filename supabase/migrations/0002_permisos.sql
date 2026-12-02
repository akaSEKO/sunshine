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
