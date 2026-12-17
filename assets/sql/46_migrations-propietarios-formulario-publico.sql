-- ============================================================================
-- 46 · Formulario público de PROPIETARIOS (link para Facebook)
-- Proyecto Supabase: lepzvqrtkoichsxyjtse
--
--  · Tabla propietarios_leads: dueños que quieren que Luis alquile su inmueble.
--  · El público NO toca la tabla: solo el RPC public_registrar_propietario(jsonb)
--    con SECURITY DEFINER, igual que el formulario de interesados (SQL 41).
--  · NO se piden datos sensibles (DNI, cuentas bancarias, dirección exacta):
--    la ficha es para publicar el inmueble, no para identificar a la persona.
--    Casi todo es opcional — mientras más llenen, mejor queda su anuncio.
-- ============================================================================

create table if not exists propietarios_leads (
  id uuid primary key default gen_random_uuid(),

  -- Lo mínimo para poder contactar y publicar
  nombre            text not null,
  celular           text not null,          -- WhatsApp
  correo            text,
  distrito          text not null,
  tipo_inmueble     text not null,          -- departamento | casa | cuarto | local | oficina | terreno | otro
  precio_esperado   numeric(12,2) not null,

  -- Detalle del inmueble (todo opcional)
  referencia        text,                   -- "a 2 cuadras del parque X" — no la dirección exacta
  area_m2           numeric(10,2),
  habitaciones      int,
  banos             int,
  piso              text,
  amoblado          text,                   -- no | parcial | si
  antiguedad        text,
  estacionamiento   boolean,
  acepta_mascotas   boolean,
  servicios         text[] not null default '{}',   -- agua, luz, internet, gas…
  disponible_desde  date,
  descripcion       text,
  cantidad_inmuebles int,                   -- ¿tiene más de uno para alquilar?

  -- Gestión interna
  origen            text not null default 'facebook',
  estado            text not null default 'en_revision'
                    check (estado in ('en_revision','contactado','visitado','publicado','descartado')),
  notas_internas    text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists idx_propietarios_estado   on propietarios_leads(estado, created_at desc);
create index if not exists idx_propietarios_distrito on propietarios_leads(distrito);

drop trigger if exists trg_propietarios_updated on propietarios_leads;
create trigger trg_propietarios_updated before update on propietarios_leads
  for each row execute function set_updated_at();

alter table propietarios_leads enable row level security;

-- El público nunca lee ni escribe la tabla directamente: entra por el RPC.
-- OJO: esta tabla nace cerrada a `anon`, pero mientras AUTH_ENABLED siga en
-- false el propio sistema entra como `anon` y no podría listarla. Por eso el
-- SQL 48 agrega una política `dev_anon_all` temporal, que el SQL 47 borra.
drop policy if exists propietarios_auth_all on propietarios_leads;
create policy propietarios_auth_all on propietarios_leads
  for all to authenticated using (true) with check (true);

-- ---------------------------------------------------------------------------
-- RPC: registrar propietario
-- Mismo criterio anti-abuso que interesados: honeypot + 1 ficha por celular
-- cada 2 minutos, para que un doble clic o un bot no llenen la tabla.
-- ---------------------------------------------------------------------------
create or replace function public_registrar_propietario(p jsonb)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id     uuid;
  v_cel    text := regexp_replace(coalesce(p->>'celular',''), '\D', '', 'g');
  v_nom    text := btrim(coalesce(p->>'nombre',''));
  v_dist   text := btrim(coalesce(p->>'distrito',''));
  v_tipo   text := btrim(coalesce(p->>'tipo_inmueble',''));
  v_precio numeric := nullif(p->>'precio_esperado','')::numeric;
begin
  if coalesce(p->>'website','') <> '' then return gen_random_uuid(); end if;  -- honeypot

  if length(v_nom)  < 3 or length(v_nom)  > 120 then raise exception 'Nombre inválido'; end if;
  if length(v_cel)  < 7 or length(v_cel)  > 15  then raise exception 'Celular inválido'; end if;
  if length(v_dist) < 2 or length(v_dist) > 60  then raise exception 'Distrito inválido'; end if;
  if v_tipo = ''                                then raise exception 'Falta el tipo de inmueble'; end if;
  if v_precio is null or v_precio <= 0 or v_precio > 1000000 then raise exception 'Precio inválido'; end if;

  -- Reenvío inmediato del mismo celular: se devuelve la ficha ya creada.
  if exists (select 1 from propietarios_leads
             where celular = v_cel and created_at > now() - interval '2 minutes') then
    select id into v_id from propietarios_leads
      where celular = v_cel order by created_at desc limit 1;
    return v_id;
  end if;

  insert into propietarios_leads (
    nombre, celular, correo, distrito, tipo_inmueble, precio_esperado,
    referencia, area_m2, habitaciones, banos, piso, amoblado, antiguedad,
    estacionamiento, acepta_mascotas, servicios, disponible_desde,
    descripcion, cantidad_inmuebles, origen
  ) values (
    v_nom, v_cel,
    nullif(btrim(coalesce(p->>'correo','')), ''),
    v_dist, v_tipo, v_precio,
    nullif(btrim(coalesce(p->>'referencia','')), ''),
    nullif(p->>'area_m2','')::numeric,
    nullif(p->>'habitaciones','')::int,
    nullif(p->>'banos','')::int,
    nullif(btrim(coalesce(p->>'piso','')), ''),
    nullif(btrim(coalesce(p->>'amoblado','')), ''),
    nullif(btrim(coalesce(p->>'antiguedad','')), ''),
    nullif(p->>'estacionamiento','')::boolean,
    nullif(p->>'acepta_mascotas','')::boolean,
    coalesce((select array_agg(btrim(x)) from jsonb_array_elements_text(
      case when jsonb_typeof(p->'servicios') = 'array' then p->'servicios' else '[]'::jsonb end) x
      where btrim(x) <> ''), '{}'),
    nullif(p->>'disponible_desde','')::date,
    nullif(btrim(coalesce(p->>'descripcion','')), ''),
    nullif(p->>'cantidad_inmuebles','')::int,
    coalesce(nullif(btrim(coalesce(p->>'origen','')), ''), 'facebook')
  ) returning id into v_id;

  return v_id;
end $$;

revoke all on function public_registrar_propietario(jsonb) from public;
grant execute on function public_registrar_propietario(jsonb) to anon, authenticated;

comment on table propietarios_leads is
  'Dueños que se registran desde el formulario público para que Luis alquile su inmueble. Estado inicial en_revision (se les promete respuesta en 24 h).';
