import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Screen, Card, Btn, H, P, Text, Chips, C, useApp, avisar, confirmar, Icono } from '../ui';
import { cerrarSesion, sesionActual } from '../api';
import { olvidarCarpetaDescargas } from '../reporte-export';
import { FUENTES, estiloFuente } from '../fuentes';
import { PCT_MIN, PCT_MAX, PCT_PASO, AJUSTES_BASE, PANTALLAS_MENU, TABS_MAX, TABS_MIN } from '../settings';

export default function Ajustes({ volver }) {
  const { ajustes, cambiarAjustes, interListo } = useApp();
  const [correo, setCorreo] = React.useState('');
  React.useEffect(() => { sesionActual().then((s) => setCorreo(s?.user?.email ?? '')).catch(() => {}); }, []);
  // Al cerrar sesión, App.js detecta el cambio y vuelve solo a la pantalla de ingreso.
  const tabs = ajustes.tabs ?? AJUSTES_BASE.tabs;
  const alternarTab = (n) => {
    const puesta = tabs.includes(n);
    if (!puesta && tabs.length >= TABS_MAX) return;
    if (puesta && tabs.length <= TABS_MIN) return;
    // Se conserva el orden del catálogo para que la barra no salte de posición
    // cada vez que se marca algo.
    const siguiente = puesta ? tabs.filter((x) => x !== n) : [...tabs, n];
    cambiarAjustes({ tabs: PANTALLAS_MENU.map((p) => p.n).filter((x) => siguiente.includes(x)) });
  };

  const salir = () => confirmar('Cerrar sesión', '¿Salir de tu cuenta en este celular?',
    async () => { try { await cerrarSesion(); } catch (e) { console.error(e); avisar('Error', 'No se pudo cerrar la sesión.'); } }, 'Salir');
  const pct = ajustes.pct;
  const poner = (v) => cambiarAjustes({ pct: Math.max(PCT_MIN, Math.min(PCT_MAX, v)) });
  return (
    <Screen title="⚙️ Ajustes" onBack={volver} sinTuerca>
      <H>Tamaño de letra</H>
      <Card>
        <P mute>Cambia el tamaño de todos los textos de la app, en proporción (los títulos siguen siendo más grandes que el resto).</P>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 12 }}>
          <TouchableOpacity onPress={() => poner(pct - PCT_PASO)} style={{ backgroundColor: '#E5E7EB', borderRadius: 14, width: 64, height: 56, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 22, fontWeight: '800' }}>A−</Text></TouchableOpacity>
          <Text style={{ fontSize: 30, fontWeight: '800', color: C.primary }}>{pct}%</Text>
          <TouchableOpacity onPress={() => poner(pct + PCT_PASO)} style={{ backgroundColor: '#E5E7EB', borderRadius: 14, width: 64, height: 56, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 22, fontWeight: '800' }}>A+</Text></TouchableOpacity>
        </View>
        <Chips small options={[{ value: 80, label: 'Pequeña' }, { value: 100, label: 'Normal' }, { value: 120, label: 'Grande' }, { value: 140, label: 'Muy grande' }]} value={pct} onChange={poner} />
        <View style={{ backgroundColor: '#F3F4F6', borderRadius: 12, padding: 12 }}>
          <Text style={{ fontSize: 22, fontWeight: '800' }}>Título de ejemplo</Text>
          <Text style={{ fontSize: 18 }}>Texto normal de ejemplo</Text>
          <Text style={{ fontSize: 14, color: C.mute }}>Texto pequeño de ejemplo</Text>
        </View>
      </Card>

      <H>Tipo de letra del cuadro de consumo</H>
      <Card>
        <P mute>Se aplica al cuadro de consumo que ves y descargas como imagen.</P>
        <View style={{ height: 8 }} />
        <Chips small options={FUENTES} value={ajustes.fuente || 'inter'} onChange={(v) => cambiarAjustes({ fuente: v })} />
        <View style={{ backgroundColor: '#fff', borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 12, padding: 12 }}>
          <Text style={{ fontSize: 16, color: '#D97706', ...estiloFuente(ajustes.fuente || 'inter', '800', interListo) }}>LUZ · Duplex</Text>
          <Text style={{ fontSize: 15, ...estiloFuente(ajustes.fuente || 'inter', '400', interListo) }}>Lectura 1,234.500 → 1,310.250 · S/ 85.40</Text>
        </View>
      </Card>

      <H>Listas</H>
      <Card>
        <P>Al abrir Recibos y Cobrar mostrar primero…</P>
        <View style={{ height: 8 }} />
        <Chips small options={[{ value: true, label: 'El mes actual (más rápido)' }, { value: false, label: 'Todos los meses' }]} value={ajustes.mesActual} onChange={(v) => cambiarAjustes({ mesActual: v })} />
      </Card>

      <H>Descargas</H>
      <Card>
        <P mute>Los reportes (PDF, Excel) y los cuadros (imagen) se guardan en una carpeta de tu celular. Si quieres cambiarla, toca aquí y la próxima descarga te preguntará.</P>
        <View style={{ height: 8 }} />
        <Btn kind="ghost" small label="📁 Cambiar carpeta de descargas" onPress={async () => { await olvidarCarpetaDescargas(); avisar('Listo', 'La próxima descarga te pedirá elegir la carpeta.'); }} />
      </Card>

      <H>Barra de abajo</H>
      <Card>
        <P mute>Elige hasta {TABS_MAX} pantallas para la barra. Las que no marques siguen a un toque, dentro de "Más".</P>
        <View style={{ height: 10 }} />
        {PANTALLAS_MENU.map((p) => {
          const puesta = tabs.includes(p.n);
          const lleno = tabs.length >= TABS_MAX;
          // Se bloquea marcar una quinta y desmarcar la penúltima: una barra
          // vacía o amontonada deja la app peor de lo que estaba.
          const bloqueada = (!puesta && lleno) || (puesta && tabs.length <= TABS_MIN);
          return (
            <TouchableOpacity key={p.n} onPress={() => alternarTab(p.n)} disabled={bloqueada}
              accessibilityRole="checkbox" accessibilityState={{ checked: puesta, disabled: bloqueada }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12,
                       borderTopWidth: 1, borderTopColor: C.line, opacity: bloqueada ? 0.4 : 1 }}>
              <Icono name={p.icon} size={21} color={puesta ? C.primary : C.mute} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 17, fontWeight: puesta ? '700' : '400', color: C.text }}>{p.label}</Text>
                <Text style={{ fontSize: 14, color: C.mute }}>{p.sub}</Text>
              </View>
              <Text style={{ fontSize: 20 }}>{puesta ? '☑️' : '⬜'}</Text>
            </TouchableOpacity>
          );
        })}
        <View style={{ height: 10 }} />
        <P mute>{tabs.length} de {TABS_MAX} elegidas{tabs.length >= TABS_MAX ? ' · desmarca una para cambiarla' : ''}</P>
      </Card>

      <H>Cuenta</H>
      <Card>
        <P mute>{correo ? `Sesión iniciada como ${correo}.` : 'Sesión iniciada.'}</P>
        <View style={{ height: 8 }} />
        <Btn kind="ghost" small label="🚪 Cerrar sesión" onPress={salir} />
      </Card>

      <Btn kind="ghost" label="Restablecer ajustes" onPress={() => cambiarAjustes({ ...AJUSTES_BASE })} />
      <Text style={{ textAlign: 'center', color: C.mute, fontSize: 14, marginTop: 6 }}>Inmobiliaria · versión 1.0.0</Text>
    </Screen>
  );
}
