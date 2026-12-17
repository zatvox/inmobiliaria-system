-- 45 — Comprobante del pago de un recibo general.
--
-- Al marcar un recibo como pagado se puede adjuntar el voucher, la captura de
-- la transferencia o el PDF del recibo sellado. Se guarda la RUTA dentro del
-- bucket privado `inmuebles` (no una URL): para mostrarla se pide una URL
-- firmada, igual que con las fotos de los inmuebles.
alter table recibos_generales_servicio
  add column if not exists comprobante_url text;

comment on column recibos_generales_servicio.comprobante_url is
  'Ruta en el bucket privado del voucher/comprobante del pago. Null = sin adjunto.';
