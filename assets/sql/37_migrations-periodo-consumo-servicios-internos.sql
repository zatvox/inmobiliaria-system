-- ============================================================================
-- 37 · Periodo de consumo del recibo general + limpieza de servicios internos
--  1) recibos_generales_servicio gana fecha_inicio_consumo / fecha_fin_consumo.
--     El "periodo" (AAAA-MM) sigue siendo la llave del recibo: lo da el mes de la fecha de inicio.
--     La app móvil jala la fecha de fin del recibo anterior como fecha de inicio del siguiente.
--  2) tipos_servicio:
--       'Telefonia / Celular'        → 'Línea Celular'
--       'Telefonía' (creado en SQL35) → 'Teléfono Fijo'
--       'Internet / WiFi' duplicado   → se unifica en uno solo (se mueven sus referencias y se elimina el duplicado)
-- Requiere SQL 01–36. Re-ejecutable.
-- ============================================================================

-- 1) Periodo de consumo ----------------------------------------------------------
alter table recibos_generales_servicio
  add column if not exists fecha_inicio_consumo date,
  add column if not exists fecha_fin_consumo    date;

-- 2) Servicios internos ------------------------------------------------------------
do $$
declare
  v_cel  uuid; v_fijo uuid; v_keep uuid; v_dup uuid;
  r record;
begin
  -- Línea Celular (el seed original "Telefonia / Celular")
  select id into v_cel from tipos_servicio where nombre ilike 'telefon%celular%' or nombre ilike 'l_nea celular' order by created_at limit 1;
  if v_cel is not null then update tipos_servicio set nombre = 'Línea Celular' where id = v_cel; end if;

  -- Teléfono Fijo (el que se creó como "Telefonía" a secas)
  select id into v_fijo from tipos_servicio where nombre ilike 'telefon_a' or nombre ilike 'tel_fono fijo' order by created_at limit 1;
  if v_fijo is not null then update tipos_servicio set nombre = 'Teléfono Fijo' where id = v_fijo; end if;

  -- Internet / WiFi duplicado: se conserva el más antiguo y se mueven las referencias del otro
  select id into v_keep from tipos_servicio where nombre ilike 'internet%' order by created_at asc, orden asc limit 1;
  select id into v_dup  from tipos_servicio where nombre ilike 'internet%' and id <> v_keep order by created_at desc limit 1;
  if v_keep is not null and v_dup is not null then
    for r in
      select c.table_name from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
      where c.table_schema = 'public' and c.column_name = 'tipo_servicio_id'
    loop
      begin
        execute format('update %I set tipo_servicio_id = $1 where tipo_servicio_id = $2', r.table_name) using v_keep, v_dup;
      exception when others then
        raise notice 'No se pudo mover referencias en %: %', r.table_name, sqlerrm;
      end;
    end loop;
    begin
      delete from tipos_servicio where id = v_dup;
    exception when others then
      raise notice 'No se pudo eliminar el Internet duplicado (aún tiene referencias): %', sqlerrm;
    end;
  end if;
end $$;

-- Verificación: debería listar Línea Celular, Teléfono Fijo y un solo Internet
select id, nombre, orden from tipos_servicio where prorrateable_por_consumo = false order by orden;
