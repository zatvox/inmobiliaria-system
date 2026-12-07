-- ============================================================================
-- 36 · N° de suministro en los recibos generales
--  · Cada recibo general guarda su propio n° de suministro (el que figura en el recibo).
--  · Si la cuenta de servicio tiene "nro_cliente" (SQL 35), se usa como valor sugerido.
-- Re-ejecutable.
-- ============================================================================
alter table recibos_generales_servicio
  add column if not exists nro_suministro text;
