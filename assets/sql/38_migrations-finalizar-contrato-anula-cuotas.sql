-- ============================================================================
-- 38 — Finalizar contrato de alquiler = liberar secciones + anular cuotas de
--      renta futuras sin pagos.
--
-- Al pasar un contrato a 'finalizado' (insert o update de estado):
--   · libera TODAS sus secciones (como antes, si ningún otro contrato vigente
--     o por vencer las reclama);
--   · anula las cuotas de ALQUILER 'pendiente' con vencimiento posterior a la
--     fecha de corte = menor entre fecha_fin del contrato y hoy.
--   Las cuotas con pagos (parcial/pagada) y las ya vencidas NO se tocan
--   (son deuda o ingreso real). Las cuotas de servicios tampoco.
--
-- Ejecutar en Supabase → SQL Editor. Es idempotente.
-- ============================================================================
create or replace function trg_fn_contrato_alquiler_creado()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_corte date;
begin
  if new.estado in ('vigente', 'por_vencer') then
    update secciones set estado = 'alquilado' where id = new.seccion_id;
    perform generar_cuotas_alquiler(new.id);
  elsif new.estado = 'finalizado' then
    update secciones set estado = 'disponible'
    where estado = 'alquilado'
      and id in (
        select seccion_id from contratos_alquiler_secciones where contrato_alquiler_id = new.id
        union
        select new.seccion_id
      )
      and not exists (
        select 1 from contratos_alquiler_secciones cas
        join contratos_alquiler ca on ca.id = cas.contrato_alquiler_id
        where cas.seccion_id = secciones.id and ca.id <> new.id and ca.estado in ('vigente', 'por_vencer')
      );

    v_corte := least(coalesce(new.fecha_fin, current_date), current_date);
    update cuotas set estado = 'anulada'
    where origen = 'alquiler' and contrato_id = new.id
      and estado = 'pendiente' and fecha_vencimiento > v_corte
      and not exists (select 1 from pagos p where p.cuota_id = cuotas.id and p.estado <> 'anulado');
  end if;
  return new;
end;
$$;

-- Regularización única de contratos que ya estaban finalizados.
update cuotas c set estado = 'anulada'
from contratos_alquiler ca
where c.origen = 'alquiler' and c.contrato_id = ca.id and ca.estado = 'finalizado'
  and c.estado = 'pendiente'
  and c.fecha_vencimiento > least(coalesce(ca.fecha_fin, current_date), current_date)
  and not exists (select 1 from pagos p where p.cuota_id = c.id and p.estado <> 'anulado');

notify pgrst, 'reload schema';
