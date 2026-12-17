-- ============================================================================
-- 49 · Cerrar las políticas de anon que el SQL 47 no alcanzó
--
-- El 47 borraba por NOMBRE (dev_anon_all, dev_anon_select, dev_anon_write), así
-- que una política con nombre propio sobrevivió:
--   cobro_tipos.cobro_tipos_write → roles {anon, authenticated}  ← anon podía ESCRIBIR
--
-- Este barre por ROL en vez de por nombre: cae cualquier política que incluya
-- anon, se llame como se llame. `authenticated` ya tiene su `auth_all` del 47,
-- así que no se pierde acceso propio.
-- ============================================================================

do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
      from pg_policies
     where schemaname = 'public'
       and 'anon' = any (roles)
  loop
    raise notice 'Quitando %.% → %', r.schemaname, r.tablename, r.policyname;
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- Reasegurar que anon no tenga GRANT directo.
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
grant usage on schema public to anon;   -- solo para poder ejecutar los RPC public_*

-- ---------------------------------------------------------------------------
-- Verificación 1: no debe devolver ninguna fila.
-- ---------------------------------------------------------------------------
select schemaname, tablename, policyname, roles
  from pg_policies
 where schemaname = 'public' and 'anon' = any (roles);

-- ---------------------------------------------------------------------------
-- Verificación 2: los RPC públicos siguen ejecutables (los formularios dependen
-- de esto). Debe listar public_registrar_interesado, public_registrar_propietario,
-- public_inmuebles_alquiler, public_distritos y public_contacto.
-- ---------------------------------------------------------------------------
select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon_puede
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname like 'public\_%'
 order by 1;
