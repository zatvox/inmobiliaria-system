import React, { useEffect, useState } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, BigButton, C, Text } from '../ui';
import { supabase, diasPara, pendientesRenovar } from '../api';

export default function Home({ ir }) {
  const [vencidos, setVencidos] = useState(0);
  const [porCobrar, setPorCobrar] = useState(0);
  const [faltanRecibos, setFaltanRecibos] = useState([]);
  const [porRenovar, setPorRenovar] = useState([]);

  useEffect(() => {
    (async () => {
      try {
        const r = await supabase.from('recibos_generales_servicio').select('fecha_vencimiento_recibo').eq('estado_pago', 'pendiente');
        setVencidos((r.data ?? []).filter((x) => (diasPara(x.fecha_vencimiento_recibo) ?? 1) <= 0).length);
        const q = await supabase.from('cuotas').select('id', { count: 'exact', head: true }).in('estado', ['vencida', 'parcial']);
        setPorCobrar(q.count ?? 0);
        // Recibos que existieron el mes pasado y todavía no están registrados este mes.
        const hoy = new Date(); const act = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
        const d = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1); const prev = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const rr = await supabase.from('recibos_generales_servicio').select('propiedad_id, tipo_servicio_id, cuenta_servicio_id, periodo, propiedad:propiedad_id(nombre_referencial), tipo_servicio:tipo_servicio_id(nombre)').in('periodo', [act, prev]);
        const k = (r) => `${r.propiedad_id}|${r.tipo_servicio_id}|${r.cuenta_servicio_id ?? ''}`;
        const actuales = new Set((rr.data ?? []).filter((r) => r.periodo === act).map(k));
        setFaltanRecibos((rr.data ?? []).filter((r) => r.periodo === prev && !actuales.has(k(r))));
      } catch { /* los avisos son opcionales */ }
      try { // Contratos de alquiler por vencer o vencidos que aún no se renovaron
        const c = await supabase.from('contratos_alquiler').select('id, estado, fecha_inicio, fecha_fin, renovacion_automatica, inquilino_id, seccion_id, inquilino:inquilino_id(nombre)').limit(300);
        setPorRenovar(pendientesRenovar((c.data ?? []).map((x) => ({ ...x, tipo: 'alquiler' }))));
      } catch { /* opcional */ }
    })();
  }, []);

  return (
    <Screen title="Mi Inmobiliaria">
      {/* Resumen: dos cifras en superficie blanca, al estilo Genko (sin bloque de color). */}
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
        <TouchableOpacity activeOpacity={0.75} onPress={() => ir('Cobrar')} style={st.tile}>
          <Text style={st.tileN}>{porCobrar}</Text>
          <Text style={st.tileL}>cuotas por cobrar</Text>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.75} onPress={() => ir('Recibos')} style={st.tile}>
          <Text style={[st.tileN, vencidos ? { color: C.bad } : null]}>{vencidos}</Text>
          <Text style={st.tileL}>recibos vencidos</Text>
        </TouchableOpacity>
      </View>

      {faltanRecibos.length ? (
        <TouchableOpacity onPress={() => ir('Recibos')} style={[st.aviso, { backgroundColor: C.badBg, borderColor: C.bad + '55' }]}>
          <Ionicons name="alert-circle" size={20} color={C.bad} style={{ marginTop: 1 }} />
          <View style={{ flex: 1 }}>
            <Text style={[st.avisoT, { color: C.bad }]}>Falta registrar {faltanRecibos.length} recibo(s) de este mes</Text>
            <Text style={st.avisoP}>{faltanRecibos.slice(0, 4).map((r) => `${r.tipo_servicio?.nombre} · ${r.propiedad?.nombre_referencial}`).join('\n')}{faltanRecibos.length > 4 ? `\n… y ${faltanRecibos.length - 4} más` : ''}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.bad} />
        </TouchableOpacity>
      ) : null}

      {porRenovar.length ? (
        <TouchableOpacity onPress={() => ir('Contratos')} style={[st.aviso, { backgroundColor: C.warnBg, borderColor: C.warn + '55' }]}>
          <Ionicons name="repeat" size={20} color={C.warn} style={{ marginTop: 1 }} />
          <View style={{ flex: 1 }}>
            <Text style={[st.avisoT, { color: C.warn }]}>{porRenovar.length} contrato(s) por renovar</Text>
            <Text style={st.avisoP}>{porRenovar.slice(0, 4).map((c) => { const d = diasPara(c.fecha_fin); return `${c.inquilino?.nombre ?? '—'} · ${d < 0 ? `venció hace ${-d} día(s)` : d === 0 ? 'vence hoy' : `vence en ${d} día(s)`}`; }).join('\n')}{porRenovar.length > 4 ? `\n… y ${porRenovar.length - 4} más` : ''}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.warn} />
        </TouchableOpacity>
      ) : null}

      <Text style={st.sec}>Operación del día</Text>
      <BigButton icon="camera-outline" label="Lecturas de medidores" sub="Anotar la lectura del mes" onPress={() => ir('Lecturas')} />
      <BigButton icon="calculator-outline" label="Calcular cuotas" sub="Lecturas + recibo → cuotas por cobrar" onPress={() => ir('Calculo')} />
      <BigButton icon="receipt-outline" label="Recibos de luz y agua" sub="Ver y pagar los recibos generales" badge={vencidos || null} onPress={() => ir('Recibos')} />
      <BigButton icon="cash-outline" label="Cobrar" sub="Cuotas de inquilinos y préstamos" color={C.ok} badge={porCobrar || null} onPress={() => ir('Cobrar')} />

      <Text style={st.sec}>Gestión</Text>
      <BigButton icon="people-outline" label="Personas" sub="Inquilinos, propietarios y más" onPress={() => ir('Personas')} />
      <BigButton icon="document-text-outline" label="Contratos" sub="Alquileres y préstamos" onPress={() => ir('Contratos')} />
      <BigButton icon="construct-outline" label="Mantenimiento" sub="Bitácora, fotos y gastos de trabajos" onPress={() => ir('Mantenimiento')} />
      <BigButton icon="stats-chart-outline" label="Reportes" sub="Cuotas del mes, estado de cuenta y cuadros" onPress={() => ir('Reportes')} />

      <Text style={{ textAlign: 'center', color: C.mute, marginTop: 16, fontSize: 12 }}>Modo desarrollo · sin clave</Text>
    </Screen>
  );
}

const st = StyleSheet.create({
  tile: { flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 14 },
  tileN: { fontSize: 28, fontWeight: '800', color: C.text, letterSpacing: -0.5 },
  tileL: { fontSize: 13, color: C.mute, marginTop: 2 },
  aviso: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10 },
  avisoT: { fontSize: 15, fontWeight: '700' },
  avisoP: { fontSize: 13, color: C.mute, marginTop: 2 },
  sec: { fontSize: 13, fontWeight: '700', color: C.mute, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 14, marginBottom: 8 },
});
