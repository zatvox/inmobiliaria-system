-- ============================================================================
-- 51 · Las cuentas sin medidores no frenan la cobranza del periodo
--
-- PROBLEMA: `generar_cobranzas_servicio` exigía un cálculo guardado por CADA
-- recibo del periodo. Luis creó la cuenta LT07 (Santa Rosa - SJL2) solo para
-- controlar el pago del recibo general: no tiene medidores, no hay a quién
-- repartirle, y aun así frenaba la cobranza de Lt14 y Lt15, que sí estaban
-- listas. El aviso era "Faltan 1 cuenta(s) por calcular…", tanto en la web
-- como en la app móvil (las dos llaman esta misma función).
--
-- SOLUCIÓN: se cuentan aparte los recibos QUE HAY QUE CALCULAR — los de cuenta
-- única, o los de una cuenta con al menos un medidor activo. La validación usa
-- ese número. Se detecta solo: no hay un campo nuevo que acordarse de marcar.
--
-- También cambia el caso límite en que NINGUNA cuenta tiene medidores: antes
-- el mensaje habría sido "faltan N cuentas por calcular", que mandaba a
-- calcular algo imposible; ahora dice que hay que asignar medidores.
--
-- Reemplaza la versión del SQL 21. El resto del cuerpo va idéntico.
-- ============================================================================

create or replace function generar_cobranzas_servicio(
  p_propiedad_id uuid,
  p_tipo_servicio_id uuid,
  p_periodo text
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tipo record;
  v_periodo_date date;
  v_dias_en_mes int;
  v_dia int;
  v_fecha_venc date;
  v_total_recibos int;
  v_total_calculados int;
  v_recibos_a_calcular int;
  v_grupo record;
  v_cuota_id uuid;
  v_generadas int := 0;
begin
  if auth_rol() not in ('administrador', 'operador') then
    raise exception 'No autorizado para generar cobranzas';
  end if;

  -- Recibos del periodo, en total y separando los que de verdad hay que calcular.
  -- Una cuenta a la que ningún medidor apunta no tiene a quién repartirle: se
  -- registra solo para controlar el pago del recibo general. Antes esas cuentas
  -- contaban como "pendientes" y frenaban la cobranza de las demás.
  select count(*) into v_total_recibos
  from recibos_generales_servicio
  where propiedad_id = p_propiedad_id and tipo_servicio_id = p_tipo_servicio_id and periodo = p_periodo;

  if v_total_recibos = 0 then
    raise exception 'No hay ningún recibo general registrado para esta propiedad, servicio y periodo.';
  end if;

  select count(*) into v_recibos_a_calcular
  from recibos_generales_servicio r
  where r.propiedad_id = p_propiedad_id
    and r.tipo_servicio_id = p_tipo_servicio_id
    and r.periodo = p_periodo
    and (
      r.cuenta_servicio_id is null                     -- cuenta única de la propiedad: siempre reparte
      or exists (                                      -- o tiene al menos un medidor activo apuntándole
        select 1 from medidores m
        where m.cuenta_servicio_id = r.cuenta_servicio_id
          and m.activo
      )
    );

  if v_recibos_a_calcular = 0 then
    raise exception 'Ninguna cuenta de este periodo tiene medidores asignados, así que no hay consumo que repartir. Asigna medidores en la pestaña "Medidores".';
  end if;

  select count(*) into v_total_calculados
  from calculo_servicios_periodo
  where propiedad_id = p_propiedad_id and tipo_servicio_id = p_tipo_servicio_id and periodo = p_periodo;

  if v_total_calculados < v_recibos_a_calcular then
    raise exception 'Faltan % cuenta(s) por calcular antes de generar la cobranza de este periodo.', (v_recibos_a_calcular - v_total_calculados);
  end if;

  select * into v_tipo from tipos_servicio where id = p_tipo_servicio_id;
  v_periodo_date := to_date(p_periodo || '-01', 'YYYY-MM-DD');
  v_dias_en_mes := extract(day from (date_trunc('month', v_periodo_date) + interval '1 month - 1 day'))::int;
  v_dia := least(coalesce(v_tipo.dia_corte_mensual, 15), v_dias_en_mes);
  v_fecha_venc := date_trunc('month', v_periodo_date)::date + (v_dia - 1);

  for v_grupo in
    -- Se agrupa por contrato_alquiler_id cuando existe (mismo inquilino,
    -- aunque tenga varias secciones bajo el mismo contrato) y por
    -- seccion_id cuando no (sección sin contrato de alquiler asociado).
    -- (array_agg(d.id))[1] queda como "detalle de referencia": cuotas solo
    -- puede apuntar a UN calculo_servicios_detalle (columna legada de cuando
    -- cada cuota venía de una sola cuenta), pero cualquiera de los detalles
    -- del grupo resuelve correctamente el inquilino al mostrarlo en
    -- Cobranzas — el monto de la cuota sale de la suma, no de ese detalle.
    select
      d.contrato_alquiler_id,
      coalesce(d.contrato_alquiler_id::text, d.seccion_id::text) as clave_grupo,
      sum(d.monto_calculado) as monto_total,
      (array_agg(d.id))[1] as detalle_ref_id
    from calculo_servicios_detalle d
    join calculo_servicios_periodo p on p.id = d.calculo_periodo_id
    where p.propiedad_id = p_propiedad_id and p.tipo_servicio_id = p_tipo_servicio_id and p.periodo = p_periodo
      and d.cuota_id is null
    group by coalesce(d.contrato_alquiler_id::text, d.seccion_id::text), d.contrato_alquiler_id
  loop
    insert into cuotas (origen, contrato_id, calculo_servicio_detalle_id, concepto, monto, fecha_vencimiento, estado)
    values ('servicio', null, v_grupo.detalle_ref_id, coalesce(v_tipo.nombre, 'Servicio') || ' ' || p_periodo, v_grupo.monto_total, v_fecha_venc, 'pendiente')
    returning id into v_cuota_id;

    update calculo_servicios_detalle d
    set cuota_id = v_cuota_id
    from calculo_servicios_periodo p
    where d.calculo_periodo_id = p.id
      and p.propiedad_id = p_propiedad_id and p.tipo_servicio_id = p_tipo_servicio_id and p.periodo = p_periodo
      and coalesce(d.contrato_alquiler_id::text, d.seccion_id::text) = v_grupo.clave_grupo
      and d.cuota_id is null;

    v_generadas := v_generadas + 1;
  end loop;

  if v_generadas = 0 then
    raise exception 'No hay consumos pendientes de facturar para esta propiedad, servicio y periodo (¿ya se generaron las cobranzas antes?).';
  end if;

  return v_generadas;
end;
$$;

-- ---------------------------------------------------------------------------
-- Verificación: lista los recibos de un periodo separando los que se reparten
-- de los que son solo control de pago. Cambia los filtros por los tuyos.
-- ---------------------------------------------------------------------------
-- select r.periodo, c.codigo, c.nombre,
--        exists (select 1 from medidores m where m.cuenta_servicio_id = r.cuenta_servicio_id and m.activo) as reparte
--   from recibos_generales_servicio r
--   left join cuentas_servicio c on c.id = r.cuenta_servicio_id
--  where r.periodo = '2026-12'
--  order by c.codigo;
