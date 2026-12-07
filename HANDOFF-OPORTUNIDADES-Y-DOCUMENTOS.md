# HANDOFF — Oportunidades (con publicación) y Documentos
**Proyecto:** `inmobiliaria-system` · **Fecha:** 2026-11-08
**Objetivo:** que al cargar un inmueble en alquiler, el sistema deje **todo listo para publicar en Facebook** sin volver a escribir nada.

---

## 0 · Qué hay hoy (verificado en el repo)

| Pieza | Estado |
|---|---|
| `secciones` | ✅ Tiene `tipo_seccion`, `area_m2`, `habitaciones`, `banos`, `cocheras`, `precio_alquiler_referencial`, `estado` |
| `secciones_fotos` | ✅ Con `url_storage`, `descripcion`, `orden` |
| `propiedades_documentos` | ✅ Existe: `tipo`, `url_storage`, `descripcion` |
| `oportunidades_venta` | ⚠️ **Solo sirve para venta.** Etapas: `prospecto → visita_agendada → negociacion → separacion → firma_contrato → cerrado/perdido` |
| `pages/oportunidades.html` + `.js` | ⚠️ 147 + 222 líneas. Es un kanban de etapas y nada más |
| `pages/documentos.html` + `.js` | ⚠️ 80 + 130 líneas. Lista con filtro por categoría. **No sube archivos** |

### Los tres huecos reales
1. **No existe el flujo de alquiler.** La tabla se llama `oportunidades_venta` y sus etapas son de compraventa. Un alquiler no tiene "separación".
2. **No hay dónde guardar la publicación.** Ningún campo para título, descripción, estado del aviso ni enlaces publicados.
3. **Documentos no sube nada.** Solo lista lo que ya existe. No hay carga, ni vista previa, ni vínculo con la oportunidad.

---

## 1 · ETAPA 1 — Oportunidades que sirva para alquiler

### SQL
```sql
-- La tabla pasa a cubrir los dos negocios
alter table oportunidades_venta rename to oportunidades;

alter table oportunidades
  add column if not exists tipo text not null default 'venta'
    check (tipo in ('venta','alquiler'));

-- Las etapas dependen del tipo. Se valida en la app, no con CHECK,
-- para no tener que migrar el constraint cada vez que cambie el flujo.
alter table oportunidades drop constraint if exists oportunidades_venta_etapa_check;
```

**Etapas por tipo:**
| Venta | Alquiler |
|---|---|
| prospecto | prospecto |
| visita_agendada | visita_agendada |
| negociacion | negociacion |
| separacion | **evaluacion_inquilino** |
| firma_contrato | firma_contrato |
| cerrado / perdido | cerrado / perdido |

En alquiler, `evaluacion_inquilino` es donde se revisan documentos y aval — por eso el módulo de Documentos tiene que estar enganchado acá.

### UI
- Toggle **Venta / Alquiler** arriba del kanban. Filtra y cambia las etapas visibles.
- Al crear una oportunidad, elegir el tipo primero; el resto del formulario se adapta.
- **Respetar el diseño actual del sistema.** Mismos colores, misma tabla, mismos modales. No introducir un estilo nuevo.

---

## 2 · ETAPA 2 — Ficha de publicación (el corazón de este handoff)

### SQL
```sql
create table if not exists publicaciones (
  id                 uuid primary key default gen_random_uuid(),
  oportunidad_id     uuid not null references oportunidades(id) on delete cascade,
  seccion_id         uuid not null references secciones(id),

  -- Texto del aviso
  titulo             text,            -- máx 100 caracteres
  descripcion        text,
  precio             numeric(12,2),
  moneda             text not null default 'PEN',
  incluye_servicios  boolean not null default false,
  servicios_detalle  text,            -- "agua incluida, luz aparte"

  -- Características que pide Marketplace
  amoblado           boolean not null default false,
  piso               int,
  antiguedad_anios   int,
  mascotas           boolean,
  estacionamiento    boolean,
  disponible_desde   date,

  -- Ubicación: NUNCA la dirección exacta en el aviso
  distrito           text,
  referencia_zona    text,            -- "a 3 cuadras del óvalo de Huachipa"

  -- Requisitos al inquilino
  garantia_meses     numeric(4,1),
  adelanto_meses     numeric(4,1),
  requiere_aval      boolean not null default false,
  requisitos_notas   text,

  -- Control del aviso
  estado             text not null default 'borrador'
    check (estado in ('borrador','listo','publicado','pausado','cerrado')),
  publicado_en       jsonb not null default '[]'::jsonb,
  -- [{red:'facebook_marketplace', url:'...', fecha:'2026-11-08'}]

  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists idx_publicaciones_oportunidad on publicaciones(oportunidad_id);
create index if not exists idx_publicaciones_estado on publicaciones(estado);
```

RLS: igual que el resto del sistema (usuario autenticado del negocio).

### La pantalla — tab "Publicación" dentro del detalle de la oportunidad

Tres bloques, de arriba hacia abajo:

**Bloque 1 · Datos** — se autocompletan desde `secciones` (área, habitaciones, baños, cocheras, precio referencial) y quedan editables. Lo que el usuario llena a mano: amoblado, piso, servicios, requisitos, disponibilidad.

**Bloque 2 · Vista previa del aviso** — una caja de solo lectura con el texto armado, exactamente como se va a pegar:

```
🏠 [TIPO] en alquiler — [DISTRITO]
S/ [PRECIO] mensual [+ servicios incluidos]

▪ [HABITACIONES] dormitorios · [BANOS] baños · [AREA] m²
▪ Piso [PISO] · [amoblado / sin amoblar]
▪ [con / sin] estacionamiento
▪ [REFERENCIA_ZONA]

[DESCRIPCION]

Requisitos: [GARANTIA] mes(es) de garantía, [ADELANTO] de adelanto[, con aval]
Disponible desde: [FECHA]

📲 Informes y visitas: [WHATSAPP]
```

Dos botones:
- **📋 Copiar texto** — al portapapeles, listo para pegar en Marketplace.
- **📦 Descargar fotos** — un `.zip` con las fotos de `secciones_fotos` renombradas `01.jpg`, `02.jpg`… en el orden definido. **La portada es la foto con `orden = 0`.**

> Eso es la parte semiautomática: el sistema prepara, el usuario pega. **Facebook Marketplace no tiene API de publicación** — automatizarlo con un robot va contra sus términos y arriesga el bloqueo de la cuenta. Esto evita ese riesgo y aun así baja el trabajo de 20 minutos a 2.

**Bloque 3 · Dónde se publicó** — lista editable de `publicado_en`: red, enlace y fecha. Sirve para saber dónde hay que bajar el aviso cuando se alquile.

### Reglas de contenido
- **Título máximo 100 caracteres.** Contador visible.
- **Nunca la dirección exacta.** Solo distrito y referencia de zona. En el aviso público va el número de WhatsApp, no la dirección.
- Variar ligeramente la redacción entre avisos: Facebook penaliza texto duplicado idéntico.
- Si falta algún dato obligatorio (precio, distrito, al menos 3 fotos), el estado **no puede pasar a `listo`**.

---

## 3 · ETAPA 3 — Documentos que funcione de verdad

### SQL
```sql
alter table propiedades_documentos
  add column if not exists seccion_id     uuid references secciones(id) on delete cascade,
  add column if not exists oportunidad_id uuid references oportunidades(id) on delete cascade,
  add column if not exists persona_id     uuid references personas(id) on delete cascade,
  add column if not exists categoria      text,
  add column if not exists nombre_archivo text,
  add column if not exists mime           text,
  add column if not exists tamano_bytes   bigint,
  add column if not exists subido_por     uuid,
  add column if not exists created_at     timestamptz not null default now();
```

**Categorías** (catálogo editable, no texto libre):
`contrato` · `dni_inquilino` · `dni_propietario` · `partida_registral` · `hr_pu` · `recibo_servicio` · `comprobante_pago` · `inventario_entrega` · `foto_inmueble` · `otro`

### Lo que falta construir
1. **Subida real** a Supabase Storage, bucket **privado**, con arrastrar y soltar. Hoy no existe.
2. **Agrupación por categoría**, con el número de archivos en cada una y acordeones plegables.
3. **Vista previa** sin descargar: imágenes en línea, PDF en visor.
4. **Vínculo flexible:** un documento puede colgar de una propiedad, una sección, una oportunidad o una persona. Mostrar de qué cuelga.
5. **Acciones:** descargar, renombrar, cambiar categoría, eliminar con confirmación.
6. **Desde la oportunidad en alquiler**, un acceso directo a "Documentos del inquilino" filtrado por esa persona — que es lo que se revisa en la etapa `evaluacion_inquilino`.

> El bucket va **privado**. Un DNI o una partida registral no pueden quedar en una URL pública. Servirlos con URL firmada de vigencia corta.

---

## 4 · Diseño — qué respetar

- **Mismo estilo del sistema actual.** No introducir una paleta ni una tipografía nuevas.
- Los dos módulos nuevos usan los mismos componentes que ya existen: tablas, modales, chips de estado.
- **Densidad:** la vista previa del aviso sí necesita aire — es un bloque de lectura, no una tabla. Es la única excepción.
- Sin sobrecargar: nada de animaciones ni degradados. Lo que debe destacar es el botón "Copiar texto".

---

## 5 · Orden de trabajo

1. SQL: renombrar `oportunidades_venta`, agregar `tipo`, crear `publicaciones`, ampliar `propiedades_documentos`.
2. Kanban de oportunidades con toggle Venta/Alquiler.
3. Tab Publicación: datos + vista previa + copiar + zip de fotos.
4. Documentos: subida, categorías, vista previa, vínculos.
5. Enganchar Documentos dentro de la etapa `evaluacion_inquilino`.

## 6 · Criterio de terminado — con un inmueble real
- [ ] Cargar un inmueble real en alquiler y llegar a estado `listo` sin escribir nada dos veces.
- [ ] "Copiar texto" pega un aviso correcto en Marketplace.
- [ ] El zip trae las fotos numeradas y la portada es la primera.
- [ ] Subir el DNI de un inquilino y verlo en la categoría correcta, sin URL pública.
- [ ] Al marcar `publicado`, queda guardado el enlace y la fecha.

## 7 · Lo que NO hay que hacer
- **No** automatizar la publicación en Marketplace con un robot de navegador.
- **No** poner la dirección exacta en el texto del aviso.
- **No** dejar el bucket de documentos público.
- **No** cambiar el diseño del resto del sistema.
- **No** hacer `git push`.
