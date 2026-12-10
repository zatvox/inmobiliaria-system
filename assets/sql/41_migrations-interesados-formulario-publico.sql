-- ============================================================================
-- 41 · Formulario público de INTERESADOS en alquiler (link para Facebook)
-- Proyecto Supabase: lepzvqrtkoichsxyjtse
--  · Tabla interesados (lo que busca la gente; alimenta tu radar de demanda).
--  · El público NO toca tablas: solo 3 funciones (RPC) con SECURITY DEFINER:
--      public_registrar_interesado(jsonb)  -> guarda la ficha
--      public_inmuebles_alquiler()         -> disponibles + alquilados (sin dirección ni inquilino)
--      public_contacto()                   -> WhatsApp del dueño
--  · Fotos: policy de lectura para anon SOLO sobre archivos de fotos de secciones
--    publicadas (el bucket 'inmuebles' sigue privado).
-- ============================================================================

create table if not exists interesados (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  edad int,
  celular text not null,
  n_personas int,
  mascotas boolean,
  mascotas_detalle text,
  tipo_inmueble text,            -- departamento | local | oficina | cuarto | otro
  uso text,                      -- vivienda | negocio
  rubro text,
  presupuesto_max numeric(12,2),
  zona_preferida text,
  fecha_mudanza date,
  comentario text,
  origen text not null default 'facebook',
  estado text not null default 'nuevo' check (estado in ('nuevo','contactado','visita','descartado','cerrado')),
  notas_internas text,
  secciones_vistas uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_interesados_estado on interesados(estado, created_at desc);

drop trigger if exists trg_interesados_updated on interesados;
create trigger trg_interesados_updated before update on interesados
  for each row execute function set_updated_at();

alter table interesados enable row level security;
-- Mismo criterio que el resto del sistema en modo desarrollo (sin login).
drop policy if exists dev_anon_all on interesados;
create policy dev_anon_all on interesados for all to anon using (true) with check (true);
drop policy if exists interesados_auth_all on interesados;
create policy interesados_auth_all on interesados for all to authenticated using (true) with check (true);

-- Número de WhatsApp del dueño (editable desde la pantalla Interesados).
insert into configuracion (clave, valor, descripcion)
values ('interesados_whatsapp', '{"numero":""}'::jsonb, 'WhatsApp (con código de país, ej. 51999999999) al que escriben los interesados desde el formulario público.')
on conflict (clave) do nothing;

-- ---------------------------------------------------------------------------
-- RPC 1: registrar interesado (valida y limita abuso: 1 ficha por celular cada 2 min)
-- ---------------------------------------------------------------------------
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
                           presupuesto_max, zona_preferida, fecha_mudanza, comentario, origen)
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
    nullif(p->>'fecha_mudanza','')::date,
    left(nullif(p->>'comentario',''),500),
    left(coalesce(nullif(p->>'origen',''),'facebook'),30)
  ) returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- RPC 2: inmuebles para el público (SIN dirección exacta, SIN inquilino)
--   estado_pub = 'disponible' | 'alquilado'
-- ---------------------------------------------------------------------------
create or replace function public_inmuebles_alquiler()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x->>'estado_pub'), (x->>'precio')::numeric nulls last), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', s.id,
      'estado_pub', case when s.estado = 'alquilado' then 'alquilado' else 'disponible' end,
      'titulo', coalesce(nullif(pb.titulo,''), initcap(s.tipo_seccion) || ' ' || s.nombre),
      'tipo_seccion', s.tipo_seccion,
      'descripcion', coalesce(nullif(pb.descripcion,''), nullif(s.notas,'')),
      'precio', coalesce(pb.precio, s.precio_alquiler_referencial),
      'moneda', coalesce(pb.moneda, 'PEN'),
      'habitaciones', s.habitaciones,
      'banos', s.banos,
      'area_m2', s.area_m2,
      'distrito', coalesce(nullif(pb.distrito,''), p.distrito),
      'zona', coalesce(nullif(pb.referencia_zona,''), p.zona),
      'amoblado', pb.amoblado,
      'mascotas', pb.mascotas,
      'fotos', coalesce((select jsonb_agg(f.url_storage order by f.orden, f.created_at)
                         from (select * from secciones_fotos where seccion_id = s.id order by orden, created_at limit 6) f), '[]'::jsonb),
      'whatsapp', nullif(pb.whatsapp,'')
    ) as x
    from secciones s
    join propiedades p on p.id = s.propiedad_id
    left join lateral (
      select * from publicaciones pu
      where pu.seccion_id = s.id and pu.estado in ('publicado','listo')
      order by pu.created_at desc limit 1
    ) pb on true
    where s.estado in ('disponible','en_alquiler','alquilado')
      and coalesce(pb.precio, s.precio_alquiler_referencial) is not null
  ) q;
$$;

create or replace function public_contacto()
returns text
language sql stable security definer set search_path = public as $$
  select regexp_replace(coalesce(valor->>'numero',''), '\D', '', 'g')
  from configuracion where clave = 'interesados_whatsapp';
$$;

revoke all on function public_registrar_interesado(jsonb) from public;
revoke all on function public_inmuebles_alquiler() from public;
revoke all on function public_contacto() from public;
grant execute on function public_registrar_interesado(jsonb) to anon, authenticated;
grant execute on function public_inmuebles_alquiler() to anon, authenticated;
grant execute on function public_contacto() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Fotos: anon puede LEER solo archivos listados en secciones_fotos de unidades
-- disponibles/alquiladas (para firmar URL temporales). El bucket sigue privado.
-- (Si ya corriste dev-open-access.sql esto ya queda cubierto; es para cuando se cierre.)
-- ---------------------------------------------------------------------------
drop policy if exists public_interesados_fotos on storage.objects;
create policy public_interesados_fotos on storage.objects
  for select to anon
  using (
    bucket_id = 'inmuebles'
    and exists (
      select 1 from secciones_fotos f
      join secciones s on s.id = f.seccion_id
      where f.url_storage = storage.objects.name
        and s.estado in ('disponible','en_alquiler','alquilado')
    )
  );
