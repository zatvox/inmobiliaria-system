// CuadroConsumo.js — el "cuadro de consumo" de la web, con el mismo orden de columnas.
// Se dibuja SIEMPRE a un ancho de diseño fijo (como en la web) y se reduce para caber en la pantalla,
// así los números nunca se parten en varias líneas. El PNG se captura al ancho de diseño (nítido).
import React, { forwardRef, useState } from 'react';
import { View, Text } from 'react-native';
import { useApp } from './ui';
import { estiloFuente } from './fuentes';

const ANCHO = 640; // ancho de diseño
const COLS = [['Cuenta', 96, 'left'], ['Periodo lectura', 132, 'right'], ['Lectura', 128, 'right'], ['Consumo', 100, 'right'], ['Precio', 70, 'right'], ['Subtotal', 94, 'right']]; // suma 620

const colorServicio = (n) => { const x = (n || '').toLowerCase(); return x.includes('agua') ? '#2563EB' : x.includes('luz') ? '#D97706' : '#374151'; };
const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : null);
const num = (v, d = 3) => Number(v ?? 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const money = (n) => `S/ ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const CuadroConsumo = forwardRef(function CuadroConsumo({ grupo, lineas = '#D1D5DB' }, ref) {
  const { ajustes, interListo } = useApp();
  const fuente = ajustes.fuente || 'inter';
  const F = (peso) => estiloFuente(fuente, peso, interListo);
  const [ancho, setAncho] = useState(0);
  const [alto, setAlto] = useState(0);
  const escala = ancho ? Math.min(1.4, ancho / ANCHO) : 1;
  const acento = colorServicio(grupo.tipoServicioNombre);
  const borde = { borderBottomWidth: 1, borderBottomColor: lineas };
  const cel = (i, extra) => ({ width: COLS[i][1], paddingVertical: 9, paddingHorizontal: 4, ...extra });
  const T = { fontSize: 13, color: '#111827', ...F('400') };
  const TB = { ...T, ...F('700') };

  return (
    <View onLayout={(e) => setAncho(e.nativeEvent.layout.width)} style={{ width: '100%', height: alto ? alto * escala : undefined, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', top: 0, left: 0, width: ANCHO, transform: [{ scale: escala }], transformOrigin: 'top left' }} onLayout={(e) => setAlto(e.nativeEvent.layout.height)}>
        <View ref={ref} collapsable={false} style={{ width: ANCHO, backgroundColor: '#fff', borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 10, overflow: 'hidden' }}>
          <View style={{ backgroundColor: acento, padding: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontSize: 22, ...F('800') }}>{grupo.tipoServicioNombre.toUpperCase()}</Text>
              <Text style={{ color: '#fff', fontSize: 13, opacity: 0.9, ...F('400') }}>{grupo.propiedadNombre}</Text>
              <Text style={{ color: '#fff', fontSize: 13, opacity: 0.9, ...F('400') }}>{grupo.seccionNombre}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ color: '#fff', fontSize: 12, opacity: 0.85, ...F('400') }}>Periodo</Text>
              <Text style={{ color: '#fff', fontSize: 16, ...F('700') }}>{grupo.periodo}</Text>
            </View>
          </View>
          {grupo.inquilinoNombre ? <View style={{ backgroundColor: `${acento}22`, paddingVertical: 10, paddingHorizontal: 16 }}><Text style={{ color: acento, fontSize: 17, ...F('700') }}>{grupo.inquilinoNombre}</Text></View> : null}
          <View style={{ paddingHorizontal: 10, paddingTop: 10 }}>
            <View style={[{ flexDirection: 'row', backgroundColor: '#F3F4F6' }, borde]}>
              {COLS.map(([t, w, a]) => (
                <Text key={t} style={{ width: w, fontSize: 11.5, paddingVertical: 7, paddingHorizontal: 4, textAlign: a, color: '#374151', ...F('800') }}>{t.toUpperCase()}</Text>
              ))}
            </View>
            {grupo.filas.map((f, i) => {
              const medidor = f.metodo === 'medidor'; const fijo = f.metodo === 'monto_fijo';
              return (
                <View key={i} style={[{ flexDirection: 'row' }, borde]}>
                  <View style={cel(0)}><Text style={TB}>{f.codigo}</Text></View>
                  <View style={cel(1, { alignItems: 'flex-end' })}>{!fijo && f.fechaAnt && f.fecha ? <><Text style={T}>{dmy(f.fechaAnt)}</Text><Text style={T}>{dmy(f.fecha)}</Text></> : <Text style={T}>{!fijo && f.fecha ? dmy(f.fecha) : '—'}</Text>}</View>
                  <View style={cel(2, { alignItems: 'flex-end' })}>{medidor && f.lecAnt != null && f.lecAct != null ? <><Text style={T}>{num(f.lecAnt)}</Text><Text style={T}>{num(f.lecAct)}</Text></> : <Text style={T}>—</Text>}</View>
                  <View style={cel(3, { alignItems: 'flex-end' })}>{medidor ? <><Text style={T}>{num(f.consumo)}</Text><Text style={[T, { fontSize: 11, color: '#6B7280' }]}>{grupo.unidadMedida}</Text></> : <Text style={T}>{fijo ? 'Monto fijo' : `${f.nPersonas ?? 0} pers.`}</Text>}</View>
                  <View style={cel(4, { alignItems: 'flex-end' })}><Text style={T}>{medidor ? num(f.precio, 4) : fijo ? '—' : money(f.tarifaPersona)}</Text></View>
                  <View style={cel(5, { alignItems: 'flex-end' })}><Text style={[TB, { ...F('800') }]}>{money(f.subtotal)}</Text></View>
                </View>
              );
            })}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 16, marginVertical: 16, paddingTop: 12, borderTopWidth: 2, borderTopColor: acento }}>
            <Text style={{ fontSize: 16, color: '#111827', ...F('800') }}>TOTAL A PAGAR</Text>
            <Text style={{ fontSize: 24, color: acento, ...F('800') }}>{money(grupo.total)}</Text>
          </View>
        </View>
      </View>
    </View>
  );
});
export default CuadroConsumo;
