-- ============================================================================
-- 48 · Acceso de lectura a propietarios_leads mientras el login siga apagado
--
-- PROBLEMA QUE ARREGLA: el SQL 46 creó `propietarios_leads` solo con política
-- para `authenticated`, previendo el cierre de anon del SQL 47. Pero mientras
-- AUTH_ENABLED siga en false, el sistema entra como `anon`, así que los
-- registros SE GUARDAN (el RPC es SECURITY DEFINER y no pasa por RLS) pero la
-- pestaña "Propietarios" los ve vacíos. Esto lo iguala a `interesados`, que ya
-- tenía su política `dev_anon_all` desde el SQL 41.
--
-- ⚠️  Es una política de MODO DESARROLLO: deja la tabla abierta a cualquiera
-- con la clave anónima. El SQL 47 la borra junto con todas las `dev_anon_all`,
-- así que no hay que acordarse de limpiarla a mano.
-- ============================================================================

drop policy if exists dev_anon_all on propietarios_leads;
create policy dev_anon_all on propietarios_leads
  for all to anon using (true) with check (true);

-- Comprobación: después de correr esto, la pestaña Propietarios ya lista.
select id, nombre, celular, distrito, tipo_inmueble, precio_esperado, estado, created_at
  from propietarios_leads
 order by created_at desc;
