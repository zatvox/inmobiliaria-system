-- ============================================================================
-- 47 · CERRAR EL ACCESO ANÓNIMO (activación del login)
-- Proyecto Supabase: lepzvqrtkoichsxyjtse
--
-- Hasta ahora las políticas `dev_anon_all` dejaban que CUALQUIERA con la clave
-- anónima (que viaja en el JavaScript, o sea, es pública) leyera y escribiera
-- todas las tablas. El login de la pantalla no protegía nada: bastaba con
-- saltárselo y hablar directo con la API.
--
-- Este script:
--   1. Borra toda política `dev_anon_all` y deja a `anon` sin acceso a tablas.
--   2. Da acceso total a `authenticated` (solo Luis entra al sistema; no hay
--      roles que separar por ahora).
--   3. Conserva los RPC public_* (SECURITY DEFINER), que son la única puerta
--      de los formularios públicos de interesados y propietarios.
--   4. Conserva la lectura anónima de las fotos de secciones publicadas, que
--      es lo que muestran esos formularios.
--
-- ⚠️  CORRER SOLO CUANDO:
--      · exista el usuario en Supabase Auth (Authentication → Users → Add user)
--        con su fila en `usuarios_roles` (rol 'administrador'), y
--      · la app móvil ya tenga pantalla de login (si no, deja de funcionar).
--     Para revertir: volver a correr assets/sql/dev-open-access.sql.
-- ============================================================================

-- 1 + 2) Barrido por todas las tablas del esquema public -----------------------
-- Se hace en bucle y no con una lista escrita a mano: una tabla olvidada en la
-- lista sería una tabla que queda abierta a internet.
do $$
declare
  r record;
begin
  for r in
    select c.relname as tabla
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute format('alter table public.%I enable row level security', r.tabla);

    -- Fuera las políticas de desarrollo (nombres usados en dev-open-access.sql).
    execute format('drop policy if exists dev_anon_all on public.%I', r.tabla);
    execute format('drop policy if exists dev_anon_select on public.%I', r.tabla);
    execute format('drop policy if exists dev_anon_write on public.%I', r.tabla);

    -- Acceso para la sesión iniciada.
    execute format('drop policy if exists auth_all on public.%I', r.tabla);
    execute format('create policy auth_all on public.%I for all to authenticated using (true) with check (true)', r.tabla);
  end loop;
end $$;

-- `anon` no debe poder ni intentarlo: sin GRANT, ni siquiera llega a evaluar RLS.
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
grant usage on schema public to anon;   -- necesario para poder ejecutar los RPC

-- 3) Los formularios públicos siguen entrando por sus funciones ---------------
-- SECURITY DEFINER: corren con los permisos del dueño de la función, así que
-- escriben en las tablas aunque `anon` no tenga acceso directo a ellas.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as firma
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'public\_%'
  loop
    execute format('grant execute on function %s to anon, authenticated', f.firma);
  end loop;
end $$;

-- 4) Fotos de las secciones publicadas --------------------------------------
-- NO se toca: la política `public_interesados_fotos` del SQL 41 ya acota la
-- lectura anónima del bucket a las fotos de secciones en estado disponible /
-- en_alquiler / alquilado, que es justo lo que muestran los formularios.
-- Este script solo borra políticas de TABLAS, así que esa sigue viva.
-- Para comprobarlo:
--   select policyname from pg_policies
--    where schemaname = 'storage' and policyname = 'public_interesados_fotos';

-- ---------------------------------------------------------------------------
-- Verificación: después de correr esto, ninguna fila debería aparecer aquí.
-- ---------------------------------------------------------------------------
select schemaname, tablename, policyname, roles
  from pg_policies
 where schemaname = 'public'
   and 'anon' = any (roles);
