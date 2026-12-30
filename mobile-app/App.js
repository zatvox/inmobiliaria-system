import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { BackHandler, View, TouchableOpacity } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Inter_400Regular, Inter_700Bold, Inter_800ExtraBold } from '@expo-google-fonts/inter';
import Home from './src/screens/Home';
import Lecturas from './src/screens/Lecturas';
import Recibos from './src/screens/Recibos';
import Cobrar from './src/screens/Cobrar';
import Personas from './src/screens/Personas';
import Contratos from './src/screens/Contratos';
import Reportes from './src/screens/Reportes';
import Ajustes from './src/screens/Ajustes';
import Calculo from './src/screens/Calculo';
import Mantenimiento from './src/screens/Mantenimiento';
import { AppCtx, setEscala, TabBar, Sheet, BigButton, C } from './src/ui';
import { cargarAjustes, guardarAjustes, AJUSTES_BASE, PANTALLAS_MENU } from './src/settings';
import Login from './src/screens/Login';
import { sesionActual, alCambiarSesion } from './src/api';

const PANTALLAS = { Home, Lecturas, Recibos, Cobrar, Personas, Contratos, Reportes, Ajustes, Calculo, Mantenimiento };
const BASE = 0.9; // base: letras un poco más pequeñas; el % de Ajustes se multiplica sobre esto

// Las pestañas de abajo ahora las elige Luis desde Ajustes. Acá solo se arma
// la barra a partir de esa lista: lo que no eligió cae en "Más" sin que haya
// que mantener dos listas en paralelo.
const porNombre = (n) => PANTALLAS_MENU.find((p) => p.n === n);

function armarTabs(elegidas) {
  const tabs = elegidas.map(porNombre).filter(Boolean)
    .map((p) => ({ key: p.n, label: p.corto, icon: p.icon }));
  return [...tabs, { key: '__mas', label: 'Más', icon: 'ellipsis-horizontal' }];
}
const armarMas = (elegidas) => PANTALLAS_MENU.filter((p) => !elegidas.includes(p.n));

// Navegación simple por pilas (sin librerías): ir('Lecturas') / volver().
export default function App() {
  // `sesion`: undefined = aún no se sabe · null = sin sesión · objeto = dentro.
  // El tercer estado evita el parpadeo del login al abrir la app con sesión guardada.
  const [sesion, setSesion] = useState(undefined);
  useEffect(() => {
    sesionActual().then((s0) => setSesion(s0)).catch(() => setSesion(null));
    return alCambiarSesion(setSesion);
  }, []);

  const [pila, setPila] = useState([{ n: 'Home', params: null }]);
  const [tab, setTab] = useState('Home');
  const [mas, setMas] = useState(false);
  const [ajustes, setAjustes] = useState(null);
  const ir = useCallback((n, params = null) => setPila((p) => (p[p.length - 1].n === n && !params ? p : [...p, { n, params }])), []);
  const volver = useCallback(() => setPila((p) => (p.length > 1 ? p.slice(0, -1) : p)), []);

  // Tocar una pestaña reinicia la pila sobre Inicio, así "atrás" siempre vuelve ahí.
  const irTab = useCallback((t) => {
    if (t.key === '__mas') { setMas(true); return; }
    setTab(t.key);
    setPila(t.key === 'Home' ? [{ n: 'Home', params: null }] : [{ n: 'Home', params: null }, { n: t.key, params: null }]);
  }, []);

  useEffect(() => { cargarAjustes().then((a) => { setEscala(BASE * a.pct / 100); setAjustes(a); }); }, []);
  const cambiarAjustes = useCallback((parcial) => {
    setAjustes((prev) => { const n = { ...prev, ...parcial }; setEscala(BASE * n.pct / 100); guardarAjustes(n); return n; });
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (mas) { setMas(false); return true; }
      if (pila.length > 1) { volver(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [pila.length, volver, mas]);

  const [interListo] = useFonts({ Inter_400Regular, Inter_700Bold, Inter_800ExtraBold });
  const elegidas = ajustes?.tabs ?? AJUSTES_BASE.tabs;
  const TABS = useMemo(() => armarTabs(elegidas), [elegidas]);
  const MAS = useMemo(() => armarMas(elegidas), [elegidas]);

  // Si se saca de la barra la pestaña en la que estabas, ninguna queda marcada
  // y parece que la app perdió el hilo. Se cae a la primera.
  useEffect(() => {
    if (tab && tab !== '__mas' && !elegidas.includes(tab)) setTab(elegidas[0] ?? null);
  }, [elegidas, tab]);

  const ctx = useMemo(() => ({ ir, ajustes: ajustes ?? AJUSTES_BASE, cambiarAjustes, interListo }), [ir, ajustes, cambiarAjustes, interListo]);
  if (!ajustes || sesion === undefined) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (!sesion) return (<><StatusBar style="dark" /><Login /></>);
  const tope = pila[pila.length - 1];
  const Actual = PANTALLAS[tope.n];
  return (
    <AppCtx.Provider value={ctx}>
      <StatusBar style="dark" />
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        {/* key con el % → al cambiar el tamaño de letra se vuelve a dibujar toda la pantalla. */}
        <View style={{ flex: 1 }}>
          <Actual key={`${pila.length}-${ajustes.pct}`} ir={ir} volver={volver} params={tope.params} />
        </View>
        <TabBar tabs={TABS} actual={mas ? '__mas' : tab} onIr={irTab} />
      </View>
      <Sheet visible={mas} title="Más opciones" onClose={() => setMas(false)}>
        {MAS.map((m) => (
          <BigButton key={m.n} icon={m.icon} label={m.label} sub={m.sub}
            onPress={() => { setMas(false); setTab(null); ir(m.n); }} />
        ))}
      </Sheet>
    </AppCtx.Provider>
  );
}
