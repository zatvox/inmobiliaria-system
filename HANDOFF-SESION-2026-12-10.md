# HANDOFF · Sistema de Gestión Inmobiliaria (web + app móvil) · 2026-12-10

## 1. Reglas fijas del proyecto
- Stack: HTML + CSS modular + JS vanilla ES modules + Supabase (DB, Storage, RLS) en GitHub Pages. App móvil: Expo SDK 58 (`mobile-app/`).
- **Supabase del sistema: `lepzvqrtkoichsxyjtse`** (los SQL se corren ahí; un error previo fue por correrlo en otro proyecto).
- SQL nuevos en `assets/sql/NN_*.sql`; **Luis los corre él mismo**. Último numerado: 41.
- No borrar archivos sin confirmación. No git push. Bucket `inmuebles` privado.
- Conclusiones muy resumidas + **"Next steps" con 3 opciones**. Preguntar antes de código grande.
- Pruebas en Chrome permitidas (modo dev, sin login). Nunca teclear credenciales. Evitar alert/confirm nativos en automatización (bloquean; recuperar con `navigate force:true`).
- Sin login (`AUTH_ENABLED=false`, políticas `dev_anon_all`): todo abierto a anon; cerrar al activar login.
- Validar móvil: copiar a `/tmp/mt` (tar sin node_modules), `npm install`, `npx expo export --platform android`. Validar JS web con `node --check` (copiar a /tmp como .mjs).

## 2. Hecho en esta sesión (resumen)
1. Traspaso Lavadero 2 (Maribel → Jenny): persona Jenny creada; contrato de Maribel Finalizado (fin queda 12/03/2027 por 3 cuotas con pagos); contrato de Jenny creado (S/ 4,000, día 12, 23/11/2026→22/11/2027, garantía 4,000, sin aval).
2. Modal Generar contrato con tabs internos + bloque "Firma y plazo" (fecha de firma separada de inicio/fin); fix CSS PDF (`:where(.ct-page) p`); numeración romana visible.
3. SQL 38 (corrido): finalizar contrato libera secciones y anula cuotas futuras sin pagos.
4. SQL 39 (corrido): `nro_recibo` único + `cuentas_servicio.nro_suministro`; modal de recibos con intervalo de consumo, N° recibo, suministro autocompletado (web y móvil).
5. Reportes web: pestaña "📋 Alquileres vigentes" (datos en vivo, color por inmueble, columna "Día de cobro"); PDF horizontal; columnas redimensionables y reordenables arrastrando (orden se pierde al recargar).
6. Móvil: fix del texto "💳 Pagar" (`ChipTexto`, sin verificar en dispositivo).
7. Garantía en cuotas: SQL 40 + UI contrato (N° garantías, monto al ingreso, N° cuotas del resto), cláusula del contrato, Cobranzas/PDF/WhatsApp/pestaña "Garantías" (web y móvil).
8. **Formulario público de interesados** (esta última parte):
   - `assets/sql/41_migrations-interesados-formulario-publico.sql`: tabla `interesados`, config `interesados_whatsapp`, RPC `public_registrar_interesado`, `public_inmuebles_alquiler`, `public_contacto` (security definer; sin dirección ni inquilino), policy de fotos para anon.
   - Público: `pages/busco-inmueble.html` + `assets/js/busco-inmueble.js` (4 pasos → disponibles que calzan + resto; si no hay disponibles, muestra alquilados; botón WhatsApp al número del dueño; honeypot y límite 1 ficha/celular/2 min). Parámetro `?o=` define el origen.
   - Admin: `pages/interesados.html` + `assets/js/interesados.js` (lista, filtros, estados, WhatsApp, copiar link, guardar número). Enlace "🙋 Interesados" agregado al menú de todas las páginas.
9. **App móvil – Mantenimiento**: `src/screens/Mantenimiento.js` + funciones en `api.js` (lista de trabajos, crear trabajo, cambiar estado, bitácora con tipo+nota+foto, gastos con categoría/monto/fecha/proveedor/estimado-pagado/comprobante tipo+nro+foto o PDF; borrar al tocar). Registrada en `App.js` y botón en `Home.js`. Usa tablas del SQL 31/32 (`mantenimiento_eventos`, `mantenimiento_gastos`).
10. **Rediseño visual móvil** (para absorción como módulo de Genko): paleta/tokens en `ui.js` (`C`, `s`), Inter global vía `Text`/`TextInput`, cabecera oscura redondeada, tarjetas con sombra, `BigButton` como fila con ícono tintado, hero con contadores en Home. Sin referencia real de Genko aún.

## 3. Verificaciones
- `node --check` OK en todos los JS web editados; `expo export --platform android` OK tras el rediseño y Mantenimiento.
- **No verificado:** SQL 40 y 41 (sin correr), formulario público y admin Interesados en Chrome, Mantenimiento y rediseño en dispositivo real, descargas PDF/PNG/XLSX de reportes, Word export, WhatsApp de garantía.

## 4. PENDIENTES (por prioridad)
**A. Acciones de Luis**
1. Correr **SQL 40** (`40_migrations-garantia-cuotas.sql`) en `lepzvqrtkoichsxyjtse`; luego en Editar contrato Guerra Soriano (4to piso Ate, 15/12/2026→15/12/2027, S/ 1,450, garantía 2,900, día 15) marcar "Generar las cuotas de garantía" y revisar Cobranzas → Garantías (esperado: 2,900 al ingreso; 2ª garantía 1,450 en 2 cuotas de 725 en meses 2 y 3).
2. Correr **SQL 41**, abrir Interesados, guardar su WhatsApp (con 51), copiar el link y probar el formulario; publicar en GitHub Pages (el link solo funciona publicado). Si las fotos no cargan, revisar policies de storage.
3. `npm install` + nuevo build (`eas build -p android --profile preview` desde `mobile-app`, desinstalar la app vieja) para probar: Mantenimiento, rediseño, fix "💳 Pagar", recibos.
4. Revisar manualmente las 6 cuotas "vencida" de Maribel y de Augusto (4to piso Ate) que no se tocaron; Jenny: teléfono y domicilio real (pendientes de su recibo), registrar su garantía como abono "traspaso", revisar PDF del contrato.
5. Mandar fotos de PU/HR ("cuponeras") para registrar predial/arbitrios en `tributos_municipales` (última prioridad).

**B. Para Claude (siguiente sesión)**
1. **Unificar contratos Project Textil** (botón "Unificar contratos", Luis dijo "creo que sí"): finalizar contrato Piso 4+5 (S/ 3,600, día 28, desde 28/12/2025) y Piso 6 (S/ 1,250, día 5, desde 05/07/2026, garantía 1,250); crear uno nuevo con las 3 secciones, S/ 4,850, día 28, desde 28/12/2026 por 12 meses. Primera cuota con crédito por los días ya pagados de Piso 6 (su cuota del 5/12 cubre hasta 4/1; ≈ S/ 322.6 por 8 días) aplicado a la siguiente cuota. Cuotas/pagos/servicios viejos quedan en los contratos antiguos. Pendiente: contratos de 4to y 5to piso vencen este mes. Confirmar la lógica resumida antes de codear.
2. Rediseño: recibir capturas de Genko (inicio, lista, formulario) y alinear paleta/tipografía/íconos; opcional Ionicons en vez de emojis y navegación con pestañas inferiores.
3. Interesados: pasar un interesado a Oportunidades con un clic; aviso "calzan N interesados" al liberar una sección; cerrar RLS de `interesados` y de storage al activar login.
4. Mantenimiento móvil: editar gastos/registros (hoy borrar y recrear), reparto entre inquilinos, ver informe.
5. Persistir orden/ancho de columnas de reportes entre recargas.
6. Renovación de contratos (web y móvil) aún no copia el plan de garantía.
7. Posible estado "En mantenimiento" para secciones (ej. 4to piso Ate se liberó y requiere pintura y limpieza).
8. Tarea #26 (Traspaso Lavadero 2) sigue "pending" por los ítems del punto A4.

## 5. Archivos clave
- Web JS: `assets/js/` → `contratos.js`, `contrato-ui.js`, `contrato-modelo.js`, `contrato-export.js`, `servicios.js`, `control-recibos.js`, `reportes.js`, `reportes-extra.js`, `cobranzas.js`, `cuota-pdf.js`, `supabase-data.js`, `busco-inmueble.js`, `interesados.js`, `mantenimiento-carpeta.js`, `mant-informe.js`.
- Móvil: `mobile-app/App.js`, `src/ui.js`, `src/api.js`, `src/foto.js`, `src/pickers.js`, `src/screens/*` (Home, Recibos, Cobrar, Contratos, Mantenimiento…), `src/contrato-modelo.js` (idéntico al web).
- SQL de esta etapa: 38, 39 (corridos), 40, 41 (por correr).
- Notas de semántica: cuotas `origen` ∈ venta/alquiler/servicio/mantenimiento/prestamo/garantia; `_cobro_contexto` mapea a serie ALQ/MANT/PRES/GAR; cambios de fecha de contrato se bloquean si hay cuotas con pagos.
