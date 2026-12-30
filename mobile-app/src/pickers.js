// pickers.js — "SELECTOR TÁCTIL": campos que se eligen tocando, sin escribir.
//   <CampoFecha>  día completo  (calendario del celular)
//   <CampoMes>    mes y año     (cuadrícula de 12 meses con flechas de año)
// Úsalos en cualquier ventana (modal) en lugar de un <Field> de texto cuando el dato es una fecha.
import React, { useState } from 'react';
import { View, TouchableOpacity, Modal, Platform } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Text, C, s } from './ui';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const pad = (n) => String(n).padStart(2, '0');
const aISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const deISO = (v) => { if (!v || !/^\d{4}-\d{2}-\d{2}/.test(v)) return new Date(); const [y, m, d] = v.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const bonita = (v) => (v ? `${Number(v.slice(8, 10))} de ${MESES[Number(v.slice(5, 7)) - 1].toLowerCase()} de ${v.slice(0, 4)}` : '');

function Caja({ label, texto, placeholder, onPress, onClear, hint, icono }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={s.label}>{label}</Text>
      <TouchableOpacity activeOpacity={0.8} onPress={onPress} style={[s.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
        <Text style={{ fontSize: 20, color: texto ? C.text : '#9CA3AF', flex: 1 }}>{texto || placeholder}</Text>
        {onClear && texto ? <TouchableOpacity onPress={onClear} style={{ paddingHorizontal: 10 }}><Text style={{ fontSize: 18, color: C.mute }}>✕</Text></TouchableOpacity> : null}
        <Text style={{ fontSize: 22 }}>{icono}</Text>
      </TouchableOpacity>
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function CampoFecha({ label, value, onChange, hint, opcional }) {
  const [iosAbierto, setIosAbierto] = useState(false);
  const abrir = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: deISO(value), mode: 'date', onValueChange: (e, d) => { if (d) onChange(aISO(d)); }, onDismiss: () => {} });
    } else setIosAbierto(true);
  };
  return (
    <>
      <Caja label={label} texto={bonita(value)} placeholder="Toca para elegir la fecha" onPress={abrir} onClear={opcional ? () => onChange('') : null} hint={hint} icono="📅" />
      {Platform.OS === 'ios' ? (
        <Modal visible={iosAbierto} transparent animationType="fade" onRequestClose={() => setIosAbierto(false)}>
          <View style={s.overlay}>
            <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16 }}>
              <DateTimePicker value={deISO(value)} mode="date" display="inline" onValueChange={(e, d) => { if (d) onChange(aISO(d)); }} onDismiss={() => setIosAbierto(false)} />
              <TouchableOpacity onPress={() => setIosAbierto(false)} style={{ backgroundColor: C.primary, borderRadius: 14, padding: 14, alignItems: 'center' }}><Text style={{ color: '#fff', fontSize: 19, fontWeight: '800' }}>Listo</Text></TouchableOpacity>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

// value = 'AAAA-MM'
export function CampoMes({ label, value, onChange, hint }) {
  const [abierto, setAbierto] = useState(false);
  const hoy = new Date();
  const [anio, setAnio] = useState(value ? Number(value.slice(0, 4)) : hoy.getFullYear());
  const actual = `${hoy.getFullYear()}-${pad(hoy.getMonth() + 1)}`;
  const elegir = (m) => { onChange(`${anio}-${pad(m)}`); setAbierto(false); };
  return (
    <>
      <Caja label={label} texto={value ? `${MESES[Number(value.slice(5, 7)) - 1]} ${value.slice(0, 4)}` : ''} placeholder="Toca para elegir el mes" onPress={() => { if (value) setAnio(Number(value.slice(0, 4))); setAbierto(true); }} hint={hint} icono="🗓️" />
      <Modal visible={abierto} transparent animationType="fade" onRequestClose={() => setAbierto(false)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setAbierto(false)} style={[s.overlay, { justifyContent: 'center', padding: 20 }]}>
          <TouchableOpacity activeOpacity={1} style={{ backgroundColor: '#fff', borderRadius: 20, padding: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <TouchableOpacity onPress={() => setAnio(anio - 1)} style={{ padding: 10 }}><Text style={{ fontSize: 30, color: C.primary }}>‹</Text></TouchableOpacity>
              <Text style={{ fontSize: 24, fontWeight: '800' }}>{anio}</Text>
              <TouchableOpacity onPress={() => setAnio(anio + 1)} style={{ padding: 10 }}><Text style={{ fontSize: 30, color: C.primary }}>›</Text></TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {MESES.map((nom, i) => {
                const v = `${anio}-${pad(i + 1)}`; const sel = v === value; const esHoy = v === actual;
                return (
                  <TouchableOpacity key={nom} onPress={() => elegir(i + 1)} style={{ width: '31%', paddingVertical: 14, borderRadius: 14, alignItems: 'center', backgroundColor: sel ? C.primary : '#F3F4F6', borderWidth: esHoy ? 2 : 0, borderColor: C.primary }}>
                    <Text style={{ fontSize: 17, fontWeight: '700', color: sel ? '#fff' : C.text }}>{nom.slice(0, 3)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </>
  );
}
