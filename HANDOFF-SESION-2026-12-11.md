# HANDOFF · Gestión Inmobiliaria · 2026-12-11

Continúa `HANDOFF-SESION-2026-12-10.md` (sus pendientes siguen vigentes salvo lo que se marca aquí).

## 1. Decisión de arquitectura: Genko e Inmobiliaria quedan SEPARADOS

Se evaluó fusionar la Inmobiliaria dentro del ERP Genko. Conclusión: **separados, enlazados desde Genko**, por ahora.

- **La cuota de Supabase ya no presiona.** La alerta del 24-dic es retroactiva (ciclo anterior: 5,773 GB de egress sobre 5 GB). El ciclo actual va en **1,054 / 5 GB (21%)** — el arreglo de las carpetas que cargaban todas las imágenes funcionó. No se bloquea nada y no hace falta upgrade ni mudarse de cuenta.
  **Pero el grace period ya se gastó:** una segunda vez sobre cuota restringe de inmediato, sin aviso, con 402 en cada request. El egress pasa a ser métrica a vigilar.
- **Modelos de tenancy incompatibles:** Genko usa `tenant_id` (207 apariciones); la Inmobiliaria no lo tiene en ninguna tabla.
- **PKs opuestos:** Genko 122 tablas con serial/int; Inmobiliaria 41 con uuid. Convertir arrastra FKs, 27 RPCs y los datos reales.
- **Los dominios no se cruzan:** ningún contrato de alquiler apunta a una cotización de hilos, así que una sola BD no aporta.

Cuando toque unificar: schema `inmo` dentro del proyecto de Genko (solo colisionan 2 nombres de tabla: `pagos` y `notificaciones`).

### Nomenclatura (barrido de las 190 tablas reales)
Ya es casi idéntica sin haberlo acordado: snake_case español, `created_at`/`updated_at`, FKs con sufijo `_id`, auditoría con `*_por`. Solo 5 columnas en inglés en total. **El estándar sirve hacia adelante, no retroactivo.**

### Idea pendiente de dimensionar
Luis quiere el patrón Odoo en la web de Genko: módulos fuera del sidebar (app launcher) y menú horizontal arriba, para ganar ancho en las tablas. Falta estimar; toca el shell de las 15 páginas de Genko.

## 2. Hecho en esta sesión

1. **Carpeta `Alquileres` normalizada** (fuera del repo, en `Inmuebles/Alquileres`): cada inmueble tiene ahora una subcarpeta `<nombre> fotos`, y todas están copiadas a `Fotos inmuebles/`. 67 fotos en 13 carpetas (5 vacías, a la espera de fotos). Los `Aval duplex Gustavo Cuentas*.jpeg` NO se movieron: son documentos, no fotos del inmueble.
2. **Formulario público** (`busco-inmueble.html` + `.js`):
   - Distrito pasó de texto libre a **buscador con lista en vivo** (ignora tildes, flechas + Enter, opción "➕ Usar «…»" si no está en la lista). Ahora es **obligatorio**.
   - "Zona o referencia" quedó como campo libre aparte.
   - **Resultados filtrados por distrito primero**: calzan → otras del distrito → y lo de otros distritos detrás de un botón.
   - Emoji 🏠 reemplazado por **placeholder SVG** por tipo (vivienda/comercio/oficina/terreno) con "Fotos próximamente". Es SVG en línea: no consume storage ni egress. Vista previa en `docs/placeholders-preview.png`.
   - Se quitó "(referencia)" del título de alquilados.
3. **`assets/js/lightbox.js` (nuevo)**: ampliar foto con clic, cerrar con clic afuera / ✕ / Esc, flechas entre fotos. Trae su propio CSS. Enganchado en el formulario público y en la galería del sistema (`seccion-fotos-ui.js`), que antes solo tenía miniaturas de 120px sin zoom.
4. **Bandeja de Interesados**: la tabla usaba `class="table"`, que **no existe en el CSS** — por eso salía amontonada a la izquierda. Ahora `data-table`. Se separó Distrito de Mudanza, se agregó filtro por distrito y se acomodaron Presupuesto y Personas.
5. **`assets/sql/42_migrations-distritos-publico.sql`** (CORRIDO por Luis): RPC `public_distritos()`, columna `distrito` en `interesados` + índice, relleno de fichas viejas y `public_registrar_interesado` actualizada.
6. **Fotos cargadas al sistema** (por Chrome, en las secciones que mapeaban sin ambigüedad). 42 fotos en la BD:
   | Sección | fotos |
   |---|---|
   | Ate / Inmo 3 - Depa 4to piso | 10 (ya estaban) |
   | Ate / Departamento 5to piso | 6 |
   | Gamarra / Depa 204 - 2do piso | 5 |
   | Polonia / Piso 1-2 (Duplex) | 16 (de 26; el anuncio público muestra 6) |
   | Polonia / Piso 5 | 2 ← **confirmar**: la carpeta dice "5TO PISO AZOTEA" pero la sección es un piso completo de 240m2 |
   | SJL2 / Lote 14 - Lavadero 2 | 3 |
7. **Rediseño de la app móvil al lenguaje visual de Genko**:
   - Paleta Genko en `src/ui.js` manteniendo los nombres de clave (`C.primary`, `C.mute`…) para no tocar las 10 pantallas: fondo `#F7F8FA`, superficie blanca, borde `#E3E6EA`, tinta `#0F1115`, color solo para estados.
   - Cabecera blanca con borde (antes barra azul oscuro redondeada), **Ionicons** en vez de emojis (con tabla de traducción emoji→ícono para no editar cada pantalla), radios y tipografía al tamaño de Genko.
   - **Barra de pestañas inferior** (`TabBar`): Inicio · Cobrar · Recibos · Contratos · Más. "Más" abre una hoja con Lecturas, Cálculo, Personas, Mantenimiento, Reportes y Ajustes.
   - `Home.js`: el hero azul pasó a dos tiles blancos tocables, y los avisos a bandas con ícono al estilo Genko.
   - Se agregó `@expo/vector-icons` a `package.json`.
   - Se conservó a propósito el toque grande y la escala de letra de Ajustes.
   - Respaldos: `src/ui.js.bak`, `App.js.bak`.

## 3. Verificaciones
- `node --check` OK en `busco-inmueble.js`, `interesados.js`, `lightbox.js`, `seccion-fotos-ui.js`.
- Los 12 archivos de `mobile-app` parsean con @babel/parser (JSX + ES modules).
- **NO verificado:** `npx expo export` del rediseño móvil (el entorno mató el `npm install` en segundo plano) — correrlo antes del build. Tampoco se probó en navegador el buscador de distritos ni el lightbox: **los cambios web aún no están en GitHub Pages** (falta push de Luis).

## 4. PENDIENTES
**A. Luis**
1. `git push` para publicar los cambios web, y luego probar el formulario con el buscador de distritos.
2. Confirmar las 2 carpetas de fotos que no mapean a ninguna sección:
   - `3er y 4to piso polonia fotos` (5) → ¿Depto 301, Depto 302 o Piso 4?
   - `depa 202 polonia fotos` (9) → en Polonia no existe una sección "202".
   Y revisar Polonia / Piso 5 (ver tabla arriba).
3. `npm install` + `eas build -p android --profile preview` para ver el rediseño en el celular.
4. Siguen vigentes los pendientes A1, A4 y A5 del handoff del 10-dic.

**B. Claude**
1. Unificar contratos Project Textil (pendiente B1 del 10-dic, sin empezar).
2. Interesado → Oportunidad con un clic, y aviso "calzan N interesados" al liberar una sección (ahora es viable: el distrito está normalizado).
3. Indicador de consumo de egress en el Home del ERP, para que la segunda vez no agarre desprevenido.
4. Dimensionar el app launcher estilo Odoo en Genko.
5. Siguen vigentes B4 a B7 del handoff del 10-dic.

---

## 5. Añadido el 2026-12-12

1. **Formulario de 4 pasos → 3.** Se fusionaron "Tus datos" y "¿Quiénes vivirán?" (ambos son sobre el hogar): **1 Tus datos** (nombre, edad, celular, personas, mascotas) · **2 ¿Qué buscas?** (tipo, uso, presupuesto) · **3 ¿Dónde y cuándo?** (distritos, zona, fecha, comentario). Menos fricción para un lead que llega de Facebook.
2. **Distritos multiselección.** El interesado elige varios (hasta 10); aparecen como fichas con ✕, Backspace quita el último, y la lista del buscador oculta los ya elegidos.
3. **Filtros re-editables en los resultados.** Una barra "Tu búsqueda" con los distritos como chips tocables: al prender/apagar uno, la lista se recalcula en el momento (no se puede quedar en cero). El tipo y el presupuesto se muestran como chips fijos.
4. **`assets/sql/43_migrations-interesados-multidistrito.sql`** (por correr): columna `distritos text[]` + índice GIN, backfill desde `distrito`, y `public_registrar_interesado` acepta la lista. `distrito` se mantiene con el primero para no romper las fichas viejas.
   El índice GIN es lo que después permitirá `where distritos @> array['Ate']` para el aviso "calzan N interesados" al liberar una sección.
5. **Eliminar interesado** en la bandeja: botón 🗑 por fila con confirmación. La columna Distrito ahora muestra los adicionales como "+ X · Y".
6. **`_publico-alquileres/` sincronizado** con estos cambios (index.html, app.js, lightbox.js, variables.css). Falta que Luis haga push al repo `alquileres`.

**Verificado:** `node --check` en los 3 JS; todos los IDs que busca el JS existen en el HTML; todas las clases CSS generadas tienen estilo; pasos y validaciones coherentes (3 y 3). **No probado en navegador** — el sitio en vivo todavía tiene la versión anterior.

## 6. DNIs en la ficha de persona y anexos condicionales (2026-12-12)

**Problema:** el contrato imprimía los títulos de anexo siempre, aunque no hubiera nada debajo
("ANEXOS DE DNIs:" seguido de vacío), y no había dónde adjuntar el DNI. Además la mayoría de
inquilinos manda el DNI en PDF, y el contrato solo sabe insertar imágenes.

1. **`assets/sql/44_migrations-dni-render.sql`** (por correr): `render_storage` y `orden` en
   `propiedades_documentos`, categoría `dni` en el catálogo, índice por (persona_id, categoria).
2. **`assets/js/pdf-a-imagen.js`** (nuevo): convierte un PDF a JPEG por página con pdf.js
   cargado desde CDN con import dinámico — solo se descarga si alguien sube un PDF.
   Máx 4 páginas, ancho 1400 px, fondo blanco (si no, los PDF sin fondo salen negros).
3. **`assets/js/persona-dni-ui.js`** (nuevo): sección "Documento de identidad" en la ficha de
   persona. Acepta foto o PDF; si es PDF guarda el original (respaldo legal) **y** la imagen
   renderizada, una fila por página. Arrastrar y soltar, miniaturas con zoom, quitar con
   confirmación. Exporta `imagenesDni(personaId)` para el contrato.
4. **`personas.html` / `personas.js`**: contenedor `#pe-dni` y montaje al abrir la ficha.
   En una persona nueva avisa que primero hay que guardarla.
5. **`contrato-modelo.js`**: un anexo se imprime **solo si tiene contenido** (`conteoAnexos`).
   Orden fijo: DNIs → Fotos del local → Recibos de abonos.
6. **`contrato-export.js`**: el bloque de imágenes ahora admite varios conjuntos
   (`imagenes: { dni, fotos, recibos }`); `fotos: [...]` sigue funcionando (lo usa préstamos).
7. **`contrato-ui.js`**: carga los DNIs de inquilino y aval desde sus fichas, y los vouchers de
   los pagos no anulados del contrato (`pagos.comprobante_url` / `foto_cobranza_url`, solo
   imágenes) para el anexo de recibos. La casilla "DNIs" muestra cuántos hay adjuntos.

**Verificado:** `node --check` en los 7 archivos; préstamos sigue compilando con la ruta vieja.
**No probado en navegador:** la conversión de PDF y la inserción del DNI en el contrato.

## 7. Cronograma de ingreso y filtro de mes (2026-12-12)

1. **Cuadro de cuotas de ingreso en el contrato** (`contrato-modelo.js`, función `cuadroCuotasIngreso`):
   tabla Mensualidad / Vencimiento / Renta / Garantía / Total, que llega **solo hasta que el pago
   se normaliza** ("3ª en adelante"), no las 12 cuotas. Aparece **únicamente** cuando la garantía
   va repartida en cuotas (`garantia.plan`); si se paga completa a la firma el monto nunca varía
   y la tabla no se imprime. Usa el bloque `table` que ya existía (lo usaba préstamos).
   Verificado contra Guerra Soriano: 1ª 15/12 → 3,625.00 · 2ª 15/01 → 2,175.00 · 3ª en adelante 1,450.00.
   El salto de mes respeta fin de mes (31 ene → 28/29 feb).

2. **Filtro de mes en el Dashboard** (`index.html`, `dashboard.js`, `supabase-data.js`):
   chips multiselección con el mes actual premarcado, que afectan **solo** la tarjeta de
   Cobranzas pendientes (las demás son conteos de ahora; se avisa en la barra).
   Se muestran los meses vencidos y hasta 2 adelante, máx. 12 chips; "Todos" ve el resto.

   **Hallazgo:** los S/ 586,826.24 que mostraba la tarjeta eran **289 cuotas repartidas en 39
   meses (feb-2025 → abr-2028)**, es decir toda la renta futura de los contratos vigentes, no
   deuda real. Diciembre 2026 son 17 cuotas / S/ 38,002.70, con solo 2 vencidas.

## 8. Servicios con suministro propio, mantenimiento y cuadro de pagos (2026-12-12)

1. **Imágenes de anexos más grandes** (`contrato-export.js`): 49% de ancho (antes 48% con tope de
   3.4in → ahora 4.2in) y **ancho completo cuando hay una sola**.
2. **Recorte de márgenes blancos al convertir PDF** (`pdf-a-imagen.js`, `recortarBlanco`): un DNI
   escaneado a A4 ocupaba un tercio de la hoja y en el contrato salía como estampilla rodeada de
   blanco. Ahora se detecta el recuadro con contenido (submuestreo, umbral 243) y se recorta con
   8 px de margen. Si la página es casi toda contenido o está en blanco, se deja igual.
3. **Columna en negrita en tablas** (`boldCol`) + **alineación izquierda** (`align: 'l'`), en
   vista previa, PDF y Word. Aplicado a "Total a pagar" del cuadro de ingreso.
4. **Servicio con suministro propio** (modo `propio` + campo `suministro`): cláusula que indica
   que EL INQUILINO paga directo a la empresa prestadora, lo mantiene al día, entrega constancia
   si se le pide, y asume corte y reconexión.
5. **Mantenimiento mensual** (`mantenimiento: { incluir, monto, concepto }`): bloque propio en la
   pestaña Condiciones, cláusula propia, y se menciona en "la renta no incluye…".
   La cláusula pasó a llamarse **PAGO DE SERVICIOS Y MANTENIMIENTO**.
6. **Cuadro resumen de pagos mensuales** (`cuadroPagosMensuales`) al final de esa cláusula:
   Concepto / Cómo se calcula / Importe, con **Total fijo mensual** al pie. Los conceptos
   variables (medidor interno) y los de pago directo se marcan como tales y **no** entran en el
   total fijo — sumar un estimado ahí genera reclamos. No se imprime si hay menos de 2 conceptos.

**Verificado:** `node --check` en los 7 archivos; simulación del cuadro con el caso real
(renta 1,450 + luz con suministro propio 9999911 + agua fija 40 + mantenimiento 40 = total fijo
1,530.00). **No probado en navegador:** el recorte de blancos y el render del cuadro.
