// fuentes.js — tipos de letra disponibles para el cuadro de consumo (se elige en Ajustes).
import { Platform } from 'react-native';

export const FUENTES = [
  { value: 'inter', label: 'Inter (como la web)' },
  { value: 'sistema', label: 'Sistema' },
  { value: 'serif', label: 'Serif' },
  { value: 'mono', label: 'Monoespaciada' },
  { value: 'condensada', label: 'Condensada' },
];

// Devuelve el estilo de fuente para un peso ('400' | '700' | '800').
export function estiloFuente(fuente, peso = '400', interListo = false) {
  const w = peso === '800' || peso === '700' ? 'bold' : 'normal';
  switch (fuente) {
    case 'inter':
      if (interListo) return { fontFamily: peso === '800' ? 'Inter_800ExtraBold' : peso === '700' ? 'Inter_700Bold' : 'Inter_400Regular' };
      return { fontWeight: w };
    case 'serif': return { fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif', fontWeight: w };
    case 'mono': return { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontWeight: w };
    case 'condensada': return { fontFamily: Platform.OS === 'ios' ? 'AvenirNextCondensed-Regular' : 'sans-serif-condensed', fontWeight: w };
    default: return { fontWeight: w };
  }
}
