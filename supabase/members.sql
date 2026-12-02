-- Dar de alta a Jenni y Sergio después de crear sus usuarios en
-- Supabase → Authentication → Users → Add user (con "Auto Confirm User").
-- Sustituid los correos por los reales antes de ejecutarlo.

insert into public.members (user_id, name, email)
select id, 'jenni', email from auth.users where lower(email) = lower('CORREO_DE_JENNI')
on conflict (user_id) do update set name = excluded.name, email = excluded.email;

insert into public.members (user_id, name, email)
select id, 'sergio', email from auth.users where lower(email) = lower('CORREO_DE_SERGIO')
on conflict (user_id) do update set name = excluded.name, email = excluded.email;

select name, email from public.members;
