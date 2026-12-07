-- ============================================================================
-- 35 · Control de recibos generales + servicios INTERNOS (wifi, telefonía…)
--  · Los recibos generales de luz/agua se comparan con lo cobrado a los inquilinos
--    (se calcula en la app a partir de calculo_servicios_detalle y los pagos).
--  · Servicios internos = tipos_servicio con prorrateable_por_consumo = false:
--    NO se cobran a inquilinos, pero llevan calendario de vencimientos y pagos.
--  · cuentas_servicio gana los datos del contrato/plan del servicio (opcionales).
--  · recibos_generales_servicio gana datos del pago (monto, medio, n° operación).
-- Requiere SQL 01–34. Re-ejecutable.
-- ============================================================================

-- 1) Contrato / plan del servicio (todo opcional) ------------------------------
alter table cuentas_servicio
  add column if not exists proveedor        text,            -- Claro, Movistar, Sedapal, Luz del Sur…
  add column if not exists plan             text,            -- "Fibra 300 Mbps"
  add column if not exists titular          text,
  add column if not exists nro_cliente      text,            -- suministro / línea / contrato
  add column if not exists monto_esperado   numeric(12,2),   -- monto habitual mensual
  add column if not exists dia_vencimiento  int check (dia_vencimiento between 1 and 31),
  add column if not exists fecha_renovacion date;

-- 2) Datos del pago del recibo --------------------------------------------------
alter table recibos_generales_servicio
  add column if not exists monto_pagado  numeric(12,2),
  add column if not exists medio_pago    text,
  add column if not exists n_operacion   text;

-- 3) Servicios internos de ejemplo (no se prorratean ni se cobran) ---------------
insert into tipos_servicio (nombre, unidad_medida, prorrateable_por_consumo, orden) values
  ('Internet / WiFi', 'N/A', false, 50),
  ('Telefonía', 'N/A', false, 51)
on conflict (nombre) do nothing;

-- 4) Acceso abierto de desarrollo para lo nuevo (las tablas ya tienen sus políticas) ---
-- (sin cambios: cuentas_servicio y recibos_generales_servicio ya están cubiertas por dev-open-access.sql)
