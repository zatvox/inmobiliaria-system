-- ============================================================================
-- 40 · Garantía del contrato de alquiler con CUOTAS propias
--
--  Modelo (ej. 2x1, renta 1,450):
--    · Garantía total = depósito de garantía del contrato (por defecto N° de garantías × renta; editable).
--    · "Al ingreso" (por defecto 1 mensualidad): se cobra junto con la 1ª renta (mismo vencimiento).
--    · El resto se parte en K cuotas iguales (por defecto 2) que vencen junto con la 2ª, 3ª… renta.
--      Ej.: ingreso 1,450 · 2ª y 3ª mensualidad 725 + 725 → desde la 4ª mensualidad solo la renta.
--  Las cuotas de garantía son cuotas con origen 'garantia': se cobran en Cobranzas como cualquier
--  cuota, pero NO cuentan como ingreso por alquiler en los reportes (es un depósito).
--
--  Solo aplica a contratos con garantia_plan = true (contratos nuevos o los que actives a mano);
--  los contratos existentes no se tocan.
--
-- Requiere SQL 01–39. Re-ejecutable.
-- ============================================================================

-- 1) Plan de garantía en el contrato ---------------------------------------------
alter table contratos_alquiler
  add column if not exists garantia_plan           boolean       not null default false,
  add column if not exists garantia_n              numeric(4,1)  not null default 1,      -- N° de garantías (1, 2, 1.5…)
  add column if not exists garantia_monto_ingreso  numeric(12,2),                          -- null = 1 mensualidad
  add column if not exists garantia_cuotas_resto   int           not null default 2;       -- cuotas del saldo (2ª, 3ª renta…)

-- 2) Nuevo origen de cuota + serie de cobro GAR ----------------------------------
alter table cuotas drop constraint if exists cuotas_origen_check;
alter table cuotas add constraint cuotas_origen_check
  check (origen in ('venta','alquiler','servicio','mantenimiento','prestamo','garantia'));

insert into cobro_tipos (tipo_clave, etiqueta, prefijo, color) values
  ('GAR', 'Garantía', 'GAR', '#7C3AED')
on conflict (tipo_clave) do nothing;

create or replace function _cobro_contexto(p_cuota_id uuid)
returns table (tipo_clave text, propietario_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_origen text; v_contrato uuid; v_detalle uuid; v_nombre text; v_prop uuid;
begin
  select origen, contrato_id, calculo_servicio_detalle_id into v_origen, v_contrato, v_detalle
  from cuotas where id = p_cuota_id;

  if v_origen in ('alquiler', 'mantenimiento', 'garantia') then
    select p.propietario_id into v_prop
    from contratos_alquiler c
    join secciones s on s.id = c.seccion_id
    join propiedades p on p.id = s.propiedad_id
    where c.id = v_contrato;
    return query select case v_origen when 'alquiler' then 'ALQ' when 'garantia' then 'GAR' else 'MANT' end::text, v_prop;
  elsif v_origen = 'prestamo' then
    select prestamista_id into v_prop from contratos_prestamo where id = v_contrato;
    return query select 'PRES'::text, v_prop;
  elsif v_origen = 'servicio' then
    select ts.nombre, p.propietario_id into v_nombre, v_prop
    from calculo_servicios_detalle d
    join calculo_servicios_periodo cp on cp.id = d.calculo_periodo_id
    join tipos_servicio ts on ts.id = cp.tipo_servicio_id
    join propiedades p on p.id = cp.propiedad_id
    where d.id = v_detalle;
    return query select 'S' || left(upper(regexp_replace(
        translate(coalesce(v_nombre, 'X'), 'ÁÉÍÓÚÜáéíóúü', 'AEIOUUaeiouu'), '[^A-Za-z]', '', 'g')), 6), v_prop;
  else
    return;
  end if;
end;
$$;

-- 3) Generador de cuotas de garantía (idempotente) -------------------------------
-- Crea/actualiza las cuotas sin pagos y no toca las que ya tienen pagos. Si el plan cambia
-- (menos cuotas, otro monto), las cuotas sobrantes sin pagos se anulan.
create or replace function generar_cuotas_garantia(p_contrato_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
  v_total numeric; v_ing numeric; v_resto numeric; v_k int;
  v_fecha date; v_n int; v_monto numeric; v_acum numeric := 0; v_concepto text;
  v_id uuid; v_estado text;
begin
  select * into c from contratos_alquiler where id = p_contrato_id;
  if not found or not coalesce(c.garantia_plan, false) then return; end if;

  v_total := round(coalesce(c.deposito_garantia, 0), 2);
  if v_total <= 0 then
    update cuotas set estado = 'anulada'
    where origen = 'garantia' and contrato_id = p_contrato_id and estado in ('pendiente', 'vencida')
      and not exists (select 1 from pagos p where p.cuota_id = cuotas.id and p.estado <> 'anulado');
    return;
  end if;

  v_ing := least(round(coalesce(c.garantia_monto_ingreso, c.monto_renta), 2), v_total);
  v_resto := round(v_total - v_ing, 2);
  v_k := greatest(coalesce(c.garantia_cuotas_resto, 0), 0);
  if v_resto <= 0.004 then v_k := 0; v_ing := v_total; v_resto := 0;
  elsif v_k = 0 then v_k := 1;
  end if;

  -- Mismo cálculo de fechas que generar_cuotas_alquiler: 1ª fecha = primer día de pago >= inicio.
  v_fecha := (date_trunc('month', c.fecha_inicio)::date + ((c.dia_vencimiento - 1) || ' days')::interval)::date;
  if v_fecha < c.fecha_inicio then v_fecha := (v_fecha + interval '1 month')::date; end if;

  for v_n in 1 .. (1 + v_k) loop
    if v_n = 1 then
      v_monto := v_ing; v_concepto := 'Garantía · al ingreso';
    else
      v_monto := case when v_n = 1 + v_k then round(v_resto - v_acum, 2) else round(v_resto / v_k, 2) end;
      v_acum := v_acum + v_monto;
      v_concepto := format('Garantía · cuota %s de %s', v_n - 1, v_k);
    end if;

    select id, estado into v_id, v_estado from cuotas
    where origen = 'garantia' and contrato_id = p_contrato_id and numero_cuota = v_n and estado <> 'anulada'
    order by created_at limit 1;
    if found then
      if v_estado in ('pendiente', 'vencida')
         and not exists (select 1 from pagos p where p.cuota_id = v_id and p.estado <> 'anulado') then
        update cuotas set monto = v_monto, fecha_vencimiento = v_fecha, concepto = v_concepto where id = v_id;
      end if;
    else
      insert into cuotas (origen, contrato_id, numero_cuota, concepto, monto, fecha_vencimiento, estado)
      values ('garantia', p_contrato_id, v_n, v_concepto, v_monto, v_fecha, 'pendiente');
    end if;
    v_fecha := (v_fecha + interval '1 month')::date;
  end loop;

  -- Cuotas de garantía que ya no corresponden al plan (y no tienen pagos).
  update cuotas set estado = 'anulada'
  where origen = 'garantia' and contrato_id = p_contrato_id and numero_cuota > 1 + v_k
    and estado in ('pendiente', 'vencida')
    and not exists (select 1 from pagos p where p.cuota_id = cuotas.id and p.estado <> 'anulado');
end;
$$;

-- 4) Trigger del contrato: al activar → renta + garantía; al finalizar → anula lo futuro --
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
    perform generar_cuotas_garantia(new.id);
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
    where origen in ('alquiler', 'garantia') and contrato_id = new.id
      and estado = 'pendiente' and fecha_vencimiento > v_corte
      and not exists (select 1 from pagos p where p.cuota_id = cuotas.id and p.estado <> 'anulado');
  end if;
  return new;
end;
$$;

notify pgrst, 'reload schema';
