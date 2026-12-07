-- ============================================================================
-- 34 · Oportunidades de ALQUILER + ficha de PUBLICACIÓN + DOCUMENTOS reales
--  1) oportunidades: nueva etapa 'evaluacion_inquilino' (alquiler). La tabla ya se
--     llama `oportunidades` y ya tiene tipo_operacion (SQL 07): no se renombra nada.
--  2) publicaciones: ficha del aviso (texto, características, requisitos, estado y
--     dónde se publicó). El aviso NUNCA lleva la dirección exacta.
--  3) propiedades_documentos: ahora cuelga de propiedad / sección / oportunidad /
--     persona, con categoría, nombre, tipo MIME y tamaño. Catálogo de categorías
--     editable (tabla catalogos, tipo 'categoria_documento').
--  4) Migra a la tabla los archivos que ya estaban en el bucket (recibos, pagos,
--     mantenimientos, tributos, medidores) para que Documentos cargue desde la BD
--     y no recorriendo el Storage carpeta por carpeta (era lo que lo hacía lento).
-- Requiere SQL 01–33. Re-ejecutable. El bucket 'inmuebles' debe seguir PRIVADO.
-- ============================================================================

-- 1) Etapas de oportunidades ---------------------------------------------------
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'oportunidades'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%etapa%'
  loop
    execute format('alter table oportunidades drop constraint %I', r.conname);
  end loop;
end $$;

alter table oportunidades add constraint oportunidades_etapa_check
  check (etapa in ('prospecto','visita_agendada','negociacion','separacion',
                   'evaluacion_inquilino','firma_contrato','cerrado','perdido'));
-- Venta usa 'separacion'; alquiler usa 'evaluacion_inquilino' (se valida también en la app).

-- 2) Publicaciones -------------------------------------------------------------
create table if not exists publicaciones (
  id                 uuid primary key default gen_random_uuid(),
  oportunidad_id     uuid not null references oportunidades(id) on delete cascade,
  seccion_id         uuid not null references secciones(id),

  titulo             text check (titulo is null or char_length(titulo) <= 100),
  descripcion        text,
  precio             numeric(12,2),
  moneda             text not null default 'PEN' check (moneda in ('PEN','USD')),
  incluye_servicios  boolean not null default false,
  servicios_detalle  text,

  amoblado           boolean not null default false,
  piso               int,
  antiguedad_anios   int,
  mascotas           boolean,
  estacionamiento    boolean,
  disponible_desde   date,

  distrito           text,
  referencia_zona    text,
  whatsapp           text,

  garantia_meses     numeric(4,1),
  adelanto_meses     numeric(4,1),
  requiere_aval      boolean not null default false,
  requisitos_notas   text,

  estado             text not null default 'borrador'
    check (estado in ('borrador','listo','publicado','pausado','cerrado')),
  publicado_en       jsonb not null default '[]'::jsonb,   -- [{red, url, fecha}]

  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists idx_publicaciones_oportunidad on publicaciones(oportunidad_id);
create index if not exists idx_publicaciones_estado on publicaciones(estado);
drop trigger if exists trg_publicaciones_updated on publicaciones;
create trigger trg_publicaciones_updated before update on publicaciones
  for each row execute function set_updated_at();

-- 3) Documentos ----------------------------------------------------------------
alter table propiedades_documentos alter column propiedad_id drop not null;
alter table propiedades_documentos
  add column if not exists seccion_id     uuid references secciones(id) on delete cascade,
  add column if not exists oportunidad_id uuid references oportunidades(id) on delete cascade,
  add column if not exists persona_id     uuid references personas(id) on delete cascade,
  add column if not exists categoria      text,
  add column if not exists nombre_archivo text,
  add column if not exists mime           text,
  add column if not exists tamano_bytes   bigint,
  add column if not exists subido_por     uuid,
  add column if not exists entidad_ref    text;      -- id de la entidad original (archivos migrados del bucket)
create index if not exists idx_docs_categoria on propiedades_documentos(categoria);
create index if not exists idx_docs_persona on propiedades_documentos(persona_id);
create index if not exists idx_docs_oportunidad on propiedades_documentos(oportunidad_id);
create index if not exists idx_docs_propiedad on propiedades_documentos(propiedad_id);
create index if not exists idx_docs_seccion on propiedades_documentos(seccion_id);

-- Catálogo editable de categorías (valor = clave; etiqueta e ícono en metadata)
insert into catalogos (tipo, valor, orden, metadata) values
  ('categoria_documento', 'contrato',                  1, '{"etiqueta":"Contratos","icono":"📄"}'),
  ('categoria_documento', 'dni_inquilino',             2, '{"etiqueta":"DNI de inquilinos","icono":"🪪"}'),
  ('categoria_documento', 'dni_propietario',           3, '{"etiqueta":"DNI de propietarios","icono":"🪪"}'),
  ('categoria_documento', 'partida_registral',         4, '{"etiqueta":"Partidas registrales","icono":"📜"}'),
  ('categoria_documento', 'hr_pu',                     5, '{"etiqueta":"HR / PU","icono":"🏛️"}'),
  ('categoria_documento', 'recibo_servicio',           6, '{"etiqueta":"Recibos de servicios","icono":"🧾"}'),
  ('categoria_documento', 'comprobante_pago',          7, '{"etiqueta":"Vouchers y comprobantes de pago","icono":"💳"}'),
  ('categoria_documento', 'inventario_entrega',        8, '{"etiqueta":"Inventario de entrega","icono":"📋"}'),
  ('categoria_documento', 'foto_inmueble',             9, '{"etiqueta":"Fotos de inmuebles","icono":"📷"}'),
  ('categoria_documento', 'comprobante_mantenimiento',10, '{"etiqueta":"Comprobantes de mantenimiento","icono":"🛠️"}'),
  ('categoria_documento', 'tributo',                  11, '{"etiqueta":"Tributos municipales","icono":"🏦"}'),
  ('categoria_documento', 'lectura_medidor',          12, '{"etiqueta":"Medidores y lecturas","icono":"⚡"}'),
  ('categoria_documento', 'otro',                     99, '{"etiqueta":"Otros","icono":"📁"}')
on conflict (tipo, valor) do nothing;

-- 4) Migrar los archivos que ya estaban en el bucket (no copia fotos: esas ya
--    están en propiedades_fotos / secciones_fotos y se muestran como "Fotos de inmuebles").
insert into propiedades_documentos (tipo, url_storage, categoria, nombre_archivo, mime, tamano_bytes, entidad_ref, created_at)
select
  split_part(o.name, '/', 1),
  o.name,
  case split_part(o.name, '/', 1)
    when 'recibos' then 'recibo_servicio'
    when 'pagos' then 'comprobante_pago'
    when 'mantenimientos' then 'comprobante_mantenimiento'
    when 'tributos' then 'tributo'
    when 'medidores' then 'lectura_medidor'
  end,
  regexp_replace(o.name, '^.*/', ''),
  o.metadata->>'mimetype',
  nullif(o.metadata->>'size', '')::bigint,
  split_part(o.name, '/', 2),
  coalesce(o.created_at, now())
from storage.objects o
where o.bucket_id = 'inmuebles'
  and split_part(o.name, '/', 1) in ('recibos','pagos','mantenimientos','tributos','medidores')
  and o.name not like '%.emptyFolderPlaceholder'
  and not exists (select 1 from propiedades_documentos d where d.url_storage = o.name);

-- 5) RLS + acceso abierto de desarrollo --------------------------------------
alter table publicaciones enable row level security;
drop policy if exists publicaciones_rw on publicaciones;
create policy publicaciones_rw on publicaciones for all
  using (auth_rol() in ('administrador','operador')) with check (auth_rol() in ('administrador','operador'));
drop policy if exists dev_anon_all on publicaciones;
create policy dev_anon_all on publicaciones for all to anon using (true) with check (true);

drop policy if exists propiedades_documentos_rw on propiedades_documentos;
create policy propiedades_documentos_rw on propiedades_documentos for all
  using (auth_rol() in ('administrador','operador')) with check (auth_rol() in ('administrador','operador'));
drop policy if exists dev_anon_all on propiedades_documentos;
create policy dev_anon_all on propiedades_documentos for all to anon using (true) with check (true);

-- Para quitar el acceso abierto de desarrollo cuando se active el login:
--   drop policy dev_anon_all on publicaciones;  drop policy dev_anon_all on propiedades_documentos;
