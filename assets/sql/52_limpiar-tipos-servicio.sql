-- ============================================================================
-- 52 · Limpiar la lista de tipos de servicio
--
-- En "Registrar recibo" aparecían servicios de más: "Internet / WiFi" repetido
-- (hay otro "Internet / Wifi", solo cambia una letra), "Teléfono Fijo" y
-- "Telefonía". Quedan: Luz, Agua, Gas, Internet / Wifi, Línea Celular y
-- Cable / TV.
--
-- CÓMO LO HACE, y por qué no es un DELETE a secas:
-- `tipos_servicio` está referenciada por 5 tablas (medidores,
-- recibos_generales_servicio, calculo_servicios_periodo, cuentas_servicio y
-- contratos_alquiler_servicios_fijos). Borrar un tipo que ya tiene un recibo
-- de hace meses falla por la llave foránea, o peor, dejaría ese recibo
-- huérfano. Entonces:
--   · si NO tiene nada asociado → se borra de verdad
--   · si tiene algo             → se desactiva (activo = false)
-- Desactivado desaparece igual de la app y de la web (las dos consultan con
-- `.eq('activo', true)`), y el historial queda intacto.
--
-- Del par repetido se conserva el que tenga datos. Si ninguno tiene, se queda
-- "Internet / Wifi" (el de la primera fila de la pantalla).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- PASO 1 — Mirar antes de tocar. Corre esto solo y revisa el resultado.
-- ---------------------------------------------------------------------------
select t.id, t.nombre, t.activo,
       (select count(*) from medidores                       x where x.tipo_servicio_id = t.id) as medidores,
       (select count(*) from recibos_generales_servicio      x where x.tipo_servicio_id = t.id) as recibos,
       (select count(*) from calculo_servicios_periodo       x where x.tipo_servicio_id = t.id) as calculos,
       (select count(*) from cuentas_servicio                x where x.tipo_servicio_id = t.id) as cuentas,
       (select count(*) from contratos_alquiler_servicios_fijos x where x.tipo_servicio_id = t.id) as montos_fijos
  from tipos_servicio t
 order by t.orden, t.nombre;

-- ---------------------------------------------------------------------------
-- PASO 2 — Limpiar.
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
  v_en_uso bigint;
  v_borrados int := 0;
  v_desactivados int := 0;
begin
  for r in
    select t.id, t.nombre
      from tipos_servicio t
     where
       -- Teléfono fijo y telefonía genérica: ya no se usan.
       lower(btrim(t.nombre)) in ('teléfono fijo', 'telefono fijo', 'telefonía', 'telefonia')
       -- Del par de Internet, el duplicado: el que tenga MENOS datos asociados.
       -- Si empatan en 0, cae el de id mayor y queda uno solo.
       or (
         lower(replace(btrim(t.nombre), ' ', '')) = 'internet/wifi'
         and t.id <> (
           select t2.id from tipos_servicio t2
            where lower(replace(btrim(t2.nombre), ' ', '')) = 'internet/wifi'
            order by (
              (select count(*) from medidores x where x.tipo_servicio_id = t2.id)
              + (select count(*) from recibos_generales_servicio x where x.tipo_servicio_id = t2.id)
              + (select count(*) from calculo_servicios_periodo x where x.tipo_servicio_id = t2.id)
              + (select count(*) from cuentas_servicio x where x.tipo_servicio_id = t2.id)
              + (select count(*) from contratos_alquiler_servicios_fijos x where x.tipo_servicio_id = t2.id)
            ) desc, t2.orden, t2.id
            limit 1
         )
       )
  loop
    select
      (select count(*) from medidores x where x.tipo_servicio_id = r.id)
      + (select count(*) from recibos_generales_servicio x where x.tipo_servicio_id = r.id)
      + (select count(*) from calculo_servicios_periodo x where x.tipo_servicio_id = r.id)
      + (select count(*) from cuentas_servicio x where x.tipo_servicio_id = r.id)
      + (select count(*) from contratos_alquiler_servicios_fijos x where x.tipo_servicio_id = r.id)
      into v_en_uso;

    if v_en_uso = 0 then
      delete from tipos_servicio where id = r.id;
      v_borrados := v_borrados + 1;
      raise notice 'Borrado: %', r.nombre;
    else
      update tipos_servicio set activo = false where id = r.id;
      v_desactivados := v_desactivados + 1;
      raise notice 'Desactivado (tiene % registro(s) asociados, se conserva el historial): %', v_en_uso, r.nombre;
    end if;
  end loop;

  raise notice '--- % borrado(s), % desactivado(s) ---', v_borrados, v_desactivados;
end $$;

-- ---------------------------------------------------------------------------
-- PASO 3 — Verificar: esta es la lista que va a ver la app.
-- ---------------------------------------------------------------------------
select nombre, unidad_medida, orden
  from tipos_servicio
 where activo
 order by orden, nombre;
