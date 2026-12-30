import React, { useEffect, useState, useCallback } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { CampoFecha } from '../pickers';
import { Screen, Card, Chips, MesFiltro, Btn, Field, Sheet, Pill, H, P, Empty, Loading, C, s, avisar, Text, TextInput } from '../ui';
import ContratoDoc from './ContratoDoc';
import { listContratos, listPersonas, listPropiedades, listSecciones, crearContratoAlquiler, editarContratoAlquiler, editarContratoPrestamo, getContratoAlquilerFull, renovarContratoAlquiler, pendientesRenovar, diasPara, r2, hoyISO, fechaCorta, soles } from '../api';

const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
const estadoTono = (e) => (e === 'vigente' ? 'ok' : e === 'por_vencer' ? 'warn' : e === 'vencido' || e === 'anulado' ? 'bad' : 'mute');
const estadoTxt = (e) => ({ vigente: 'Vigente', por_vencer: 'Por vencer', vencido: 'Vencido', finalizado: 'Finalizado', cancelado: 'Cancelado', anulado: 'Anulado' }[e] ?? e);

export default function Contratos({ volver }) {
  const [lista, setLista] = useState(null);
  const [tipo, setTipo] = useState('todos');
  const [buscar, setBuscar] = useState('');
  const [mes, setMes] = useState('');
  const [sheet, setSheet] = useState(null); // { contrato } | { nuevo:true } | { doc } | { renovar }

  const cargar = useCallback(async () => { try { setLista(await listContratos()); } catch (e) { console.error(e); avisar('Error', 'No se pudieron cargar los contratos.'); setLista([]); } }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const q = buscar.trim().toLowerCase();
  const nombre = (c) => (c.tipo === 'alquiler' ? c.inquilino?.nombre : c.prestatario?.nombre) ?? '';
  // Mes: alquileres que estuvieron vigentes en ese mes; préstamos desembolsados en ese mes.
  const enMes = (c) => {
    if (!mes) return true;
    if (c.tipo === 'prestamo') return (c.fecha_desembolso ?? '').startsWith(mes);
    return (c.fecha_inicio ?? '').slice(0, 7) <= mes && (!c.fecha_fin || c.fecha_fin.slice(0, 7) >= mes);
  };
  const porRenovar = pendientesRenovar(lista ?? []);
  const idsRenovar = new Set(porRenovar.map((c) => c.id));
  const vista = (lista ?? []).filter((c) => (tipo === 'renovar' ? idsRenovar.has(c.id) : (tipo === 'todos' || c.tipo === tipo) && enMes(c)) && (!q || nombre(c).toLowerCase().includes(q)));

  return (
    <Screen title="📄 Contratos" onBack={volver}>
      <Btn label="＋ Nuevo contrato de alquiler" onPress={() => setSheet({ nuevo: true })} />
      {porRenovar.length && tipo !== 'renovar' ? (
        <TouchableOpacity onPress={() => setTipo('renovar')} style={{ backgroundColor: '#FEF3C7', borderColor: '#B45309', borderWidth: 1.5, borderRadius: 14, padding: 14, marginBottom: 12 }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: '#B45309' }}>🔁 {porRenovar.length} contrato(s) por renovar</Text>
          <Text style={{ fontSize: 15, color: '#78350F', marginTop: 2 }}>{porRenovar.slice(0, 4).map((c) => { const d = diasPara(c.fecha_fin); return `${c.inquilino?.nombre ?? '—'} · ${d < 0 ? `venció hace ${-d} día(s)` : d === 0 ? 'vence hoy' : `vence en ${d} día(s)`}`; }).join('\n')}{porRenovar.length > 4 ? `\n… y ${porRenovar.length - 4} más` : ''}</Text>
          <Text style={{ fontSize: 15, fontWeight: '800', color: '#B45309', marginTop: 4 }}>Toca para verlos →</Text>
        </TouchableOpacity>
      ) : null}
      <Chips options={[{ value: 'todos', label: 'Todos' }, { value: 'alquiler', label: 'Alquileres' }, { value: 'prestamo', label: 'Préstamos' }, ...(porRenovar.length ? [{ value: 'renovar', label: `🔁 Por renovar (${porRenovar.length})` }] : [])]} value={tipo} onChange={setTipo} />
      {tipo === 'renovar' ? null : <MesFiltro value={mes} onChange={setMes} />}
      <TextInput style={[s.input, { marginBottom: 12 }]} placeholder="🔍 Buscar por nombre…" placeholderTextColor="#9CA3AF" value={buscar} onChangeText={setBuscar} />
      {lista === null ? <Loading /> : !vista.length ? <Empty text="No se encontraron contratos." /> : vista.map((c) => (
        <Card key={`${c.tipo}${c.id}`} onPress={() => setSheet({ contrato: c })}>
          {c.tipo === 'alquiler' ? (
            <>
              <Text style={{ fontSize: 20, fontWeight: '800' }}>{c.inquilino?.nombre ?? '—'}</Text>
              <Text style={{ fontSize: 16, color: C.mute }}>🏠 {c.seccion?.propiedades?.nombre_referencial} · {c.seccion?.nombre}</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', marginVertical: 4 }}>{soles(c.monto_renta, c.moneda)} <Text style={{ fontSize: 15, color: C.mute, fontWeight: '400' }}>al mes · día {c.dia_vencimiento}</Text></Text>
            </>
          ) : (
            <>
              <Text style={{ fontSize: 20, fontWeight: '800' }}>{c.prestatario?.nombre ?? '—'}</Text>
              <Text style={{ fontSize: 16, color: C.mute }}>💵 Préstamo de {c.prestamista?.nombre ?? '—'}</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', marginVertical: 4 }}>{soles(c.monto, c.moneda)} <Text style={{ fontSize: 15, color: C.mute, fontWeight: '400' }}>en {c.n_cuotas} cuotas</Text></Text>
            </>
          )}
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}><Pill tone="info" text={c.tipo === 'alquiler' ? 'Alquiler' : 'Préstamo'} /><Pill tone={estadoTono(c.estado)} text={estadoTxt(c.estado)} />{idsRenovar.has(c.id) ? <Pill tone="warn" text={`🔁 Renovar · ${fechaCorta(c.fecha_fin)}`} /> : null}</View>
        </Card>
      ))}
      {sheet?.contrato ? <DetalleSheet c={sheet.contrato} porRenovar={idsRenovar.has(sheet.contrato.id)} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); cargar(); }} onDoc={() => setSheet({ doc: sheet.contrato })} onRenovar={() => setSheet({ renovar: sheet.contrato })} /> : null}
      {sheet?.doc ? <ContratoDoc contratoId={sheet.doc.id} titulo={`Contrato — ${sheet.doc.inquilino?.nombre ?? ''}`} onClose={() => setSheet(null)} /> : null}
      {sheet?.renovar ? <RenovarSheet c={sheet.renovar} onClose={() => setSheet(null)} onCreado={(nuevo) => { cargar(); setSheet({ doc: { id: nuevo.id, inquilino: sheet.renovar.inquilino } }); }} /> : null}
      {sheet?.nuevo ? <NuevoAlquilerSheet onClose={() => setSheet(null)} onSaved={() => { setSheet(null); cargar(); }} /> : null}
    </Screen>
  );
}

// Solo campos generales: no se tocan montos, fechas ni estado para no alterar las cuotas ya generadas.
function DetalleSheet({ c, porRenovar, onClose, onSaved, onDoc, onRenovar }) {
  const alq = c.tipo === 'alquiler';
  const [notas, setNotas] = useState(c.notas ?? '');
  const [ocupantes, setOcupantes] = useState(c.n_ocupantes != null ? String(c.n_ocupantes) : '');
  const [deposito, setDeposito] = useState(c.deposito_garantia != null ? String(c.deposito_garantia) : '');
  const [garantia, setGarantia] = useState(c.garantia ?? '');
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    setGuardando(true);
    try {
      if (alq) await editarContratoAlquiler(c.id, { notas: notas.trim() || null, n_ocupantes: ocupantes === '' ? null : Number(ocupantes), deposito_garantia: deposito === '' ? null : num(deposito) });
      else await editarContratoPrestamo(c.id, { notas: notas.trim() || null, garantia: garantia.trim() || null });
      avisar('✅ Listo', 'El contrato se actualizó.'); onSaved();
    } catch (e) { console.error(e); avisar('No se pudo guardar', 'Intenta de nuevo.'); } finally { setGuardando(false); }
  };

  return (
    <Sheet visible title={alq ? 'Contrato de alquiler' : 'Contrato de préstamo'} onClose={onClose} footer={<Btn kind="ok" label={guardando ? 'Guardando…' : '✓ Guardar cambios'} disabled={guardando} onPress={guardar} />}>
      <Card>
        {alq ? (
          <>
            <Text style={{ fontSize: 22, fontWeight: '800' }}>{c.inquilino?.nombre}</Text>
            <P mute>{c.seccion?.propiedades?.nombre_referencial} · {c.seccion?.nombre}</P>
            <P>Renta: {soles(c.monto_renta, c.moneda)} · vence el día {c.dia_vencimiento}</P>
            <P>Desde {fechaCorta(c.fecha_inicio)} hasta {fechaCorta(c.fecha_fin)}</P>
          </>
        ) : (
          <>
            <Text style={{ fontSize: 22, fontWeight: '800' }}>{c.prestatario?.nombre}</Text>
            <P mute>Prestamista: {c.prestamista?.nombre}</P>
            <P>Monto: {soles(c.monto, c.moneda)} · {c.n_cuotas} cuotas</P>
            <P>Interés: {c.tasa_valor}% {c.tasa_tipo} · desembolso {fechaCorta(c.fecha_desembolso)}</P>
          </>
        )}
        <View style={{ marginTop: 6 }}><Pill tone={estadoTono(c.estado)} text={estadoTxt(c.estado)} /></View>
      </Card>
      {alq ? (
        <>
          <Btn label="📄 Generar contrato (PDF)" onPress={onDoc} />
          <Btn kind={porRenovar ? 'ok' : 'ghost'} label={porRenovar ? '🔁 Renovar contrato (pendiente)' : '🔁 Renovar contrato'} onPress={onRenovar} />
        </>
      ) : null}
      <H>Datos que puedes corregir</H>
      {alq ? (
        <>
          <Field label="N° de ocupantes" value={ocupantes} onChangeText={(v) => setOcupantes(v.replace(/\D/g, ''))} keyboardType="number-pad" />
          <Field label="Depósito de garantía" value={deposito} onChangeText={setDeposito} keyboardType="decimal-pad" />
        </>
      ) : <Field label="Garantía" value={garantia} onChangeText={setGarantia} multiline />}
      <Field label="Notas" value={notas} onChangeText={setNotas} multiline />
      <P mute style={{ fontSize: 15 }}>Para cambiar montos, fechas o el cronograma usa la página web, así no se desordenan las cuotas.</P>
    </Sheet>
  );
}

function NuevoAlquilerSheet({ onClose, onSaved }) {
  const [personas, setPersonas] = useState([]); const [buscar, setBuscar] = useState('');
  const [props, setProps] = useState([]); const [secciones, setSecciones] = useState([]);
  const [inqId, setInqId] = useState(''); const [propId, setPropId] = useState(''); const [secId, setSecId] = useState('');
  const [monto, setMonto] = useState(''); const [moneda, setMoneda] = useState('PEN'); const [dia, setDia] = useState('1');
  const [inicio, setInicio] = useState(hoyISO()); const [fin, setFin] = useState(''); const [deposito, setDeposito] = useState(''); const [ocupantes, setOcupantes] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => { listPropiedades().then(setProps).catch(() => {}); }, []);
  useEffect(() => { const t = setTimeout(() => listPersonas(buscar.trim()).then((l) => setPersonas(l.slice(0, 12))).catch(() => {}), 250); return () => clearTimeout(t); }, [buscar]);
  useEffect(() => { setSecId(''); if (propId) listSecciones(propId).then(setSecciones).catch(() => setSecciones([])); else setSecciones([]); }, [propId]);

  const guardar = async () => {
    const m = num(monto); const d = Number(dia);
    if (!inqId) return avisar('Falta un dato', 'Elige al inquilino.');
    if (!secId) return avisar('Falta un dato', 'Elige el inmueble y el espacio a alquilar.');
    if (!Number.isFinite(m) || m <= 0) return avisar('Falta un dato', 'Escribe el monto de la renta mensual.');
    if (!(d >= 1 && d <= 31)) return avisar('Revisa el día', 'El día de vencimiento debe estar entre 1 y 31.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return avisar('Revisa la fecha', 'Usa el formato AAAA-MM-DD.');
    if (fin && !/^\d{4}-\d{2}-\d{2}$/.test(fin)) return avisar('Revisa la fecha', 'La fecha final usa el formato AAAA-MM-DD.');
    setGuardando(true);
    try {
      await crearContratoAlquiler({ seccion_id: secId, inquilino_id: inqId, monto_renta: m, moneda, dia_vencimiento: d, fecha_inicio: inicio, fecha_fin: fin || null, deposito_garantia: deposito ? num(deposito) : null, renovacion_automatica: false, n_ocupantes: ocupantes ? Number(ocupantes) : null });
      avisar('✅ Contrato creado', 'Las cuotas mensuales se generaron solas.'); onSaved();
    } catch (e) { console.error(e); avisar('No se pudo crear', 'Revisa los datos e intenta de nuevo.'); } finally { setGuardando(false); }
  };

  return (
    <Sheet visible title="Nuevo contrato de alquiler" onClose={onClose} footer={<Btn kind="ok" label={guardando ? 'Guardando…' : '✓ Crear contrato'} disabled={guardando} onPress={guardar} />}>
      <H>1. ¿Quién alquila?</H>
      <TextInput style={[s.input, { marginBottom: 10 }]} placeholder="🔍 Buscar persona…" placeholderTextColor="#9CA3AF" value={buscar} onChangeText={setBuscar} />
      <Chips options={personas.map((p) => ({ value: p.id, label: p.nombre }))} value={inqId} onChange={setInqId} />
      <H>2. ¿Qué inmueble?</H>
      <Chips options={props.map((p) => ({ value: p.id, label: p.nombre_referencial }))} value={propId} onChange={setPropId} />
      {propId ? <><H>3. ¿Qué espacio?</H><Chips options={secciones.map((x) => ({ value: x.id, label: `${x.nombre}${x.estado && x.estado !== 'disponible' ? ` (${x.estado})` : ''}` }))} value={secId} onChange={setSecId} /></> : null}
      <H>4. Condiciones</H>
      <Chips options={[{ value: 'PEN', label: 'Soles (S/)' }, { value: 'USD', label: 'Dólares (US$)' }]} value={moneda} onChange={setMoneda} />
      <Field label="Renta mensual" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" />
      <Field label="Día de vencimiento cada mes" value={dia} onChangeText={(v) => setDia(v.replace(/\D/g, ''))} keyboardType="number-pad" />
      <CampoFecha label="Fecha de inicio" value={inicio} onChange={setInicio} />
      <CampoFecha label="Fecha final (opcional)" value={fin} onChange={setFin} opcional />
      <Field label="Depósito de garantía (opcional)" value={deposito} onChangeText={setDeposito} keyboardType="decimal-pad" />
      <Field label="N° de ocupantes (opcional)" value={ocupantes} onChangeText={(v) => setOcupantes(v.replace(/\D/g, ''))} keyboardType="number-pad" />
    </Sheet>
  );
}

// Renovación: contrato NUEVO que jala los datos del anterior (inquilino, espacios, aval, servicios fijos, día de pago, garantía…).
function RenovarSheet({ c, onClose, onCreado }) {
  const [prev, setPrev] = useState(null);
  const [inicio, setInicio] = useState(c.fecha_fin ?? hoyISO()); const [fin, setFin] = useState('');
  const [renta, setRenta] = useState(String(c.monto_renta ?? '')); const [dia, setDia] = useState(String(c.dia_vencimiento ?? '1'));
  const [deposito, setDeposito] = useState(c.deposito_garantia != null ? String(c.deposito_garantia) : ''); const [ocupantes, setOcupantes] = useState(c.n_ocupantes != null ? String(c.n_ocupantes) : '');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    getContratoAlquilerFull(c.id).then((p) => {
      setPrev(p);
      // Misma duración que el contrato anterior (por defecto), contando desde el nuevo inicio.
      if (p.fecha_inicio && p.fecha_fin) {
        const a = new Date(`${p.fecha_inicio}T00:00:00`); const b = new Date(`${p.fecha_fin}T00:00:00`); const n = new Date(`${c.fecha_fin ?? p.fecha_fin}T00:00:00`);
        const meses = Math.max(1, Math.round((b - a) / (30.44 * 86400000)));
        const f = new Date(n.getFullYear(), n.getMonth() + meses, n.getDate()); setFin(`${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`);
      }
    }).catch(() => { avisar('Error', 'No se pudo leer el contrato anterior.'); onClose(); });
  }, []);

  const aplicar = (pct) => setRenta(String(r2(Number(c.monto_renta) * (1 + pct / 100))));
  const crear = async () => {
    const m = num(renta); const d = Number(dia);
    if (!Number.isFinite(m) || m <= 0) return avisar('Falta un dato', 'Escribe la nueva renta mensual.');
    if (!(d >= 1 && d <= 31)) return avisar('Revisa el día', 'El día de vencimiento debe estar entre 1 y 31.');
    if (!inicio) return avisar('Falta un dato', 'Elige la fecha de inicio del nuevo contrato.');
    if (fin && fin <= inicio) return avisar('Revisa las fechas', 'La fecha final debe ser posterior a la de inicio.');
    setGuardando(true);
    try {
      const nuevo = await renovarContratoAlquiler(prev, { inicio, fin, renta: m, dia: d, deposito: deposito === '' ? null : num(deposito), ocupantes: ocupantes === '' ? null : Number(ocupantes) });
      avisar('✅ Contrato renovado', 'Se creó el contrato nuevo y se generaron sus cuotas. Ahora puedes generar el documento.'); onCreado(nuevo);
    } catch (e) { console.error(e); avisar('No se pudo renovar', 'Revisa los datos (¿ya existe un contrato en esas fechas para este espacio?) e intenta de nuevo.'); } finally { setGuardando(false); }
  };

  return (
    <Sheet visible title="Renovar contrato" onClose={onClose} footer={<Btn kind="ok" label={guardando ? 'Creando…' : '✓ Crear contrato renovado'} disabled={guardando || !prev} onPress={crear} />}>
      <Card>
        <Text style={{ fontSize: 20, fontWeight: '800' }}>{c.inquilino?.nombre}</Text>
        <P mute>{c.seccion?.propiedades?.nombre_referencial} · {c.seccion?.nombre}</P>
        <P>Contrato anterior: {fechaCorta(c.fecha_inicio)} → {fechaCorta(c.fecha_fin)} · {soles(c.monto_renta, c.moneda)}</P>
        {prev ? <P mute style={{ fontSize: 15 }}>Se copian: inquilino, espacios{prev.aval_id ? ', aval' : ''}{prev.servicios_fijos?.length ? `, ${prev.servicios_fijos.length} servicio(s) fijo(s)` : ''}, día de pago, garantía y datos del documento.</P> : null}
      </Card>
      <H>Nuevo periodo</H>
      <CampoFecha label="Fecha de inicio" value={inicio} onChange={setInicio} hint="Por defecto, el día en que termina el contrato anterior." />
      <CampoFecha label="Fecha final" value={fin} onChange={setFin} opcional hint="Por defecto, la misma duración que el contrato anterior." />
      <H>Renta</H>
      <Chips small options={[{ value: 0, label: 'Misma renta' }, { value: 5, label: '+5%' }, { value: 10, label: '+10%' }]} value={null} onChange={aplicar} />
      <Field label="Nueva renta mensual" value={renta} onChangeText={setRenta} keyboardType="decimal-pad" />
      <Field label="Día de vencimiento cada mes" value={dia} onChangeText={(v) => setDia(v.replace(/\D/g, ''))} keyboardType="number-pad" />
      <Field label="Depósito de garantía" value={deposito} onChangeText={setDeposito} keyboardType="decimal-pad" />
      <Field label="N° de ocupantes" value={ocupantes} onChangeText={(v) => setOcupantes(v.replace(/\D/g, ''))} keyboardType="number-pad" />
    </Sheet>
  );
}
