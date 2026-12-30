// settings.js — ajustes básicos guardados en el celular.
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'inmobiliaria.ajustes.v1';

/**
 * Catálogo único de pantallas. Vive acá y no en App.js porque Ajustes también
 * lo necesita para dibujar el selector: si estuvieran duplicados, agregar una
 * pantalla obligaría a acordarse de tocar los dos lados.
 */
export const PANTALLAS_MENU = [
  { n: 'Home',          icon: 'home-outline',          label: 'Inicio',               corto: 'Inicio',    sub: 'Resumen y accesos rápidos' },
  { n: 'Cobrar',        icon: 'cash-outline',          label: 'Cobrar',               corto: 'Cobrar',    sub: 'Cuotas por cobrar y pagos' },
  { n: 'Recibos',       icon: 'receipt-outline',       label: 'Recibos generales',    corto: 'Recibos',   sub: 'Recibos de luz y agua del mes' },
  { n: 'Contratos',     icon: 'document-text-outline', label: 'Contratos',            corto: 'Contratos', sub: 'Alquileres y préstamos vigentes' },
  { n: 'Lecturas',      icon: 'camera-outline',        label: 'Lecturas de medidores', corto: 'Lecturas', sub: 'Anotar la lectura del mes' },
  { n: 'Calculo',       icon: 'calculator-outline',    label: 'Calcular cuotas',      corto: 'Cálculo',   sub: 'Lecturas + recibo → cuotas por cobrar' },
  { n: 'Personas',      icon: 'people-outline',        label: 'Personas',             corto: 'Personas',  sub: 'Inquilinos, propietarios y más' },
  { n: 'Mantenimiento', icon: 'construct-outline',     label: 'Mantenimiento',        corto: 'Manten.',   sub: 'Bitácora, fotos y gastos de trabajos' },
  { n: 'Reportes',      icon: 'stats-chart-outline',   label: 'Reportes',             corto: 'Reportes',  sub: 'Cuotas del mes, estado de cuenta y cuadros' },
  { n: 'Ajustes',       icon: 'settings-outline',      label: 'Ajustes',              corto: 'Ajustes',   sub: 'Tamaño de letra y preferencias' },
];

/** La barra cabe cómoda con 4 + "Más". Con más, las etiquetas se parten en el celular. */
export const TABS_MAX = 4;
export const TABS_MIN = 2;

export const AJUSTES_BASE = {
  pct: 100,
  mesActual: true,
  fuente: 'inter',
  tabs: ['Home', 'Cobrar', 'Recibos', 'Contratos'],   // lo que no esté acá vive en "Más"
};
export const PCT_MIN = 70; export const PCT_MAX = 140; export const PCT_PASO = 5;

/** Descarta pantallas que ya no existan y respeta el tope, por si el ajuste viene de una versión vieja. */
export function sanearTabs(tabs) {
  const validas = (tabs ?? []).filter((n) => PANTALLAS_MENU.some((p) => p.n === n));
  const unicas = [...new Set(validas)].slice(0, TABS_MAX);
  return unicas.length >= TABS_MIN ? unicas : [...AJUSTES_BASE.tabs];
}

export async function cargarAjustes() {
  try {
    const t = await AsyncStorage.getItem(KEY);
    const a = { ...AJUSTES_BASE, ...(t ? JSON.parse(t) : {}) };
    return { ...a, tabs: sanearTabs(a.tabs) };
  } catch { return { ...AJUSTES_BASE }; }
}
export async function guardarAjustes(a) { try { await AsyncStorage.setItem(KEY, JSON.stringify(a)); } catch { /* no es crítico */ } }
