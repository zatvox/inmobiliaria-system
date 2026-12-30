-- ============================================================================
-- 53 · El reparto por MONTO FIJO también genera cobranza
--
-- PROBLEMA: en Ate ningún inquilino tiene medidor de agua; cada uno paga un
-- monto fijo mensual pactado en su contrato, y el recibo general de la
-- propiedad es el que se reparte. El SQL 51 decidía si un recibo "reparte"
-- mirando únicamente si su cuenta tenía medidores activos. Para Ate la
-- respuesta era no, así que la función cortaba con "ninguna cuenta tiene
-- medidores asignados" y no se podía emitir ninguna cuota de agua.
--
-- La regla del 51 era demasiado estrecha: confundía "no tiene medidores" con
-- "no hay a quién cobrarle". Son cosas distintas — una cuenta como LT07
-- (Santa Rosa) de verdad no reparte, pero Ate sí, solo que por contrato.
--
-- SOLUCIÓN: un recibo reparte cuando hay a quién cobrarle, por cualquiera de
-- las tres vías que ya existen en el sistema:
--   1. es la cuenta única de la propiedad (cuenta_servicio_id is null);
--   2. tiene al menos un medidor activo apuntándole;
--   3. hay secciones de la propiedad con monto fijo pactado para ese servicio
--      en un contrato vigente o por vencer.
-- Se sigue detectando solo: no hay un campo nuevo que acordarse de marcar.
-- Cubre también el caso mixto del Edificio Polonia — unas secciones por
-- medidor y otras por contrato, en el mismo recibo.
--
-- Además agrega una guarda contra doble cobro: una sección con monto fijo no
-- está atada a ninguna cuenta, así que si la propiedad tiene varios recibos
-- del mismo periodo podía quedar calculada en dos y cobrarse dos veces dentro
-- de la misma cuota. Ahora eso se detiene con un mensaje que nombra las
-- secciones, antes de crear ninguna cuota.
--
-- Reemplaza la versión del SQL 51. El resto del cuerpo va idéntico.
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
  v_hay_monto_fijo boolean;
  v_dup text;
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

  -- ¿Hay secciones de esta propiedad con monto fijo pactado para este
  -- servicio en un contrato vigente? (caso Ate: ningún medidor de agua, pero
  -- cada inquilino paga un monto fijo mensual estipulado en su contrato).
  select exists (
    select 1
    from contratos_alquiler_servicios_fijos sf
    join contratos_alquiler c on c.id = sf.contrato_alquiler_id
    join contratos_alquiler_secciones cs on cs.contrato_alquiler_id = c.id
    join secciones s on s.id = cs.seccion_id
    where s.propiedad_id = p_propiedad_id
      and sf.tipo_servicio_id = p_tipo_servicio_id
      and sf.monto_fijo > 0
      and c.estado in ('vigente', 'por_vencer')
  ) into v_hay_monto_fijo;

  -- Un recibo "reparte" cuando hay a quién cobrarle, por cualquiera de las
  -- tres vías. El SQL 51 solo miraba medidores y por eso dejaba fuera el
  -- reparto por monto fijo, que no necesita ninguno.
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
      or v_hay_monto_fijo                              -- o se reparte por monto fijo de contrato
    );

  if v_recibos_a_calcular = 0 then
    raise exception 'Ninguna cuenta de este periodo reparte: no hay medidores asignados ni montos fijos pactados en los contratos. Asigna medidores en la pestaña "Medidores", o define el monto fijo mensual del servicio en la ficha del contrato de alquiler.';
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

  -- Una sección con monto fijo no está atada a ninguna cuenta, así que si la
  -- propiedad tiene varios recibos del mismo periodo podría quedar calculada
  -- en más de uno y cobrarse dos veces en la MISMA cuota (el grupo suma los
  -- detalles). Un medidor sí puede legítimamente repetirse por sección, por
  -- eso la revisión se limita a 'monto_fijo'.
  select string_agg(s.nombre, ', ') into v_dup
  from (
    select d.seccion_id
    from calculo_servicios_detalle d
    join calculo_servicios_periodo p on p.id = d.calculo_periodo_id
    where p.propiedad_id = p_propiedad_id
      and p.tipo_servicio_id = p_tipo_servicio_id
      and p.periodo = p_periodo
      and d.cuota_id is null
      and d.metodo = 'monto_fijo'
    group by d.seccion_id
    having count(*) > 1
  ) rep
  join secciones s on s.id = rep.seccion_id;

  if v_dup is not null then
    raise exception 'Estas secciones quedaron calculadas por monto fijo en más de una cuenta y se cobrarían dos veces: %. Deshaz el cálculo de las cuentas que sobren antes de generar la cobranza.', v_dup;
  end if;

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
