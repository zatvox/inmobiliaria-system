# App móvil · Inmobiliaria (Expo Go)

Modo desarrollo: **sin login** (usa las mismas políticas abiertas de `dev-open-access.sql`).

## Cómo probarla en el celular
1. Instala **Expo Go** (Play Store / App Store) en el celular.
2. En esta carpeta (`mobile-app`), en una terminal:
   ```
   npm install
   npx expo install --fix
   npx expo start
   ```
   (`--fix` deja las versiones exactas que pide tu Expo Go.)
3. Escanea el código QR con Expo Go (celular y PC en el mismo Wi-Fi). Si no conecta: `npx expo start --tunnel`.

## Qué hace
- **Lecturas**: elige inmueble y mes → toca el medidor → la lectura anterior se trae sola, escribes la actual y ves el consumo. Se puede corregir una lectura ya registrada.
- **Recibos de luz y agua**: ver pendientes con vencimiento, registrar un recibo nuevo, marcar pagado, corregir datos.
- **Cobrar**: cuotas de alquiler, servicios y préstamos; pago total o parcial con foto del voucher.
- **Personas**: buscar, crear y editar (con roles).
- **Contratos**: ver alquileres y préstamos, crear alquiler y corregir datos generales.

Recomendado: ejecutar antes `assets/sql/35_migrations-control-recibos-internos.sql` en Supabase (guarda medio de pago del recibo). Sin ese SQL la app igual funciona.
