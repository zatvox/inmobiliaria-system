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

## 9. App móvil: adjuntar archivos + informe PDF de mantenimiento (2026-12-12)

**Bug corregido — no se podía adjuntar ningún archivo** (`mobile-app/src/foto.js`).
Síntomas: `Missing 'READ' permission for accessing the file` con la API nueva de expo-file-system,
y `java.io.IOException: … isn't readable` con la antigua. Los dos son el mismo problema.

**Diagnóstico equivocado la primera vez:** se atribuyó a URIs `content://` de Drive o Descargas y
se resolvió con una cascada de tres intentos (lectura directa → copiar a caché → leer base64 con
la API antigua). Siguió fallando, porque **los tres pasaban por expo-file-system**, que es la capa
que bloquea.

**Causa real:** expo-file-system solo permite leer dentro de la carpeta asignada al proyecto. En
Expo Go esa carpeta es `.../ExperienceData/<proyecto>/`, pero DocumentPicker deja su copia en la
caché COMPARTIDA de Expo Go (`/data/user/0/host.exp.exponent/cache/DocumentPicker/…`), que queda
fuera. No es un permiso de Android y no depende del origen del archivo: fallaba igual con un
`.jpeg` local ya copiado. En una build propia el paquete pasa a ser `com.luispaz.inmobiliaria` y
esa caché sí es de la app, así que ahí el problema no aparece — pero había que resolverlo para
poder seguir probando en Expo Go.

**Solución** (`mobile-app/src/leer-uri.js`, nuevo): `base64DesdeUri(uri)` con XMLHttpRequest +
FileReader. No consulta la capa de permisos de expo-file-system: va por el stack nativo y lee
igual `file://`, `content://` y `https://`, en Expo Go y en build propia. `foto.js` intenta primero
`new File(uri).bytes()` (más liviano, funciona en build propia) y cae a `base64DesdeUri`.
`api.js` ya aceptaba `bytes` o `base64`, así que la subida no cambió.
Afecta a los 6 FotoPicker del app (Cobrar, Lecturas, Mantenimiento ×2, Recibos ×2).
**No hace falta `npm install`.**

**Editar gastos y registros de bitácora** (`api.js` + `screens/Mantenimiento.js`):
`editarGasto(id, mantenimientoId, p)` y `editarEvento(…)`, con `resolverAdjunto()` decidiendo el
archivo final: `{existente}` lo deja igual, `null` borra el anterior, uno nuevo lo sube y borra el
anterior del Storage (acordado con Luis: no acumular archivos muertos, por el aviso de cuota).
Tocar la tarjeta ahora **edita** en vez de borrar — antes un toque sin querer iniciaba un borrado;
el eliminar quedó dentro de la hoja. `useAdjuntoGuardado(path)` precarga el adjunto existente con
URL firmada y lo marca `existente` para que abrir y guardar no duplique el archivo.

**Informe PDF de mantenimiento** (`mobile-app/src/mantenimiento-informe.js`, nuevo):
`informeMantenimientoHTML({m, gastos, eventos}, progreso)` arma cabecera (inmueble, sección,
estado, problema, equipo), total con aviso de cuánto es estimado, resumen por categoría, tabla de
gastos con comprobante, tabla de bitácora y galería de fotos. Botón "📄 Descargar informe PDF" en
la pantalla del trabajo (`screens/Mantenimiento.js`), reutilizando `exportarHtmlPDF` de
`reporte-export.js` (guarda en el celular y ofrece compartir).
Las fotos van **incrustadas en base64**, no por URL: el generador de PDF no espera a que termine
una descarga remota y el informe saldría con los recuadros vacíos. Tope de 8 fotos para que el
archivo se pueda enviar por WhatsApp; si alguna falla se omite y se avisa en el informe.

**Verificado:** los 25 archivos de `mobile-app/src` parsean (babel, jsx) y los 292 imports locales
resuelven contra exports reales; todos los paquetes importados están en `node_modules`.
**No verificado:** `expo export` — Metro no pasa de "Starting Metro Bundler" leyendo `node_modules`
a través de la carpeta montada, y además necesita borrar carpetas, que está bloqueado en esta
sesión. Desde la terminal propia de Luis no tiene esa limitación.
**Restos de esa prueba, para borrar a mano:** `mobile-app/dist/` (vacía) y `mobile-app/export.log`
(`dist/` ya estaba en .gitignore; se agregó `export.log`).

---

# SESIÓN 2026-12-17 — Control de recibos, tabs al topbar, portal público y login

SQL 43 y 44 ya corridos por Luis. **Pendientes de correr: 45, 46 y 47** (47 al final, ver abajo).

## 1. Control de recibos (`control-recibos.js`, `servicios.html`)
- **Filtro de mes** en el calendario de vencimientos: filtra por `fecha_vencimiento_recibo`,
  arranca en el mes actual y al limpiar los filtros se ven todos los meses (decisión de Luis:
  filtro estricto, no arrastre automático de vencidos). `barraFiltros` acepta `tipo:'month'`.
- **Adjuntar comprobante** al registrar el pago: cualquier tipo de archivo, tope 15 MB. Se sube
  ANTES de tocar la BD, para que un recibo no quede pagado apuntando a un archivo inexistente.
  Columna nueva `recibos_generales_servicio.comprobante_url` → **SQL 45**.
- **"¿Lo cobrado cubre los recibos?" se mudó a su propia pestaña** (`panel-cobertura`), con su
  propio selector de periodo (`periodoCob`). `barraFiltros` ahora elige a quién repintar según el
  grupo, porque las dos tablas ya no comparten pantalla.

## 2. Tabs en el topbar (7 módulos)
Los `.tabs` se movieron al espacio del `.topbar-title`, que se eliminó: el nombre del módulo ya se
sabe por el menú lateral. Afecta a cobranzas, contratos, gastos, inmuebles, oportunidades,
reportes y servicios. CSS nuevo en `styles.css` (scroll horizontal sin barra, `min-width:0` en el
bloque izquierdo o el scroll nunca se activa; en celular se oculta el nombre del usuario).
Las páginas sin pestañas (configuración, documentos, personas, index) **conservan su título**:
quitarlo dejaría el topbar vacío.

## 3. Portal público (`publico/`)
Un solo link con dos rutas, como pidió Luis:
- `publico/index.html` — elige "¿Buscas un inmueble?" o "¿Quieres alquilar tu inmueble?"
- `publico/busco-inmueble.html` — el form de interesados, traído del repo `alquileres`
- `publico/registra-tu-inmueble.html` + `assets/js/registra-inmueble.js` — **form de dueños nuevo**:
  3 pasos, solo 5 campos obligatorios (nombre, celular, distrito, tipo, precio), el resto opcional.
  Sin datos sensibles: no pide DNI ni cuentas. Las fotos se piden después por WhatsApp — un endpoint
  de subida abierto al público sería un problema con la cuota de Storage ya avisada.
  Al terminar NO ve los disponibles (son de otros dueños): solo el historial de alquilados y el
  aviso de revisión en 24 h.
- `pages/busco-inmueble.html` quedó como **redirección** (no se borró): su link ya se compartió con
  decenas de personas por WhatsApp y Messenger.
- **SQL 46**: tabla `propietarios_leads` + RPC `public_registrar_propietario` (SECURITY DEFINER,
  honeypot y 1 ficha por celular cada 2 min, igual que interesados).
- **Pestaña "Propietarios"** en la pantalla Interesados (`assets/js/propietarios.js`): lista, busca,
  filtra por estado, cambia estado y elimina. Sin esto el formulario guardaba datos invisibles.

## 4. Login (`pages/login.html`, `auth.js`, `config.js`)
Pantalla rehecha: contraseña + enlace de acceso + olvidé mi contraseña + definir contraseña nueva.
**Sin registro**: el sistema es de uso privado de Luis. En su lugar, un pie que enlaza a
`https://zatvox.github.io/qr-personal-web/pages/perfil.html?u=luis-paz`.
`auth.js` suma `requestPasswordReset`, `updatePassword` y `onPasswordRecovery` (el token de
recuperación viaja en el hash y la librería lo consume antes de que la página pueda leerlo: el
evento `PASSWORD_RECOVERY` es la única forma fiable de detectarlo).

### App móvil: login obligatorio
Al cerrar `anon` la app **moriría**, porque hablaba con Supabase solo con la clave pública.
`mobile-app/src/api.js` ahora persiste la sesión en AsyncStorage y expone `iniciarSesion`,
`cerrarSesion`, `sesionActual` y `alCambiarSesion`. `App.js` muestra
`src/screens/Login.js` mientras no haya sesión. `Field` acepta `secureTextEntry`.

### SQL 47 — cerrar el acceso anónimo
Recorre TODAS las tablas de `public` en bucle (no una lista escrita a mano: una tabla olvidada
quedaría abierta a internet), borra las políticas `dev_anon_all`, crea `auth_all` para
`authenticated` y revoca los GRANT de `anon`. Los RPC `public_*` siguen con GRANT porque son
SECURITY DEFINER: son la única puerta de los formularios. La política de fotos del SQL 41 no se
toca (acota la lectura anónima a secciones disponibles/en_alquiler/alquilado).

**ORDEN DE ACTIVACIÓN** (documentado también en `config.js`, hacerlo al revés deja a Luis fuera):
1. Crear el usuario en Supabase → Authentication → Users
2. `insert into usuarios_roles (...) values ('<uuid>', 'administrador', 'Luis Paz');`
3. Agregar la URL de login.html a Redirect URLs
4. `AUTH_ENABLED = true` en config.js y subir
5. Probar que se entra
6. **Recién ahí** correr el SQL 47

## Verificado
`node --check` en todo el JS web tocado; 28 archivos y 325 imports de la app móvil sin problemas;
`<div>` balanceados en las 17 páginas; IDs del form de dueños coinciden con su JS.
**No verificado en navegador** (requiere push): nada de esta sesión.

## Pendiente
- Repo `alquileres`: dejar una redirección a `publico/busco-inmueble.html` o seguirá sirviendo la
  copia vieja del formulario.
- Botón "Cerrar sesión" en Ajustes de la app móvil.
- Landing público (Luis lo dejó para más adelante).

## Revisión en Live Server (2026-12-17, antes del push)

Probado en `http://127.0.0.1:5500/` con los SQL 45 y 46 ya corridos.

**Funciona:**
- Tabs en el topbar (cobranzas 9, servicios 7, interesados 2) sin desbordes.
- Filtro de mes del calendario: con `2026-12` muestra 6 recibos, todos de diciembre
  (S/ 3,742.70); al limpiar filtros pasa a 40 filas repartidas en jul–dic. Es el
  comportamiento que pidió Luis (estricto por defecto, todo al limpiar).
- Pestaña "¿Cubre los recibos?" con su propio periodo: 17 filas, tarjetas calculando
  (82 % cubierto, falta S/ 409.12). La tabla ya no está en Control.
- Modal de pago con el campo de archivo sin restricción de tipo (`accept` vacío).
- Portal público: selector de dos rutas, form de dueños con validaciones por paso y 43
  distritos; al enviar muestra el aviso de 24 h y SOLO el historial de alquilados.
- `pages/busco-inmueble.html` redirige a `publico/busco-inmueble.html`.
- `usuarios_roles` ya tiene fila para `luis.paz.vilca@gmail.com` (a4aa0db3-…) como
  administrador: el paso 2 de la activación del login ya está hecho.

**Dos cosas corregidas en la revisión:**
1. El aviso de modo desarrollo se posicionaba en `top:12px` y tapaba las pestañas recién
   movidas al topbar. Ahora va debajo del topbar (`main.js`).
2. **SQL 48 (nuevo, hay que correrlo):** `propietarios_leads` quedó con política solo
   para `authenticated`, previendo el SQL 47. Pero con AUTH_ENABLED en false el sistema
   entra como `anon`: los registros SE GUARDAN (el RPC es SECURITY DEFINER y no pasa por
   RLS) pero la pestaña Propietarios los ve vacíos. Se comprobó llamando dos veces al RPC
   con el mismo celular: devolvió el mismo id, o sea la fila existe. El SQL 48 agrega la
   `dev_anon_all` temporal que el SQL 47 borra sola.

**Dato de prueba a borrar:** quedó al menos una ficha "PRUEBA Claude Borrar" (celular
999000111, id d3624eb0-002a-445f-b5ba-fe263c0c19fc). Tras correr el SQL 48 aparece en la
pestaña Propietarios y se borra con el botón 🗑️ de su fila.

**No probado:** app móvil (necesita Expo), login real (necesita AUTH_ENABLED=true).

## Landing público (2026-12-17)

Estructura final de `publico/`:
- `index.html` — **landing** (nuevo)
- `registro.html` — el selector de dos rutas (antes era index.html)
- `busco-inmueble.html` · `registra-tu-inmueble.html` — los dos formularios

**URL del login:** `pages/login.html`. Para Redirect URLs de Supabase hay que cargar
`http://127.0.0.1:5500/inmobiliaria-system/pages/login.html` y
`https://zatvox.github.io/inmobiliaria-system/pages/login.html`.

**Diseño:** tipografía Fraunces (display, serif cálido afín al rubro) + Inter (texto), sobre
navy `#132B45` y latón `#C9922F`, que es la paleta que ya usaban los formularios. Animaciones
tomadas de qr-personal-web: barra de progreso de lectura, aparición al hacer scroll con
IntersectionObserver (se desconecta por elemento una vez visto) y elevación en hover. Respeta
`prefers-reduced-motion`.

**Copy:** patrón de la landing de Genko — dolor numerado con la frase clave en color, una línea
gris que remata, chip con la consecuencia, y un cierre que absuelve al lector y culpa al método
("Nada de esto pasa porque tu inmueble sea malo. Pasa porque estás buscando a ciegas"). Un
conmutador parte la sección en dos públicos: "Tengo un inmueble" y "Busco un inmueble", para que
cada quien lea solo su propio dolor. Más corto que la de Genko, como pidió Luis.

**WhatsApp 970 741 197** en 6 puntos, siempre en texto chico y después de un argumento, nunca
compitiendo con el CTA principal.

**Pie:** aviso de protección de datos citando la Ley N° 29733 y su reglamento vigente,
**D.S. N° 016-2024-JUS** (verificado: publicado el 30-nov-2024, reemplaza al 003-2013-JUS),
derechos ARCO por WhatsApp, aclaración de que el sitio no cobra ni pide adelantos, y la caja con
el enlace a la web personal de desarrollador.

**Verificado en navegador:** conmutador, animaciones sin elementos trabados, 14 enlaces
correctos, Fraunces cargando, sin desbordes a 768px. El nav se desbordaba a 390px: se corrigió
ocultando "Ingresar" (sigue en el pie) y el subtítulo del logo bajo 560px.

### Rediseño del landing (2026-12-17, segunda vuelta)

Luis lo vio "aburrido", con ancho desaprovechado y textos sueltos muy chicos.

- **Hero a sangre** con foto de fondo y velo en degradado (el patrón del rubro:
  HomeLight, Compass). Titular hasta 4.4rem, zoom lento de 22 s. La foto va en
  `assets/img/hero.jpg`; **si no existe, un respaldo dibujado con degradados sostiene la
  portada**, así nunca se ve rota.
- **Barra de prueba flotante** (+14 colocados · 5 distritos · S/ 0) montada sobre el borde del
  hero. Resuelve dos cosas a la vez: aprovecha el aire que sobraba abajo y amarra la portada con
  la sección siguiente. Va DENTRO de la sección oscura; como sección propia dejaba una franja
  blanca del body a los lados.
- **Encabezados a dos columnas** (titular izquierda, bajada derecha): antes sobraba media
  pantalla en blanco en cada sección.
- **Sección de zonas** con chips de distrito; los cinco principales en latón, el resto en
  contorno. En navy un chip navy era invisible.
- **Escala tipográfica subida**: base 17px, cuerpo de dolores 1.02rem, chips .82rem, pasos
  1.3rem, pie .96rem. Ancho del contenedor 1120 → 1240px.
- `pages/login.html` ahora tiene "‹ Volver al inicio" → `../publico/`.

**Sobre la foto del hero:** se recomendó dúplex / casa de dos pisos de urbanización, NO casa de
lujo. El inventario real son departamentos de S/ 1,200–2,500 en Ate, SJL y Huachipa: una portada
que promete otra cosa espanta al dueño ("esto no es para mí") y al interesado ("no me alcanza").
`assets/img/LEEME.md` tiene el formato y de dónde bajarla (Unsplash / Pexels, licencia libre para
uso comercial). **No se descargó ninguna imagen**: no se puede verificar la licencia de una foto
sacada de la web y es justo el tipo de reclamo que no conviene en una página que se va a
publicitar.

**Verificado:** sin desbordes horizontales, 66/66 divs y 6/6 sections balanceados, 7 enlaces de
WhatsApp, 3 CTA a registro.html, login sin botón de registro y con el enlace de vuelta.

### Carrusel del hero, ojito del login y verificación previa al SQL 47 (2026-12-17)

**Ojito para ver la contraseña** en los 3 campos de `pages/login.html` (ingresar, contraseña
nueva y repetirla). Alterna `password`/`text`, cambia el icono y el `aria-label`.

**Carrusel de fondo del hero**: capas superpuestas con fundida de 1,6 s cada 6,5 s. El script
**precarga** `hero-1.jpg` … `hero-4.jpg` y arma el carrusel solo con las que existan — una foto
faltante se descarta sola y no deja hueco negro. Con una sola queda fija; sin ninguna, se ve el
respaldo de degradados. Sin flechas ni puntos a propósito: es ambiente, no navegación, y unos
controles competirían con el CTA. Respeta `prefers-reduced-motion`.

**Imágenes rechazadas:** de las 6 que mandó Luis, dos traían **marca de agua de Shutterstock**
(IDs 2364840359 y 2250629513) — son vistas previas sin pagar, no se pueden usar. Otras dos no son
Lima (casa europea en otoño, brownstones de Nueva York), lo que contradice el objetivo de que el
limeño se reconozca. Las dos restantes sí parecen Lima pero son de origen desconocido.
`assets/img/LEEME.md` quedó con la lista explícita de lo que no se puede usar.

**Verificación previa al SQL 47** (con AUTH_ENABLED ya en true y el 48 corrido):
- Sesión de Luis: rol del JWT = `authenticated`, lectura correcta en propiedades (5), cuotas
  (585), contratos_alquiler (16), interesados (10), usuarios_roles (1), propietarios_leads (0).
- Con un cliente **sin sesión** (visitante real): los RPC `public_*` responden (14 inmuebles,
  43 distritos) y las URL firmadas de fotos funcionan. Ninguna de esas dos cosas la toca el 47.
- **El hueco está abierto hoy:** ese mismo cliente anónimo leyó `cuotas` y devolvió filas.
  Cualquiera con la clave pública puede leer las cobranzas. Eso es lo que cierra el 47.

**Conclusión: el 47 se puede correr.** Lo único que se cae es la app móvil si su login no
funciona, así que conviene probarlo antes (`npx expo start` → iniciar sesión → llegar a Inicio).
Esa prueba es válida incluso antes del 47, porque App.js ya bloquea el paso sin sesión.
Si algo saliera mal, se revierte corriendo `assets/sql/dev-open-access.sql`.

---

# SESIÓN 2026-12-19 — Cierre de pendientes

SQL 47, 48 y 49 corridos; push hecho; el repo `alquileres` se abandona (Luis: el link viejo se
pierde y no vale la pena migrarlo recién empezando).

## Cerrado

1. **Ojito de contraseña en la app móvil** (`ui.js`): `Field` acepta `secureTextEntry` y dibuja el
   botón que alterna. Antes solo lo tenía la web.
2. **Cerrar sesión en Ajustes del móvil**: muestra el correo de la sesión y un botón con
   confirmación. App.js detecta el cambio y vuelve solo al login.
3. **Contador dinámico en el landing**: el "+14" sale de `public_inmuebles_alquiler()` en vez de
   estar escrito a mano. Si la consulta falla queda el número del HTML como respaldo.
4. **`assets/js/calce.js` (nuevo)**: cruza interesados con secciones por distrito (sin acentos ni
   mayúsculas, con coincidencia parcial) y presupuesto con 12 % de margen — nadie descarta un
   inmueble por S/ 50. Devuelve el MOTIVO del calce, no solo que calza: es lo que permite escribir
   un mensaje con sentido en vez de uno genérico.
5. **Interesado → Oportunidad** (botón por fila en Interesados): crea la persona con rol inquilino,
   propone primero las secciones que calzan, deja anotar contra una ocupada "en espera" (hoy las 14
   lo están, así que sin esto el botón no servía), prellena las notas con lo que el interesado
   declaró y pasa su estado a `contactado`.
6. **Alerta de calce en el tablero**: cuántos interesados calzan con cada inmueble libre, ordenado
   por cantidad. No aparece si no hay secciones libres, que es el caso ahora mismo.
7. **Estado "en mantenimiento"** (**SQL 50, falta correr**): el inmueble desocupado que todavía no
   se puede ofrecer. Antes había que elegir entre 'disponible' (se ofrece sin estar listo) o
   'inactivo' (desaparece de los tableros). Badge ámbar.
8. **Orden y ancho de columnas de Reportes persistentes** en localStorage. La clave incluye los
   títulos de las columnas, así que si el reporte cambia de estructura la preferencia vieja deja de
   aplicar sola.
9. **Editar gastos de mantenimiento desde el móvil**: ya estaba desde el 12-dic.

## Verificado en navegador
- Lógica de calce: 8 de 10 interesados calzarían con un depa de S/ 1,300 en Ate, con motivos
  correctos (dentro de presupuesto / tiene mascotas / fecha de mudanza).
- Modal de oportunidad: título, aviso correcto para el caso sin inmuebles libres, 14 opciones
  agrupadas y notas prellenadas. Se cerró sin crear nada.
- La alerta del tablero no se pinta porque hay 0 secciones libres (14 alquiladas, 2 inactivas).

## Hallazgo
`interesados` tiene dos fichas de la misma persona: "Manuel Ramirez Portelo" y "Manuel Ramírez
Portelo" (difieren solo en la tilde). Conviene borrar una.

---

# SESIÓN 2026-12-24 — Cierre autónomo

Luis se fue y pidió terminar sin consultarle. **Su sesión del sistema expiró**, así que no se pudo
probar nada detrás del login (no se escriben credenciales). Lo público sí se probó entero.

## Cerrado y probado
1. **Renovación ya no recobra la garantía** (`contratos.js` + `contrato-modelo.js`).
   `prellenarDesdeAnterior` copiaba `datos_contrato` entero, incluido el plan de cuotas de la
   garantía: el contrato nuevo le pedía al inquilino pagarla otra vez. Ahora se conserva el MONTO
   (hay que decir cuánto está retenido), se limpian plan y abonos, y se marca
   `garantia.yaEntregada`. El contrato redacta: *"…la cual EL INQUILINO entregó en su oportunidad
   en virtud del contrato anterior y se mantiene retenida por EL PROPIETARIO…, sin que corresponda
   nuevo desembolso"*. Avisa con un toast si había plan, por si quiere cobrar una ampliación.

2. **Carpetas de fotos resueltas** (era una pregunta abierta):
   - `3ER Y 4TO PISO` es **UNA unidad dúplex** que ocupa ambos pisos (por eso la carpeta se llama
     "3er y 4to"), no dos departamentos. Sus 5 fotos van a la sección que ya existe.
   - `DEPA 202 2do piso Antonio` es un depa real con inquilino y **no tenía sección**. → **SQL 51**
     la crea en estado `alquilado`, sin precio inventado (un número falso ensucia reportes y calce).
   - 4 carpetas están vacías: `depa 201`, `duplex ate`, `la moneda`, `lavadero 1` y `lavadero 3`.

3. **`docs/perfil-whatsapp-business.md`**: nombre, descripción, horario, bienvenida, ausencia y 4
   respuestas rápidas, listos para copiar. Enfoque dual con lo inmobiliario primero, que es lo que
   busca el 90 % de quien escribe a ese número.

## Probado en Live Server (público, como visitante anónimo)
- **Landing**: contador +14 confirmado que viene del RPC y no del HTML (se forzó a "XX" y lo
  repintó); 7 enlaces de WhatsApp, 3 CTA, sin desbordes.
- **Form de interesados completo**: 3 pasos, validaciones por paso, buscador de distritos,
  envío correcto y pantalla final honesta ("por ahora no tenemos disponibles") con los 14
  alquilados y los chips de filtro.
- **Form de dueños completo**: 3 pasos, chips, envío confirmado.
- **El cierre de anon funciona**: `propietarios_leads` devuelve 42501 (insufficient_privilege) a un
  cliente sin sesión, mientras los 5 RPC `public_*` siguen respondiendo.

**Nota de método:** Live Server recarga la pestaña ante cualquier cambio de archivo, lo que a mitad
de prueba parecía un bug de "formulario que se resetea solo". No lo era. Conviene no editar
archivos mientras se prueba a mano.

## Validación
44 archivos JS del front compilan, 523 imports resuelven contra exports reales, 17 páginas con
`<div>` balanceados, 28 archivos de la app móvil sin errores.

## Datos de prueba a borrar
- Interesado **"PRUEBA Claude 24dic"** (celular 988777666)
- Propietario **"PRUEBA Dueno Claude"** (celular 977666555)
- Propietario **"PRUEBA Claude Borrar"** (celular 999000111), del 17-dic, si sigue ahí

---

# SESIÓN 2026-12-28 — App móvil: filtros y barra configurable

**SQL 50 confirmado aplicado** (el check de `secciones.estado` ya incluye `en_mantenimiento`).
**SQL 51 borrado**: Luis aclaró que el "Depa 202 de Antonio" es en realidad el 301 — como el 1er y
2do piso son un dúplex, los departamentos que siguen son del 3er piso. Las secciones ya estaban
completas, así que no hacía falta crear nada.

## Hecho

1. **Filtro por tipo de servicio en Recibos generales** (`screens/Recibos.js`), como en Cobrar.
   Los tipos salen de los recibos cargados, no de una lista fija: si mañana aparece Internet o Gas,
   el filtro lo muestra solo. **No se dibuja si hay un solo tipo** — filtrar por "todo lo que hay"
   no sirve de nada. Se agregó también el conteo y el total de lo que queda a la vista, y el
   mensaje de vacío distingue "no hay recibos" de "el filtro no te deja verlos".

2. **Barra inferior configurable** (`settings.js`, `App.js`, `screens/Ajustes.js`).
   - `PANTALLAS_MENU` es ahora el catálogo único de las 10 pantallas, con icono, etiqueta larga,
     etiqueta corta para la barra y descripción. Vive en `settings.js` porque App.js y Ajustes lo
     necesitan: duplicado, agregar una pantalla obligaría a acordarse de tocar dos lados.
   - La barra se arma desde `ajustes.tabs`; lo que no esté ahí cae en "Más" automáticamente.
   - Ajustes → **"Barra de abajo"**: lista con casilla por pantalla. Tope de **4** (con "Más" son 5,
     que es lo que entra sin que las etiquetas se partan) y mínimo de **2**. Las opciones que
     romperían esos límites salen atenuadas y no responden, en vez de fallar en silencio.
   - El orden de la barra sigue el del catálogo, así no salta de posición al marcar.
   - `sanearTabs()` descarta pantallas que ya no existan y respeta el tope, por si el ajuste viene
     de una versión vieja.
   - Si se saca de la barra la pestaña en la que estabas, cae a la primera en vez de quedar sin
     ninguna marcada.

3. **El aviso rojo de Expo Go que quedaba pegado** (`screens/Login.js`): una contraseña errada es un
   caso esperado, no una falla del programa, pero `console.error` levanta el LogBox de Expo Go y se
   queda encima de la app aunque ya hayas entrado — que es el `AuthApiError: Invalid login
   credentials` de la captura. Ahora ese caso usa `console.warn`; los errores de verdad (red, etc.)
   siguen con `console.error`.

## Validación
28 archivos de la app móvil compilan, 333 imports resuelven contra exports reales. La lógica del
selector se probó en seco: quitar Contratos y poner Lecturas deja
`Inicio, Cobrar, Recibos, Lecturas`; intentar una quinta se bloquea; bajar de 2 se bloquea.
**No probado en el celular** (requiere `npx expo start` y el teléfono).

## Cuentas sin medidor ya no bloquean la cobranza (2026-12-28)

**Caso:** Luis creó la cuenta LT07 en Santa Rosa - SJL2 solo para controlar el pago del recibo
general. Como ninguna sección tiene medidor apuntándole, el paso 3 decía *"Falta calcular 1 cuenta
de este periodo"* y no dejaba generar la cobranza de Lt14 y Lt15, que sí estaban listas.

**Arreglo** (`assets/js/servicios.js`): se traen los medidores de la propiedad y se marca como
"no reparte" toda cuenta a la que ningún medidor apunta. Esas cuentas:
- muestran el distintivo **"Solo control de pago"** en vez del botón Calcular, explicando por qué;
- **no entran** en el conteo de cuentas pendientes ni frenan el paso 3;
- se listan en el paso 3 por nombre: *"No se reparten N cuentas (LT07): sin medidores asignados…"*.

Se detecta solo, sin un campo extra que haya que acordarse de marcar. Y se nombra en voz alta a
propósito: si en realidad faltaba asignar un medidor, conviene enterarse ahí y no cuando el
inquilino reclame.

**Verificado en seco** con el caso de la captura (Lt14 y Lt15 calculadas, LT07 sin medidores):
faltan 0 → se puede generar. Antes: faltan 1 → bloqueado. **No probado en navegador**: la sesión
del sistema estaba vencida y no se escriben credenciales.

### Mismo arreglo en la app móvil (2026-12-28)

En `Calcular cuotas` la cuenta LT07 salía con "S/ 0.00 a cobrar" y un botón verde de confirmar que
no hacía nada: abría el aviso *"Sin datos: no hay lecturas ni montos para calcular"*. Y además
frenaba el paso 4 con *"Primero confirma el cálculo de todas las cuentas"*.

- `src/calculo.js`: cada cuenta gana `soloControl` (sin detalle y sin ninguna fila válida, o sea
  nada que repartir). `todasCalculadas` las ignora, y se expone `cuentasSoloControl` para el aviso.
- `src/screens/Calculo.js`: esas cuentas muestran **Pill "Solo control de pago"** y una explicación,
  **sin botón verde y sin la línea de "Total a cobrar"** — un total de S/ 0.00 ahí solo confundía.
  El paso 4 se habilita y nombra lo que dejó fuera: *"No se reparte 1 cuenta (LT07): sin medidores
  asignados."*

**Verificado en seco** con el caso real: Lt14 y Lt15 → botón Deshacer; LT07 → Pill sin botón;
paso 4 habilitado. Antes: `todasCalculadas = false` → bloqueado.

### SQL 52 — la validación del servidor era el bloqueo de fondo

Después de arreglar web y móvil, el aviso seguía saliendo al confirmar:
*"✕ Faltan 1 cuenta(s) por calcular antes de generar la cobranza de este periodo."*

La validación vive en la función de Postgres `generar_cobranzas_servicio` (SQL 21), que exigía un
cálculo guardado por CADA recibo del periodo. **Web y app móvil llaman esa misma función**, por eso
el error aparecía en los dos: un solo SQL arregla ambos.

`52_cuentas-sin-medidor-no-frenan-cobranza.sql` cuenta aparte los recibos *que hay que calcular*
(los de cuenta única, o los de una cuenta con al menos un medidor activo) y valida contra ese
número. Mismo criterio que el front, detectado solo, sin campo nuevo que marcar.

También mejora el caso límite en que NINGUNA cuenta tiene medidores: antes habría dicho "faltan N
cuentas por calcular", mandando a calcular algo imposible; ahora dice que hay que asignar medidores.

**Verificado:** el diff contra la versión del SQL 21 son 27 líneas, todas del bloque de conteo más
la condición cambiada; el resto del cuerpo va idéntico. Estructura revisada: 1 `create or replace`,
2 delimitadores `$$`, la variable declarada y usada, y ya no queda rastro de la comparación vieja.

### Subfiltro de tipo de servicio en Cobrar (app móvil, 2026-12-28)

El tipo de servicio solo existía embebido en el texto del detalle (`"Luz · Ate - Amsterdam 280"`),
así que no se podía filtrar. `api.js` ahora lo expone como campo propio (`servicio`) en cada cuota.

**Dónde se ubicó** (ajustado tras probarlo): se ve en **"Todo" y en "Servicios"**, para poder
saltar directo a Luz desde la vista general sin pasar por Servicios primero. En Alquiler, Garantías
y Préstamos no aplica, así que ahí no se dibuja. Tampoco si hay un solo tipo de servicio.

**Elegir un servicio concreto marca "Servicios" arriba automáticamente**: así la vista y los chips
dicen lo mismo, en vez de quedar en "Todo" mostrando solo luz. Volver a "Todos los servicios" no
toca el chip de arriba.

Al salir de "Servicios" el subfiltro vuelve a "Todos": si no, un filtro escondido seguiría
recortando la lista sin que se vea por qué. El mensaje de vacío también distingue "no hay cuotas"
de "el subfiltro no te deja verlas".

### SQL 52 — limpiar la lista de tipos de servicio (2026-12-28)

En "Registrar recibo" sobraban: **"Internet / WiFi"** (duplicado de "Internet / Wifi", cambia una
sola letra), **"Teléfono Fijo"** y **"Telefonía"**. Quedan Luz, Agua, Gas, Internet / Wifi,
Línea Celular y Cable / TV.

**No es un DELETE a secas.** `tipos_servicio` está referenciada por 5 tablas: `medidores`,
`recibos_generales_servicio`, `calculo_servicios_periodo`, `cuentas_servicio` y
`contratos_alquiler_servicios_fijos`. Borrar un tipo con un recibo de hace meses falla por llave
foránea, o dejaría ese recibo huérfano. Por eso:

- sin nada asociado → **se borra**;
- con algo asociado → **se desactiva** (`activo = false`).

Desactivado desaparece igual de la lista: web y móvil consultan con `.eq('activo', true)`. Y el
historial queda intacto.

Del par repetido se conserva **el que tenga datos** (se cuentan los registros de las 5 tablas); si
empatan en cero, queda el de menor `orden`.

El script trae un **paso 1 de solo lectura** para ver qué tiene cada tipo antes de tocar nada, y un
paso 3 que muestra la lista final. Los `raise notice` dicen cuál se borró y cuál se desactivó.

---

# SESIÓN 2026-12-28 (tarde) — Portada con fotos

## Servicios limpios (SQL 52 corrido)

La lista quedó en seis: Luz · Agua · Gas · Internet / Wifi · Línea Celular ·
Cable / TV. Se fueron el Internet/WiFi repetido y Teléfono Fijo; Telefonía quedó
desactivada. Luis lo commiteó como `23688fc`.

## Restos de prueba borrados

`mobile-app/dist/` y `mobile-app/export.log` eran de un intento mío de
`expo export` del 17-dic. Borrados con permiso de Luis.

**Siguen vivas** tres fichas de prueba en la base, que necesitan sesión iniciada:
interesado "PRUEBA Claude 24dic" (988777666) y propietarios "PRUEBA Dueno Claude"
(977666555) y "PRUEBA Claude Borrar" (999000111). La sesión de Luis venció y no
se teclean credenciales, así que quedan para cuando él entre.

## El carrusel no se veía

Luis subió cinco fotos y no aparecían. La causa no era el código del ciclo sino
la extensión: el script pedía `hero-1.jpg … hero-4.jpg` y los archivos eran
`.png`. Ninguno cargaba, el filtro los descartaba a todos y la portada se
quedaba con el degradado de respaldo — que es justo lo que ese filtro existe
para evitar, así que no se veía roto, solo vacío.

Ahora cada ranura prueba `jpg`, `jpeg`, `png`, `webp` y se queda con la primera
que exista, de modo que cambiar un PNG por un JPG no toca el código. Las ranuras
se resuelven **en orden y se corta en la primera vacía**: con cinco fotos la
página pide nueve archivos en vez de diecisiete. El precio es que hay que
numerarlas seguidas; está avisado en `assets/img/LEEME.md`.

## El ciclo que pidió Luis

Las fotos pasan de una en una (6.5 s cada una, fundido de 2.2 s, zoom lento que
se reinicia en cada pasada). Al terminar la vuelta se apagan **todas** y queda
solo el azul acero del CSS 10 s; después vuelve a arrancar. Con cinco fotos el
ciclo entero dura 44.7 s.

La capa entrante sube de `z-index` y la saliente se apaga recién cuando el
fundido terminó. Si se apagaran a la vez se asomaría el fondo entre foto y foto,
que es exactamente el parpadeo que el descanso de 10 s busca que se note *una*
vez por vuelta y no cinco.

**Verificado en Live Server:** las cinco capas se crean con los cinco archivos,
la transición mide 2.2 s, y apagando las capas a mano se confirma que el
descanso deja la portada en azul acero limpio. El recorrido completo se simuló
con reloj falso: 0 / 6.5 / 13 / 19.5 / 26 s, apagado a los 32.5 s, reinicio a
los 44.7 s.

## Velo aclarado

El degradado sobre la foto iba de `.95` a `.38`. Con eso la foto casi no se
notaba: se pagaba el peso de cinco imágenes para no verlas. Bajado a `.88` →
`.24`. El titular sigue sobre azul muy oscuro y conserva su `text-shadow`.

## Peso: 4.07 MB → 524 KB

Las cinco fotos pesaban 4.07 MB. Eso es lo primero que carga la página y, en
datos móviles, son varios segundos de pantalla vacía antes de leer el titular.
Convertidas a JPEG progresivo (calidad 82, tope 1920 px de ancho): 524 KB, 87 %
menos.

Los PNG originales **no se borraron**: están en `assets/img/_originales-png/`,
carpeta añadida a `.gitignore` para que no viajen al repo. Luis decide si los
borra.

## Pendiente real: las fotos son miniaturas

Al convertirlas salieron los tamaños de origen, y ahí está el problema de fondo:

| archivo | tamaño | sirve |
|---|---|---|
| hero-1 | 395×258 | no, muy chica |
| hero-2 | 1200×800 | justo |
| hero-3 | 720×532 | no |
| hero-4 | 774×828 | no, y es casi cuadrada |
| hero-5 | 700×875 | no, y es vertical |

Son las miniaturas de la galería, no los originales. Estiradas a 1920 px se ven
blandas, y las dos verticales se recortan tanto que se pierde la casa. Se
confirmó forzando hero-5 en pantalla.

Para una portada hacen falta horizontales de 1600 px o más. Unsplash, Pexels y
Pixabay dan el original gratis con licencia comercial; hay que entrar a la foto
y descargar el tamaño grande, no guardar la imagen de la grilla.

Lo que mejor convierte igual son fotos propias de los inmuebles ya colocados:
una fachada real de Ate dice más que un render de stock, y la portada funciona
como filtro de a quién le sirve esto.

---

# SESIÓN 2026-12-30 — Por qué falló el primer build

## `package.json does not exist in .../build/mobile-app`

EAS Build no empaqueta la carpeta en la que uno está parado: usa **git** para
decidir qué sube. Y `mobile-app/` estaba en `.gitignore` desde que se creó, con
el comentario "se maneja aparte, no se sube a GitHub Pages".

Así que EAS resolvió bien el proyecto (`@zatvox/inmobiliaria-mobile`, id
`6c1261bf-…`), leyó que la app vive en el subdirectorio `mobile-app`, comprimió
4.1 MB del repo **web** y llegó al servidor con esa carpeta vacía. De ahí el
error: no es que el archivo no exista, es que nunca viajó.

## Lo que se corrigió

`mobile-app/` salió del `.gitignore` de la raíz. Entra al repo con **46
archivos y 1.4 MB**: el `.gitignore` interno de la app ya excluye
`node_modules` (360 MB), `.expo`, `dist` y `export.log`, y se le sumó `*.bak`.

El efecto secundario es el que más importa: **la app móvil nunca tuvo control de
versiones**. Tres semanas de trabajo existían en una sola copia, en una sola
máquina. Ahora tiene historial y respaldo.

Se revisó antes que no hubiera nada sensible que publicar: no hay `.env`, ni
keystore local (EAS lo guarda en su servidor), ni `service_role`. Lo único es
`SUPABASE_ANON_KEY` en `src/api.js`, que es pública por diseño y ya estaba en el
repo web — lo que protege los datos son las políticas RLS de los SQL 47 y 49.

## Permiso de micrófono fuera

`app.json` declaraba `RECORD_AUDIO` y nada en la app usa audio: ni una línea en
`src/`, ni un paquete de audio en las 19 dependencias. Era residuo de plantilla.
Android se lo mostraba al usuario al instalar y restaba confianza sin dar nada.
El bloque `android.permissions` quedó vacío y se eliminó.

## Lo demás estaba sano

Revisado antes del segundo intento: los dos assets que declara `app.json`
existen, el entry point `node_modules/expo/AppEntry.js` resuelve, las 19
dependencias están instaladas y ninguno de los 28 archivos importa un paquete
sin declarar.

## Versiones: no actualizar todavía

`expo install --check` pide cinco parches (expo 58.0.26→58.1.5, expo-file-system,
expo-sharing, expo-status-bar, react-native 0.88.1→0.88.2). Se dejaron como
están: Luis ya probó los cinco cambios del móvil en Expo Go con estas versiones
exactas, y el APK se compila con las mismas. Actualizar ahora invalidaría esa
prueba. Queda para una sesión aparte, con tiempo de volver a probar.

## SQL 53 — el monto fijo también genera cobranza

En Ate nadie tiene medidor de agua: cada inquilino paga un monto fijo pactado en
su contrato y el recibo general de la propiedad es el que se reparte. No se
podía emitir ninguna cuota.

La causa fue el SQL 51. Para destrabar LT07 decidí si un recibo "reparte"
mirando solo si su cuenta tenía medidores activos, y esa regla confunde **"no
tiene medidores"** con **"no hay a quién cobrarle"**. LT07 de verdad no reparte;
Ate sí, solo que por contrato.

Ahora un recibo reparte por cualquiera de las tres vías que ya existían:

1. es la cuenta única de la propiedad (`cuenta_servicio_id is null`);
2. tiene al menos un medidor activo apuntándole;
3. hay secciones de la propiedad con monto fijo pactado para ese servicio en un
   contrato `vigente` o `por_vencer`.

Se sigue detectando solo. Cubre además el caso mixto de Polonia — unas secciones
por medidor y otras por contrato, en el mismo recibo.

**Guarda nueva contra doble cobro.** Una sección con monto fijo no está atada a
ninguna cuenta, así que en una propiedad con varios recibos del mismo periodo
podía quedar calculada en dos y cobrarse dos veces dentro de la misma cuota (el
grupo suma los detalles). Ahora se detiene antes de crear ninguna cuota, con un
mensaje que nombra las secciones. La revisión se limita a `metodo='monto_fijo'`
porque un medidor sí puede repetirse legítimamente por sección.

**Verificado:** diff contra el SQL 51 — 123 de 124 líneas idénticas, solo cambia
el bloque de conteo; un `create or replace`, dos `$$`, las variables nuevas
declaradas y usadas, y la regla vieja ya no aparece.

**Lado web:** el mensaje de la tarjeta vacía decía "revisa los medidores", que
en Ate manda al lugar equivocado. Ahora nombra las dos vías.

**Falta confirmar con datos:** si los contratos de Ate ya tienen cargado el
monto fijo de Agua. Si no, el SQL 53 no alcanza — hay que cargarlos en la ficha
de cada contrato.
