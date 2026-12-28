-- ============================================================================
-- 51 · Sección faltante: Polonia SJL1 · Depa 202 (2do piso)
--
-- La carpeta `SJL1 - POLONIA/DEPA 202 2do piso Antonio` tiene 9 fotos y un
-- inquilino (Antonio), pero no existe la sección en el sistema: por eso sus
-- fotos quedaron sin poder subirse.
--
-- La otra carpeta dudosa, `3ER Y 4TO PISO`, NO necesita sección nueva: es UNA
-- unidad que ocupa los dos pisos (por eso la carpeta se llama "3er y 4to"), no
-- dos departamentos. Sus 5 fotos van a la sección que ya existe para ese dúplex.
--
-- Se crea en estado 'alquilado' porque hay inquilino. El precio queda null a
-- propósito: ponerle un número inventado ensucia los reportes y el calce.
-- ============================================================================

insert into secciones (propiedad_id, nombre, tipo_seccion, estado, orden, notas)
select p.id, 'Depa 202 - 2do piso', 'departamento', 'alquilado',
       coalesce((select max(orden) + 1 from secciones where propiedad_id = p.id), 0),
       'Creada desde la carpeta de fotos. Falta: área, habitaciones, baños y precio de alquiler.'
  from propiedades p
 where p.nombre_referencial ilike '%polonia%'
   and not exists (
     select 1 from secciones s
      where s.propiedad_id = p.id and s.nombre ilike '%202%'
   )
 limit 1;

-- Verificación: las secciones de Polonia, para confirmar que quedó y ver a cuál
-- corresponde el dúplex de 3er y 4to piso.
select s.nombre, s.tipo_seccion, s.estado, s.precio_alquiler_referencial
  from secciones s
  join propiedades p on p.id = s.propiedad_id
 where p.nombre_referencial ilike '%polonia%'
 order by s.orden, s.nombre;
