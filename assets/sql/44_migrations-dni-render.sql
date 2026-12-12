-- ============================================================================
-- MIGRACION 44: DNIs adjuntos a la ficha de cada persona, listos para el contrato.
--
-- La mayoría de inquilinos y avales mandan su DNI en PDF, pero el contrato los
-- inserta como imagen (igual que las fotos del inmueble). Para no convertir el
-- PDF cada vez que se genera un contrato, al subirlo se guardan DOS cosas:
--   · el archivo original (el PDF, que es el respaldo legal) en url_storage
--   · una imagen renderizada de sus páginas, en render_storage
-- Si lo que sube es directamente una foto, render_storage queda nulo y el
-- contrato usa url_storage.
--
-- La tabla ya soporta documentos por persona desde el SQL 34
-- (propiedades_documentos.persona_id + categoria), así que solo falta esto.
--
-- Ejecutar UNA VEZ en el proyecto lepzvqrtkoichsxyjtse. Es idempotente.
-- ============================================================================

alter table propiedades_documentos
  add column if not exists render_storage text,   -- imagen derivada (solo si el original es PDF)
  add column if not exists orden          int not null default 0;

-- Categoría única para el documento de identidad de cualquier persona
-- (ya existían dni_inquilino y dni_propietario, pero el DNI va en la ficha de
--  la persona y su rol depende del contrato, no del archivo).
insert into catalogos (tipo, valor, orden, metadata) values
  ('categoria_documento', 'dni', 0, '{"etiqueta":"Documento de identidad","icono":"🪪"}')
on conflict (tipo, valor) do nothing;

create index if not exists idx_docs_persona_categoria
  on propiedades_documentos(persona_id, categoria) where persona_id is not null;

-- Verificación:
--   select persona_id, categoria, nombre_archivo, mime, render_storage
--     from propiedades_documentos where categoria = 'dni';
