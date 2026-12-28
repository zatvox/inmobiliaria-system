-- ============================================================================
-- 50 · Estado "en mantenimiento" para secciones
--
-- Falta un estado para el inmueble que está desocupado pero todavía no se puede
-- ofrecer: pintura, gasfitería, limpieza. Hoy hay que dejarlo en 'disponible'
-- (y se ofrece sin estar listo) o en 'inactivo' (y desaparece de los tableros).
-- ============================================================================

alter table secciones drop constraint if exists secciones_estado_check;
alter table secciones add constraint secciones_estado_check
  check (estado in ('disponible','en_venta','en_alquiler','vendido','alquilado','reservado','en_mantenimiento','inactivo'));

comment on column secciones.estado is
  'disponible · en_venta · en_alquiler · vendido · alquilado · reservado · en_mantenimiento (desocupado pero no ofrecible aún) · inactivo';

-- Verificación: debe listar el estado nuevo dentro del check.
select conname, pg_get_constraintdef(oid)
  from pg_constraint
 where conrelid = 'secciones'::regclass and conname = 'secciones_estado_check';
