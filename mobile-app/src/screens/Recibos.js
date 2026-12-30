import React, { useEffect, useState, useCallback } from 'react';
import { View } from 'react-native';
import { Screen, Card, Chips, MesFiltro, Btn, Field, Sheet, Pill, H, P, Empty, Loading, C, avisar, Text, useApp } from '../ui';
import FotoPicker from '../foto';
import { CampoFecha } from '../pickers';
import { ultimoRecibo, listRecibos, crearRecibo, editarRecibo, listPropiedades, listTiposServicio, listCuentas, listMediosPago, subirFoto, hoyISO, diasPara, fechaCorta, soles } from '../api';

const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

function estadoVenc(r) {
  if (r.estado_pago === 'pagado') return { tone: 'ok', txt: `Pagado ${r.fecha_pago ? fechaCorta(r.fecha_pago) : ''}` };
  const d = diasPara(r.fecha_vencimiento_recibo);
  if (d === null) return { tone: 'mute', txt: 'Sin fecha de vencimiento' };
  if (d < 0) return { tone: 'bad', txt: `Vencido hace ${-d} día(s)` };
  if (d === 0) return { tone: 'bad', txt: 'Vence HOY' };
  if (d <= 7) return { tone: 'warn', txt: `Vence en ${d} día(s)` };
  return { tone: 'info', txt: `Vence el ${fechaCorta(r.fecha_vencimiento_recibo)}` };
}

export default function Recibos({ volver, params }) {
  const [lista, setLista] = useState(null);
  const [filtro, setFiltro] = useState('pendientes');
  const [tipo, setTipo] = useState('todos');   // tipo de servicio (luz, agua, internet…)
  const { ajustes } = useApp();
  const [mes, setMes] = useState(params?.mes ?? (ajustes.mesActual ? hoyISO().slice(0, 7) : ''));
  const [sheet, setSheet] = useState(params?.nuevo ? { nuevo: true, ini: params.nuevo } : null); // { recibo } | { nuevo:true }

  // Consulta solo el mes elegido (rápido); "Todos los meses" trae todo.
  const cargar = useCallback(async () => { setLista(null); try { setLista(await listRecibos(mes)); } catch (e) { console.error(e); avisar('Error', 'No se pudieron cargar los recibos.'); setLista([]); } }, [mes]);
  useEffect(() => { cargar(); }, [cargar]);

  // Los tipos salen de los recibos que hay, no de una lista fija: si mañana
  // aparece Internet o Gas, el filtro lo muestra solo. Y no se dibuja el chip
  // si hay un solo tipo, porque filtrar por "todo lo que hay" no sirve de nada.
  const tipos = [...new Map((lista ?? []).map((r) => [r.tipo_servicio_id, r.tipo_servicio?.nombre ?? '—'])).entries()]
    .sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'es'));

  const vista = (lista ?? [])
    .filter((r) => (filtro === 'pendientes' ? r.estado_pago !== 'pagado' : r.estado_pago === 'pagado'))
    .filter((r) => !mes || r.periodo === mes)
    .filter((r) => tipo === 'todos' || r.tipo_servicio_id === tipo);
  const ordenada = filtro === 'pendientes' ? vista : [...vista].reverse();

  const totalVista = ordenada.reduce((t, r) => t + Number(r.monto_total_recibo || 0), 0);

  return (
    <Screen title="🧾 Recibos generales" onBack={volver}>
      <Btn label="＋ Registrar un recibo nuevo" onPress={() => setSheet({ nuevo: true })} />
      <Chips options={[{ value: 'pendientes', label: 'Por pagar' }, { value: 'pagados', label: 'Ya pagados' }]} value={filtro} onChange={setFiltro} />
      {tipos.length > 1 ? (
        <Chips small value={tipo} onChange={setTipo}
          options={[{ value: 'todos', label: 'Todos' }, ...tipos.map(([id, nombre]) => ({ value: id, label: nombre }))]} />
      ) : null}
      <MesFiltro value={mes} onChange={setMes} />
      {ordenada.length ? (
        <Text style={{ fontSize: 15, color: C.mute, marginBottom: 8 }}>
          {ordenada.length} recibo(s) · {soles(totalVista)}
        </Text>
      ) : null}
      {lista === null ? <Loading /> : !ordenada.length ? <Empty icon={tipo !== 'todos' ? '🔍' : '🎉'} text={tipo !== 'todos' ? 'Ningún recibo de ese servicio en este periodo. Toca "Todos" para ver el resto.' : (filtro === 'pendientes' ? 'No hay recibos pendientes.' : 'Aún no hay recibos pagados.')} /> : ordenada.map((r) => {
        const e = estadoVenc(r);
        return (
          <Card key={r.id} tone={e.tone === 'bad' ? 'bad' : e.tone === 'warn' ? 'warn' : e.tone === 'ok' ? 'ok' : undefined} onPress={() => setSheet({ recibo: r })}>
            <Text style={{ fontSize: 20, fontWeight: '800' }}>{r.tipo_servicio?.nombre}{r.cuenta_servicio ? ` · ${r.cuenta_servicio.nombre || r.cuenta_servicio.codigo}` : ''}</Text>
            <Text style={{ fontSize: 16, color: C.mute }}>{r.propiedad?.nombre_referencial} · {r.fecha_inicio_consumo ? `Consumo ${fechaCorta(r.fecha_inicio_consumo)}${r.fecha_fin_consumo ? ` → ${fechaCorta(r.fecha_fin_consumo)}` : ''}` : r.periodo}</Text>
            <Text style={{ fontSize: 26, fontWeight: '800', marginVertical: 6 }}>{soles(r.monto_total_recibo)}</Text>
            {r.consumo_total_recibo ? <Text style={{ fontSize: 15, color: C.mute, marginBottom: 6 }}>Consumo {r.consumo_total_recibo} {r.tipo_servicio?.unidad_medida ?? ''} · S/ {(Number(r.monto_total_recibo) / Number(r.consumo_total_recibo)).toFixed(4)} por unidad</Text> : (r.tipo_servicio?.prorrateable_por_consumo !== false ? <Text style={{ fontSize: 15, color: C.bad, marginBottom: 6 }}>⚠️ Falta el consumo total</Text> : null)}
            <Pill tone={e.tone} text={e.txt} />
          </Card>
        );
      })}
      {sheet?.recibo ? <ReciboSheet recibo={sheet.recibo} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); cargar(); }} /> : null}
      {sheet?.nuevo ? <NuevoSheet ini={sheet.ini} mesIni={mes} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); cargar(); }} /> : null}
    </Screen>
  );
}

// Detalle: marcar como pagado, o corregir los datos generales.
function ReciboSheet({ recibo: r, onClose, onSaved }) {
  const [modo, setModo] = useState(r.estado_pago === 'pagado' ? 'ver' : 'pagar');
  const [monto, setMonto] = useState(String(r.monto_total_recibo ?? ''));
  const [consumo, setConsumo] = useState(r.consumo_total_recibo != null ? String(r.consumo_total_recibo) : '');
  const [unidad, setUnidad] = useState('');
  const [venc, setVenc] = useState(r.fecha_vencimiento_recibo ?? '');
  const [notas, setNotas] = useState(r.notas ?? '');
  const [suministro, setSuministro] = useState(r.nro_suministro ?? '');
  const [nroRecibo, setNroRecibo] = useState(r.nro_recibo ?? '');
  const [ini, setIni] = useState(r.fecha_inicio_consumo ?? ''); const [fin, setFin] = useState(r.fecha_fin_consumo ?? '');
  const [fechaPago, setFechaPago] = useState(r.fecha_pago ?? hoyISO());
  const [montoPagado, setMontoPagado] = useState(String(r.monto_pagado ?? r.monto_total_recibo ?? ''));
  const [medio, setMedio] = useState(r.medio_pago ?? 'Efectivo');
  const [medios, setMedios] = useState(['Efectivo', 'Transferencia', 'Yape', 'Plin', 'Depósito']);
  const [nop, setNop] = useState(r.n_operacion ?? '');
  const [foto, setFoto] = useState(null);
  const [fotoRecibo, setFotoRecibo] = useState(null);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { listMediosPago().then(setMedios).catch(() => {}); listTiposServicio().then((t) => setUnidad(t.find((x) => x.id === r.tipo_servicio_id)?.unidad_medida ?? '')).catch(() => {}); }, []);
  const prorrateable = r.tipo_servicio?.prorrateable_por_consumo !== false;

  const run = async (fn, ok) => { setGuardando(true); try { await fn(); avisar('✅ Listo', ok); onSaved(); } catch (e) { console.error(e); avisar('No se pudo guardar', 'Intenta de nuevo.'); } finally { setGuardando(false); } };

  const pagar = () => {
    const m = num(montoPagado);
    if (!Number.isFinite(m) || m <= 0) return avisar('Falta un dato', 'Escribe cuánto pagaste.');
    return run(async () => {
      const comprobante = foto ? await subirFoto(`recibos/${r.propiedad_id}`, foto) : undefined;
      const base = { estado_pago: 'pagado', fecha_pago: fechaPago, ...(comprobante ? { comprobante_pago_url: comprobante } : {}) };
      try { await editarRecibo(r.id, { ...base, monto_pagado: m, medio_pago: medio, n_operacion: nop.trim() || null }); } catch { await editarRecibo(r.id, base); } // sin SQL 35 igual se marca pagado
    }, 'El recibo quedó como pagado.');
  };
  const corregir = () => {
    const m = num(monto);
    if (!Number.isFinite(m) || m <= 0) return avisar('Falta un dato', 'Escribe el monto del recibo.');
    if (ini && fin && fin < ini) return avisar('Revisa las fechas', 'La fecha de fin no puede ser anterior a la de inicio.');
    return run(async () => {
      const foto_recibo_url = fotoRecibo ? await subirFoto(`recibos/${r.propiedad_id}`, fotoRecibo) : undefined;
      const cons = consumo === '' ? null : num(consumo);
      // El mes (periodo) lo da la fecha de inicio del consumo; solo cambia si tocaste esa fecha.
      const periodoNuevo = ini && ini !== (r.fecha_inicio_consumo ?? '') ? { periodo: ini.slice(0, 7) } : {};
      await editarRecibo(r.id, { ...periodoNuevo, fecha_inicio_consumo: ini || null, fecha_fin_consumo: fin || null, monto_total_recibo: m, consumo_total_recibo: cons, precio_unitario: cons > 0 ? Math.round((m / cons) * 10000) / 10000 : null, fecha_vencimiento_recibo: venc || null, nro_suministro: suministro.trim() || null, nro_recibo: nroRecibo.trim() || null, notas: notas.trim() || null, ...(foto_recibo_url ? { foto_recibo_url } : {}) });
    }, 'Los datos del recibo se corrigieron.');
  };
  const reabrir = () => run(() => editarRecibo(r.id, { estado_pago: 'pendiente', fecha_pago: null }), 'El recibo volvió a "por pagar".');

  return (
    <Sheet visible title={`${r.tipo_servicio?.nombre} · ${r.periodo}`} onClose={onClose}
      footer={modo === 'pagar' ? <Btn kind="ok" label={guardando ? 'Guardando…' : '✓ Marcar como pagado'} disabled={guardando} onPress={pagar} />
        : modo === 'editar' ? <Btn label={guardando ? 'Guardando…' : '✓ Guardar cambios'} disabled={guardando} onPress={corregir} />
          : <Btn kind="ghost" label="Volver a poner como 'por pagar'" disabled={guardando} onPress={reabrir} />}>
      <Card>
        <Text style={{ fontSize: 17, color: C.mute }}>{r.propiedad?.nombre_referencial}{r.cuenta_servicio ? ` · ${r.cuenta_servicio.nombre || r.cuenta_servicio.codigo}` : ''}</Text>
        <Text style={{ fontSize: 32, fontWeight: '800' }}>{soles(r.monto_total_recibo)}</Text>
        <Text style={{ color: C.mute }}>Vence: {fechaCorta(r.fecha_vencimiento_recibo)}</Text>
        {r.fecha_inicio_consumo && r.fecha_fin_consumo ? <Text style={{ color: C.mute }}>Consumo: {fechaCorta(r.fecha_inicio_consumo)} → {fechaCorta(r.fecha_fin_consumo)} ({Math.round((new Date(r.fecha_fin_consumo) - new Date(r.fecha_inicio_consumo)) / 86400000)} días)</Text> : null}
        {r.nro_recibo ? <Text style={{ color: C.mute }}>N° de recibo: <Text style={{ fontWeight: '700', color: C.text }}>{r.nro_recibo}</Text></Text> : null}
        {r.nro_suministro ? <Text style={{ color: C.mute }}>N° de suministro: <Text style={{ fontWeight: '700', color: C.text }}>{r.nro_suministro}</Text></Text> : null}
        {r.consumo_total_recibo != null && Number(r.consumo_total_recibo) > 0 ? <Text style={{ color: C.mute }}>Consumo total: {Number(r.consumo_total_recibo)} {unidad}{r.precio_unitario ? ` · S/ ${Number(r.precio_unitario).toFixed(4)} por ${unidad || 'unidad'}` : ''}</Text> : null}
      </Card>
      {r.estado_pago !== 'pagado' ? <Chips options={[{ value: 'pagar', label: '💳 Pagar' }, { value: 'editar', label: '✏️ Corregir datos' }]} value={modo} onChange={setModo} />
        : <Chips options={[{ value: 'ver', label: 'Pagado' }, { value: 'editar', label: '✏️ Corregir datos' }]} value={modo} onChange={setModo} />}
      {modo === 'pagar' ? (
        <>
          <CampoFecha label="Fecha de pago" value={fechaPago} onChange={setFechaPago} />
          <Field label="Monto pagado" value={montoPagado} onChangeText={setMontoPagado} keyboardType="decimal-pad" />
          <P>¿Cómo se pagó?</P><View style={{ height: 6 }} />
          <Chips options={medios.map((m) => ({ value: m, label: m }))} value={medio} onChange={setMedio} />
          <Field label="N° de operación (opcional)" value={nop} onChangeText={setNop} />
          <FotoPicker value={foto} onChange={setFoto} label="Comprobante (foto o PDF, opcional)" />
        </>
      ) : modo === 'editar' ? (
        <>
          <Field label="Monto del recibo" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" />
          {prorrateable ? <Field label={`Consumo total del recibo (${unidad || 'm³ / kWh'})`} value={consumo} onChangeText={setConsumo} keyboardType="decimal-pad" hint={num(consumo) > 0 && num(monto) > 0 ? `Precio por ${unidad || 'unidad'}: ${soles(num(monto) / num(consumo)).replace('S/ ', 'S/ ')} (se calcula solo)` : 'Sirve para calcular el precio por unidad que se cobra a cada inquilino.'} /> : null}
          <Field label="N° de recibo" value={nroRecibo} onChangeText={setNroRecibo} />
          <Field label="N° de suministro" value={suministro} onChangeText={setSuministro} />
          <CampoFecha label="Consumo: fecha de inicio" value={ini} onChange={setIni} opcional />
          <CampoFecha label="Consumo: fecha de fin" value={fin} onChange={setFin} opcional />
          <CampoFecha label="Fecha de vencimiento" value={venc} onChange={setVenc} opcional />
          <Field label="Notas" value={notas} onChangeText={setNotas} multiline />
          <FotoPicker value={fotoRecibo} onChange={setFotoRecibo} label="Recibo (foto o PDF, opcional)" />
        </>
      ) : (
        <Card><P>Pagado el {fechaCorta(r.fecha_pago)}{r.medio_pago ? ` · ${r.medio_pago}` : ''}{r.n_operacion ? ` · Op. ${r.n_operacion}` : ''}</P></Card>
      )}
    </Sheet>
  );
}

function NuevoSheet({ onClose, onSaved, ini, mesIni }) {
  const [props, setProps] = useState([]); const [tipos, setTipos] = useState([]); const [cuentas, setCuentas] = useState([]);
  const [propId, setPropId] = useState(ini?.propId ?? ''); const [tipoId, setTipoId] = useState(ini?.tipoId ?? ''); const [cuentaId, setCuentaId] = useState(''); const [consumo, setConsumo] = useState('');
  const [inicio, setInicio] = useState(''); const [fin, setFin] = useState(''); const [iniTocado, setIniTocado] = useState(false);
  const periodo = inicio ? inicio.slice(0, 7) : ''; // el mes del recibo lo da la fecha de inicio del consumo
  const [monto, setMonto] = useState(''); const [venc, setVenc] = useState('');
  const [foto, setFoto] = useState(null); const [guardando, setGuardando] = useState(false); const [suministro, setSuministro] = useState('');
  const [suministroTocado, setSuministroTocado] = useState(false);
  const [nroRecibo, setNroRecibo] = useState(''); const [finTocado, setFinTocado] = useState(false);
  const sumarMes = (iso) => { const d = new Date(`${iso}T00:00:00`); d.setMonth(d.getMonth() + 1); return d.toISOString().slice(0, 10); };
  useEffect(() => { Promise.all([listPropiedades(), listTiposServicio()]).then(([p, t]) => { setProps(p); setTipos(t); }).catch(() => {}); }, []);
  useEffect(() => { setCuentaId(''); if (propId && tipoId) listCuentas(propId, tipoId).then(setCuentas).catch(() => setCuentas([])); else setCuentas([]); }, [propId, tipoId]);

  // Sugerencias mientras no las hayas escrito tú: n° de suministro (último recibo → n° de cliente de la cuenta)
  // y fecha de INICIO = fecha de FIN del recibo anterior (si no hay dato, queda en blanco).
  useEffect(() => {
    if (!propId || !tipoId) return;
    const cid = cuentaId || (cuentas.length === 1 ? cuentas[0].id : '');
    ultimoRecibo(propId, tipoId, cid).then((u) => {
      const c = cuentas.find((x) => x.id === cid);
      if (!suministroTocado) setSuministro(c?.nro_suministro || u.nro_suministro || c?.nro_cliente || '');
      if (!iniTocado) setInicio(u.fecha_fin_consumo || '');
    });
  }, [propId, tipoId, cuentaId, cuentas, suministroTocado, iniTocado]);

  const tipoSel = tipos.find((t) => t.id === tipoId);
  const prorrateable = tipoSel ? tipoSel.prorrateable_por_consumo !== false : false;
  const unidad = tipoSel?.unidad_medida && tipoSel.unidad_medida !== 'N/A' ? tipoSel.unidad_medida : '';

  const guardar = async () => {
    const m = num(monto);
    if (!propId || !tipoId) return avisar('Falta un dato', 'Elige el inmueble y el servicio.');
    if (!Number.isFinite(m) || m <= 0) return avisar('Falta un dato', 'Escribe el monto del recibo.');
    if (!inicio || !fin) return avisar('Falta un dato', 'Elige las fechas de inicio y fin del consumo.');
    if (fin <= inicio) return avisar('Revisa las fechas', 'La fecha de fin debe ser posterior a la de inicio.');
    if (!nroRecibo.trim()) return avisar('Falta un dato', 'Escribe el N° de recibo.');
    if (cuentas.length > 1 && !cuentaId) return avisar('Falta un dato', 'Este servicio tiene varias cuentas: elige cuál.');
    const cons = consumo === '' ? null : num(consumo);
    if (prorrateable && !(cons > 0)) return avisar('Falta el consumo', `Escribe el consumo total del recibo (${unidad || 'm³ / kWh'}). Sin eso no se puede calcular cuánto cobrar por cada ${unidad || 'unidad'}.`);
    setGuardando(true);
    try {
      const foto_recibo_url = foto ? await subirFoto(`recibos/${propId}`, foto) : null;
      await crearRecibo({ propiedad_id: propId, tipo_servicio_id: tipoId, cuenta_servicio_id: cuentaId || (cuentas.length === 1 ? cuentas[0].id : null), periodo, monto_total_recibo: m, consumo_total_recibo: cons, precio_unitario: cons > 0 ? Math.round((m / cons) * 10000) / 10000 : null, fecha_vencimiento_recibo: venc || null, nro_suministro: suministro.trim() || null, nro_recibo: nroRecibo.trim(), fecha_inicio_consumo: inicio, fecha_fin_consumo: fin, foto_recibo_url });
      avisar('✅ Listo', 'El recibo quedó registrado.'); onSaved();
    } catch (e) { console.error(e); avisar('No se pudo guardar', /uq_recibos_generales_nro_recibo/.test(e.message ?? '') ? 'Ese N° de recibo ya está registrado para esta cuenta.' : /duplicate|unique/i.test(e.message ?? '') ? 'Ya existe un recibo de ese servicio en ese mes.' : 'Revisa los datos e intenta de nuevo.'); } finally { setGuardando(false); }
  };
  return (
    <Sheet visible title="Registrar recibo" onClose={onClose} footer={<Btn kind="ok" label={guardando ? 'Guardando…' : '✓ Guardar recibo'} disabled={guardando} onPress={guardar} />}>
      <H>Inmueble</H><Chips options={props.map((p) => ({ value: p.id, label: p.nombre_referencial }))} value={propId} onChange={setPropId} />
      <H>Servicio</H><Chips options={tipos.map((t) => ({ value: t.id, label: t.nombre }))} value={tipoId} onChange={setTipoId} />
      {cuentas.length > 1 ? <><H>Cuenta</H><Chips options={cuentas.map((c) => ({ value: c.id, label: c.nombre || c.codigo }))} value={cuentaId} onChange={setCuentaId} /></> : null}
      <CampoFecha label="Consumo: fecha de inicio" value={inicio} onChange={(v) => { setIniTocado(true); setInicio(v); if (v && !finTocado) setFin(sumarMes(v)); }} hint={inicio ? `Se registra en el mes de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(inicio.slice(5, 7)) - 1]} ${inicio.slice(0, 4)}. Se sugiere la fecha de fin del recibo anterior.` : 'Se sugiere la fecha de fin del recibo anterior; si no hay, elígela.'} />
      <CampoFecha label="Consumo: fecha de fin" value={fin} onChange={(v) => { setFinTocado(true); setFin(v); }} hint="Se sugiere un mes después; ajústala (±1 o 2 días). Será el inicio del próximo recibo." />
      <Field label="N° de recibo *" value={nroRecibo} onChangeText={setNroRecibo} hint="Como figura en el recibo; no se puede repetir (como el n° de factura)." />
      <Field label="Monto total del recibo" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" />
      {prorrateable ? <Field label={`Consumo total del recibo (${unidad || 'm³ / kWh'}) *`} value={consumo} onChangeText={setConsumo} keyboardType="decimal-pad" hint={num(consumo) > 0 && num(monto) > 0 ? `Precio por ${unidad || 'unidad'}: S/ ${(num(monto) / num(consumo)).toFixed(4)} (se calcula solo)` : 'Está en el recibo. Con esto se calcula el precio por unidad que se cobra a cada inquilino.'} /> : null}
      <Field label="N° de suministro" value={suministro} onChangeText={(v) => { setSuministroTocado(true); setSuministro(v); }} hint="Como figura en el recibo. Se sugiere el del recibo anterior." />
      <CampoFecha label="Fecha de vencimiento (opcional)" value={venc} onChange={setVenc} opcional />
      <FotoPicker value={foto} onChange={setFoto} label="Recibo (foto o PDF, opcional)" />
    </Sheet>
  );
}
