-- ============================================================================
-- 39 · Recibos generales: N° de recibo (único) + N° de suministro fijo por cuenta
--  · recibos_generales_servicio.nro_recibo  → como el n° de factura de compra:
--    no se puede repetir para la misma propiedad + servicio + cuenta.
--    (Obligatorio al registrar desde la web/app; los recibos antiguos quedan sin n°.)
--  · cuentas_servicio.nro_suministro        → el suministro de cada medidor general
--    no cambia; se rellena solo en cada recibo nuevo.
-- Requiere SQL 35–37. Re-ejecutable.
-- ============================================================================

alter table recibos_generales_servicio add column if not exists nro_recibo text;
alter table cuentas_servicio           add column if not exists nro_suministro text;

-- Único por propiedad + servicio + cuenta (la cuenta nula cuenta como "cuenta única").
create unique index if not exists uq_recibos_generales_nro_recibo
  on recibos_generales_servicio (propiedad_id, tipo_servicio_id, coalesce(cuenta_servicio_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(nro_recibo)))
  where nro_recibo is not null and btrim(nro_recibo) <> '';

-- Relleno inicial del suministro de cada cuenta: el del recibo más reciente que lo tenga,
-- o, si no hay, el "nro_cliente" que ya tenía la cuenta.
update cuentas_servicio c
set nro_suministro = coalesce(
  (select r.nro_suministro from recibos_generales_servicio r
    where r.cuenta_servicio_id = c.id and r.nro_suministro is not null and btrim(r.nro_suministro) <> ''
    order by r.periodo desc limit 1),
  nullif(btrim(c.nro_cliente), ''))
where c.nro_suministro is null;

notify pgrst, 'reload schema';
