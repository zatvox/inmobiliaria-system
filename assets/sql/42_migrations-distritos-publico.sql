-- ============================================================================
-- MIGRACION 42: catálogo de distritos accesible desde el formulario PÚBLICO.
--
-- El formulario `busco-inmueble.html` no lee tablas (solo RPC public_*), así
-- que necesita su propia función para listar los distritos del catálogo.
-- Con esto el interesado ELIGE su distrito de una lista en vez de escribirlo,
-- y el filtro de resultados deja de fallar por tildes o faltas de ortografía.
--
-- El JS trae una lista de respaldo con los 43 distritos de Lima, así que el
-- formulario funciona aunque esta migración todavía no se haya corrido; una
-- vez corrida, la lista sale del catálogo y refleja los distritos que tú
-- agregues (ej. provincias) desde Configuración.
--
-- Ejecutar UNA VEZ en el proyecto lepzvqrtkoichsxyjtse. Es idempotente.
-- ============================================================================

create or replace function public_distritos()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(valor order by orden, valor), '[]'::jsonb)
  from catalogos
  where tipo = 'distrito' and activo;
$$;

revoke all on function public_distritos() from public;
grant execute on function public_distritos() to anon, authenticated;

-- Verificación rápida (debe devolver los distritos activos):
--   select public_distritos();


-- ---------------------------------------------------------------------------
-- Columna `distrito` propia en interesados
--
-- Antes el distrito viajaba mezclado dentro de `zona_preferida` ("Ate · altura
-- del óvalo"), lo que hace imposible filtrar o agrupar por distrito sin
-- adivinar. Ahora se guarda aparte, ya normalizado contra el catálogo, y
-- `zona_preferida` queda para la referencia libre del interesado.
--
-- El formulario envía AMBOS campos, así que los registros que entren antes de
-- correr esta migración no pierden el distrito: queda dentro de
-- `zona_preferida` y la bandeja sabe leerlo de ahí como respaldo.
-- ---------------------------------------------------------------------------
alter table interesados add column if not exists distrito text;
create index if not exists idx_interesados_distrito on interesados(distrito) where distrito is not null;

-- Rellena el distrito de las fichas que ya existían (toma la parte anterior
-- al separador " · " de zona_preferida, solo si calza con el catálogo).
update interesados i
   set distrito = c.valor
  from catalogos c
 where i.distrito is null
   and c.tipo = 'distrito'
   and lower(btrim(split_part(i.zona_preferida, ' · ', 1))) = lower(c.valor);

-- public_registrar_interesado: misma función del SQL 41 + el campo distrito.
create or replace function public_registrar_interesado(p jsonb)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_cel text := regexp_replace(coalesce(p->>'celular',''), '\D', '', 'g');
  v_nom text := btrim(coalesce(p->>'nombre',''));
begin
  if length(v_nom) < 3 or length(v_nom) > 120 then raise exception 'Nombre inválido'; end if;
  if length(v_cel) < 7 or length(v_cel) > 15 then raise exception 'Celular inválido'; end if;
  if coalesce(p->>'website','') <> '' then return gen_random_uuid(); end if; -- honeypot
  if exists (select 1 from interesados where celular = v_cel and created_at > now() - interval '2 minutes') then
    select id into v_id from interesados where celular = v_cel order by created_at desc limit 1;
    return v_id;
  end if;
  insert into interesados (nombre, edad, celular, n_personas, mascotas, mascotas_detalle, tipo_inmueble, uso, rubro,
                           presupuesto_max, zona_preferida, distrito, fecha_mudanza, comentario, origen)
  values (
    left(v_nom,120),
    nullif(p->>'edad','')::int,
    v_cel,
    nullif(p->>'n_personas','')::int,
    nullif(p->>'mascotas','')::boolean,
    left(nullif(p->>'mascotas_detalle',''),120),
    left(nullif(p->>'tipo_inmueble',''),30),
    left(nullif(p->>'uso',''),30),
    left(nullif(p->>'rubro',''),120),
    nullif(p->>'presupuesto_max','')::numeric,
    left(nullif(p->>'zona_preferida',''),120),
    left(nullif(p->>'distrito',''),60),
    nullif(p->>'fecha_mudanza','')::date,
    left(nullif(p->>'comentario',''),500),
    left(coalesce(nullif(p->>'origen',''),'facebook'),30)
  ) returning id into v_id;
  return v_id;
end $$;

revoke all on function public_registrar_interesado(jsonb) from public;
grant execute on function public_registrar_interesado(jsonb) to anon, authenticated;
