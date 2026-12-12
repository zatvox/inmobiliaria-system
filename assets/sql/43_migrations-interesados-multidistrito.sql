-- ============================================================================
-- MIGRACION 43: un interesado puede buscar en VARIOS distritos.
--
-- Hasta ahora `interesados.distrito` guardaba uno solo, pero en la práctica la
-- gente busca en 2 o 3 zonas a la vez ("Ate o Santa Anita, lo que salga
-- primero"). Guardar solo el primero hacía perder la mitad de la intención.
--
-- Se agrega `distritos text[]` con índice GIN, que es lo que permitirá después
-- responder "¿qué interesados calzan con esta sección que se acaba de
-- liberar?" con un simple `where distritos @> array['Ate']`.
--
-- `distrito` se mantiene (con el primero de la lista) para no romper las
-- fichas ya registradas ni la bandeja mientras tanto.
--
-- Ejecutar UNA VEZ en el proyecto lepzvqrtkoichsxyjtse. Es idempotente.
-- ============================================================================

alter table interesados add column if not exists distritos text[];
create index if not exists idx_interesados_distritos on interesados using gin (distritos);

-- Fichas anteriores: su único distrito pasa a ser el primer elemento del array.
update interesados
   set distritos = array[distrito]
 where distritos is null
   and distrito is not null
   and btrim(distrito) <> '';

-- public_registrar_interesado: acepta `distritos` (lista) además de `distrito`.
create or replace function public_registrar_interesado(p jsonb)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_cel text := regexp_replace(coalesce(p->>'celular',''), '\D', '', 'g');
  v_nom text := btrim(coalesce(p->>'nombre',''));
  v_dists text[];
begin
  if length(v_nom) < 3 or length(v_nom) > 120 then raise exception 'Nombre inválido'; end if;
  if length(v_cel) < 7 or length(v_cel) > 15 then raise exception 'Celular inválido'; end if;
  if coalesce(p->>'website','') <> '' then return gen_random_uuid(); end if; -- honeypot
  if exists (select 1 from interesados where celular = v_cel and created_at > now() - interval '2 minutes') then
    select id into v_id from interesados where celular = v_cel order by created_at desc limit 1;
    return v_id;
  end if;

  -- Lista de distritos: máximo 10, cada uno de 60 caracteres, sin vacíos.
  select array_agg(d) into v_dists
    from (select distinct left(btrim(x), 60) as d
            from jsonb_array_elements_text(coalesce(p->'distritos', '[]'::jsonb)) as t(x)
           where btrim(x) <> ''
           limit 10) q;

  insert into interesados (nombre, edad, celular, n_personas, mascotas, mascotas_detalle, tipo_inmueble, uso, rubro,
                           presupuesto_max, zona_preferida, distrito, distritos, fecha_mudanza, comentario, origen)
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
    coalesce(left(nullif(p->>'distrito',''),60), v_dists[1]),
    v_dists,
    nullif(p->>'fecha_mudanza','')::date,
    left(nullif(p->>'comentario',''),500),
    left(coalesce(nullif(p->>'origen',''),'facebook'),30)
  ) returning id into v_id;
  return v_id;
end $$;

revoke all on function public_registrar_interesado(jsonb) from public;
grant execute on function public_registrar_interesado(jsonb) to anon, authenticated;

-- Verificación:
--   select nombre, distrito, distritos from interesados order by created_at desc limit 5;
