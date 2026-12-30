import React, { useEffect, useState, useRef } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Screen, Card, Chips, Btn, Pill, H, P, Empty, Loading, C, s, avisar, Text, TextInput } from '../ui';
import CuadroConsumo from '../CuadroConsumo';
import { listPropiedades, listTiposServicio, hoyISO, soles } from '../api';
import { getConfigReportes, filasPorPagar, listInquilinos, filasServicios, filasAlquiler, filasInquilino, cuadrosConsumo } from '../reportes-api';
import { modeloReporte, exportarPDF, exportarXLSX, compartirPNG, limpio, exportarHtmlPDF } from '../reporte-export';
import { coberturaMes } from '../cobertura-api';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const mover = (p, d) => { const [y, m] = p.split('-').map(Number); const x = new Date(y, m - 1 + d, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };
const nombreMes = (p) => `${MESES[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;
const colorServicio = (n) => { const x = (n || '').toLowerCase(); return x.includes('agua') ? '#2563EB' : x.includes('luz') ? '#D97706' : '#374151'; };

export default function Reportes({ volver, params }) {
  const [tab, setTab] = useState(params?.tab ?? 'servicios');
  const [periodo, setPeriodo] = useState(params?.periodo ?? hoyISO().slice(0, 7));
  const [props, setProps] = useState([]); const [tipos, setTipos] = useState([]); const [cfg, setCfg] = useState({ acento: '#1B3A5C', lineas: '#D1D5DB' });
  useEffect(() => { Promise.all([listPropiedades(), listTiposServicio(), getConfigReportes()]).then(([p, t, c]) => { setProps(p); setTipos(t.filter((x) => x.prorrateable_por_consumo !== false)); setCfg(c); }).catch(() => avisar('Error', 'No se pudieron cargar los filtros.')); }, []);

  return (
    <Screen title="📊 Reportes" onBack={volver}>
      <Chips small options={[{ value: 'servicios', label: 'Servicios' }, { value: 'alquiler', label: 'Alquiler' }, { value: 'inquilino', label: 'Por inquilino' }, { value: 'cuadros', label: 'Cuadros de consumo' }, { value: 'porpagar', label: '🧾 Por pagar' }, { value: 'cobertura', label: '⚖️ Cobertura de recibos' }]} value={tab} onChange={setTab} />
      {tab !== 'inquilino' && tab !== 'porpagar' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <TouchableOpacity onPress={() => setPeriodo(mover(periodo, -1))} style={{ padding: 10 }}><Text style={{ fontSize: 28, color: C.primary }}>‹</Text></TouchableOpacity>
          <Text style={{ fontSize: 21, fontWeight: '800' }}>{nombreMes(periodo)}</Text>
          <TouchableOpacity onPress={() => setPeriodo(mover(periodo, 1))} style={{ padding: 10 }}><Text style={{ fontSize: 28, color: C.primary }}>›</Text></TouchableOpacity>
        </View>
      ) : null}
      {tab === 'servicios' || tab === 'alquiler' ? <Consolidado key={tab} tipo={tab} periodo={periodo} props={props} tipos={tipos} cfg={cfg} /> : null}
      {tab === 'inquilino' ? <PorInquilino periodo={periodo} setPeriodo={setPeriodo} cfg={cfg} /> : null}
      {tab === 'cobertura' ? <Cobertura key={periodo} periodo={periodo} /> : null}
      {tab === 'porpagar' ? <PorPagar props={props} cfg={cfg} /> : null}
      {tab === 'cuadros' ? <Cuadros periodo={periodo} props={props} tipos={tipos} cfg={cfg} inicial={params} /> : null}
    </Screen>
  );
}

// Vista previa + descargas (PDF / Excel) del modelo del reporte.
function Resultado({ modelo, nombre }) {
  const [busy, setBusy] = useState('');
  const [paso, setPaso] = useState('');
  const run = async (k, fn) => { setBusy(k); setPaso('Preparando…'); try { await fn(modelo, nombre, setPaso); } catch (e) { console.error(e); avisar('No se pudo generar', e?.message ?? 'Intenta de nuevo.'); } finally { setBusy(''); setPaso(''); } };
  const imp = modelo.rows.find((r) => r.k === 'total')?.imp ?? modelo.rows.find((r) => r.k === 'total-plano')?.totales.importe ?? 0;
  const sal = modelo.rows.find((r) => r.k === 'total')?.sal ?? modelo.rows.find((r) => r.k === 'total-plano')?.totales.saldo ?? 0;
  if (!modelo.nFilas) return <Empty text="No hay cuotas para ese filtro." />;
  return (
    <View>
      <Card accent={modelo.acento}>
        <Text style={{ fontSize: 19, fontWeight: '800' }}>{modelo.titulo}</Text>
        <Text style={{ color: C.mute, fontSize: 15 }}>{modelo.etiqueta} · {modelo.alcance}</Text>
        <Text style={{ fontSize: 15, marginTop: 6 }}>{modelo.nFilas} cuota(s) · Importe {soles(imp)}</Text>
        <Text style={{ fontSize: 22, fontWeight: '800', color: sal > 0.009 ? C.bad : C.ok }}>Saldo {soles(sal)}</Text>
      </Card>
      <Btn label={busy === 'pdf' ? paso : '📄 Descargar PDF'} disabled={!!busy} onPress={() => run('pdf', exportarPDF)} />
      <Btn kind="ghost" label={busy === 'xlsx' ? paso : '📊 Descargar Excel'} disabled={!!busy} onPress={() => run('xlsx', exportarXLSX)} />
      <H>Vista previa</H>
      {modelo.rows.map((r, i) => {
        if (r.k === 'grupo') return <Text key={i} style={{ fontSize: 17, fontWeight: '800', color: modelo.acento, marginTop: 10, borderLeftWidth: 4, borderLeftColor: modelo.acento, paddingLeft: 8 }}>{r.texto}</Text>;
        if (r.k === 'fila') {
          const c = r.celdas; const agr = modelo.tipo === 'agrupado';
          const est = agr ? c[4] : null;
          return (
            <View key={i} style={{ backgroundColor: '#fff', borderRadius: 10, padding: 10, marginTop: 6, borderWidth: 1, borderColor: C.line }}>
              <Text style={{ fontSize: 16, fontWeight: '700' }}>{agr ? c[0].v : c[2].v}</Text>
              <Text style={{ color: C.mute, fontSize: 14 }}>{agr ? `${c[1].v} · ${c[2].v}` : `${c[0].v} · ${c[1].v}`} · {agr ? c[3].v : c[3].v}</Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                <Text style={{ fontSize: 15 }}>Importe {soles(c[agr ? 5 : 4].v)}</Text>
                <Text style={{ fontSize: 15, fontWeight: '800', color: c[agr ? 6 : 5].tono === 'bad' ? C.bad : C.ok }}>Saldo {soles(c[agr ? 6 : 5].v)}</Text>
              </View>
              {est ? <Text style={{ fontSize: 14, fontWeight: '700', color: est.tono === 'bad' ? C.bad : est.tono === 'ok' ? C.ok : C.mute }}>{est.v}</Text> : null}
            </View>
          );
        }
        return null;
      })}
    </View>
  );
}

function Consolidado({ tipo, periodo, props, tipos, cfg }) {
  const [filtro, setFiltro] = useState('');
  const [alcance, setAlcance] = useState('todas');
  const [modelo, setModelo] = useState(null); const [cargando, setCargando] = useState(false);
  useEffect(() => { setModelo(null); }, [periodo, filtro, alcance]);

  const generar = async () => {
    setCargando(true);
    try {
      const soloPendientes = alcance === 'pendientes';
      const filas = tipo === 'servicios' ? await filasServicios({ periodo, tipoServicioId: filtro, soloPendientes }) : await filasAlquiler({ periodo, propiedadId: filtro, soloPendientes });
      const lista = tipo === 'servicios' ? tipos : props;
      const et = filtro ? (lista.find((x) => x.id === filtro)?.nombre ?? lista.find((x) => x.id === filtro)?.nombre_referencial) : (tipo === 'servicios' ? 'Agua y Luz (todos)' : 'Todos los edificios');
      setModelo(modeloReporte('agrupado', filas, { titulo: tipo === 'servicios' ? 'CUOTAS POR COBRAR — SERVICIOS' : 'CUOTAS POR COBRAR — ALQUILER', etiqueta: et, alcance: soloPendientes ? 'Solo pendientes de cobrar' : 'Todas (incluye pagadas)', periodoTxt: `Mes ${periodo.slice(5)}/${periodo.slice(0, 4)}`, detalleLabel: tipo === 'servicios' ? 'Servicio' : 'Concepto', acento: cfg.acento }));
    } catch (e) { console.error(e); avisar('Error', 'No se pudo generar el reporte.'); } finally { setCargando(false); }
  };
  const opciones = tipo === 'servicios' ? tipos.map((t) => ({ value: t.id, label: t.nombre })) : props.map((p) => ({ value: p.id, label: p.nombre_referencial }));
  return (
    <View>
      <Text style={{ fontSize: 16, fontWeight: '800', marginBottom: 6 }}>{tipo === 'servicios' ? 'Servicio' : 'Edificio'}</Text>
      <Chips small options={[{ value: '', label: tipo === 'servicios' ? 'Agua y Luz' : 'Todos' }, ...opciones]} value={filtro} onChange={setFiltro} />
      <Text style={{ fontSize: 16, fontWeight: '800', marginBottom: 6 }}>Alcance</Text>
      <Chips small options={[{ value: 'todas', label: 'Todas (con pagadas)' }, { value: 'pendientes', label: 'Solo pendientes' }]} value={alcance} onChange={setAlcance} />
      <Btn label={cargando ? 'Generando…' : 'Generar reporte'} disabled={cargando} onPress={generar} />
      {cargando ? <Loading /> : modelo ? <Resultado modelo={modelo} nombre={`reporte-cuotas-${tipo}-${periodo}`} /> : null}
    </View>
  );
}

// Recibos generales (luz, agua, wifi, celular…) que TÚ debes pagar: todos los pendientes.
function PorPagar({ props, cfg }) {
  const [propId, setPropId] = useState(''); const [alcance, setAlcance] = useState('todos');
  const [modelo, setModelo] = useState(null); const [cargando, setCargando] = useState(false);
  useEffect(() => { setModelo(null); }, [propId, alcance]);
  const generar = async () => {
    setCargando(true);
    try {
      const filas = await filasPorPagar({ propiedadId: propId, soloVencidos: alcance === 'vencidos' });
      const et = propId ? props.find((p) => p.id === propId)?.nombre_referencial : 'Todos los inmuebles';
      setModelo(modeloReporte('agrupado', filas, { titulo: 'RECIBOS POR PAGAR', etiqueta: et, alcance: alcance === 'vencidos' ? 'Solo vencidos' : 'Todos los pendientes', periodoTxt: `Al ${hoyISO().split('-').reverse().join('/')}`, detalleLabel: 'Servicio', acento: cfg.acento, col0: 'Cuenta / suministro', col1: 'Periodo de consumo' }));
    } catch (e) { console.error(e); avisar('Error', 'No se pudo generar el reporte.'); } finally { setCargando(false); }
  };
  return (
    <View>
      <Text style={{ fontSize: 16, fontWeight: '800', marginBottom: 6 }}>Inmueble</Text>
      <Chips small options={[{ value: '', label: 'Todos' }, ...props.map((p) => ({ value: p.id, label: p.nombre_referencial }))]} value={propId} onChange={setPropId} />
      <Text style={{ fontSize: 16, fontWeight: '800', marginBottom: 6 }}>Alcance</Text>
      <Chips small options={[{ value: 'todos', label: 'Todos los pendientes' }, { value: 'vencidos', label: 'Solo vencidos' }]} value={alcance} onChange={setAlcance} />
      <Btn label={cargando ? 'Generando…' : 'Generar reporte'} disabled={cargando} onPress={generar} />
      {cargando ? <Loading /> : modelo ? <Resultado modelo={modelo} nombre="recibos-por-pagar" /> : null}
    </View>
  );
}

function PorInquilino({ periodo, setPeriodo, cfg }) {
  const [lista, setLista] = useState([]); const [buscar, setBuscar] = useState('');
  const [inqId, setInqId] = useState(''); const [alcance, setAlcance] = useState('deuda'); const [incluir, setIncluir] = useState('todo'); const [soloMes, setSoloMes] = useState(false);
  const [filas, setFilas] = useState(null); const [cargando, setCargando] = useState(false);
  useEffect(() => { listInquilinos().then(setLista).catch(() => {}); }, []);
  useEffect(() => { setFilas(null); }, [inqId, alcance]);

  const q = buscar.trim().toLowerCase();
  const vis = lista.filter((p) => !q || p.nombre.toLowerCase().includes(q)).slice(0, 14);
  const nombre = lista.find((p) => p.id === inqId)?.nombre ?? '';

  const generar = async () => {
    if (!inqId) return avisar('Falta un dato', 'Elige un inquilino.');
    setCargando(true);
    try { setFilas(await filasInquilino({ inquilinoId: inqId, soloConDeuda: alcance === 'deuda' })); } catch (e) { console.error(e); avisar('Error', 'No se pudo generar el reporte.'); } finally { setCargando(false); }
  };
  const filtradas = (filas ?? []).filter((f) => incluir === 'todo' || f.origen === incluir).filter((f) => !soloMes || (f.fechaVencimiento ?? '').startsWith(periodo));
  const modelo = filas ? modeloReporte('inquilino', filtradas, { titulo: 'ESTADO DE CUENTA', etiqueta: nombre, alcance: { todo: 'Renta + Servicios', alquiler: 'Solo renta', servicio: 'Solo servicios' }[incluir], periodoTxt: soloMes ? `Mes ${periodo.slice(5)}/${periodo.slice(0, 4)}` : 'Todos los meses', acento: cfg.acento }) : null;

  return (
    <View>
      <Text style={{ fontSize: 16, fontWeight: '800', marginBottom: 6 }}>Inquilino</Text>
      <TextInput style={[s.input, { marginBottom: 8 }]} placeholder="🔍 Buscar inquilino…" placeholderTextColor="#9CA3AF" value={buscar} onChangeText={setBuscar} />
      <Chips small options={vis.map((p) => ({ value: p.id, label: p.nombre }))} value={inqId} onChange={setInqId} />
      <Chips small options={[{ value: 'deuda', label: 'Solo con deuda' }, { value: 'todo', label: 'Todo el historial' }]} value={alcance} onChange={setAlcance} />
      <Chips small options={[{ value: 'todo', label: 'Renta + Servicios' }, { value: 'alquiler', label: 'Solo renta' }, { value: 'servicio', label: 'Solo servicios' }]} value={incluir} onChange={setIncluir} />
      <Chips small options={[{ value: false, label: 'Todos los meses' }, { value: true, label: `Solo ${periodo}` }]} value={soloMes} onChange={setSoloMes} />
      {soloMes ? <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}><Btn small kind="ghost" label="‹ Mes anterior" onPress={() => setPeriodo(mover(periodo, -1))} /><Btn small kind="ghost" label="Mes siguiente ›" onPress={() => setPeriodo(mover(periodo, 1))} /></View> : null}
      <Btn label={cargando ? 'Generando…' : 'Generar estado de cuenta'} disabled={cargando} onPress={generar} />
      {cargando ? <Loading /> : modelo ? <Resultado modelo={modelo} nombre={`estado-cuenta-${limpio(nombre)}`} /> : null}
    </View>
  );
}

function CuadroItem({ grupo, lineas }) {
  const ref = useRef(null); const [busy, setBusy] = useState(false);
  const [paso, setPaso] = useState('');
  const compartir = async () => { setBusy(true); setPaso('Preparando…'); try { await compartirPNG(ref, `cuadro-${grupo.tipoServicioNombre}-${grupo.inquilinoNombre ?? grupo.seccionNombre}-${grupo.periodo}`, setPaso); } catch (e) { console.error(e); avisar('No se pudo generar', e?.message ?? 'Intenta de nuevo.'); } finally { setBusy(false); } };
  return (
    <View style={{ marginBottom: 16 }}>
      <CuadroConsumo ref={ref} grupo={grupo} lineas={lineas} />
      <View style={{ height: 8 }} />
      <Btn kind="ok" small label={busy ? paso : '📷 Descargar imagen (PNG)'} disabled={busy} onPress={compartir} />
    </View>
  );
}

function Cuadros({ periodo, props, tipos, cfg, inicial }) {
  const [propId, setPropId] = useState(inicial?.propId ?? ''); const [tipoId, setTipoId] = useState(inicial?.tipoId ?? '');
  const [grupos, setGrupos] = useState(null);
  useEffect(() => { setGrupos(null); }, [periodo, propId, tipoId]);
  useEffect(() => { if (!propId && props[0]) setPropId(props[0].id); }, [props, propId]);
  useEffect(() => {
    if (!propId) return; let vivo = true; setGrupos(null);
    cuadrosConsumo({ periodo, propiedadId: propId, tipoServicioId: tipoId }).then((g) => vivo && setGrupos(g)).catch((e) => { console.error(e); if (vivo) { setGrupos([]); avisar('Error', 'No se pudieron cargar los cuadros.'); } });
    return () => { vivo = false; };
  }, [periodo, propId, tipoId]);
  return (
    <View>
      <Text style={{ fontSize: 16, fontWeight: '800', marginBottom: 6 }}>Inmueble</Text>
      <Chips small options={props.map((p) => ({ value: p.id, label: p.nombre_referencial }))} value={propId} onChange={setPropId} />
      <Text style={{ fontSize: 16, fontWeight: '800', marginBottom: 6 }}>Servicio</Text>
      <Chips small options={[{ value: '', label: 'Todos' }, ...tipos.map((t) => ({ value: t.id, label: t.nombre, color: colorServicio(t.nombre) }))]} value={tipoId} onChange={setTipoId} />
      {grupos === null ? <Loading /> : !grupos.length ? <Empty text="No hay cuadros de consumo calculados para ese mes." /> : (
        <>
          <P mute>{grupos.length} cuadro(s) de consumo</P><View style={{ height: 8 }} />
          {grupos.map((g) => <CuadroItem key={g.key} grupo={g} lineas={cfg.lineas} />)}
        </>
      )}
    </View>
  );
}

/* ---------------------- Cobertura: ¿lo cobrado cubre los recibos generales? ---------------------- */
const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tonoDif = (d) => (d > 0.01 ? C.bad : d < -0.01 ? C.ok : C.mute);
const textoDif = (d) => (d > 0.01 ? `Falta ${soles(d)} (lo asumes tú)` : d < -0.01 ? `Sobra ${soles(-d)} (cobrado de más)` : 'Cubre exacto');

function htmlCobertura(d, cfg) {
  const fila = (cs, st = '') => `<tr style="${st}">${cs.map(([v, a, b]) => `<td style="text-align:${a || 'left'};${b ? 'font-weight:700;' : ''}">${v}</td>`).join('')}</tr>`;
  const cuerpo = d.items.map((x) => [
    fila([[esc(`${x.servicio} · ${x.inmueble}${x.cuenta ? ' · ' + x.cuenta : ''}`), 'left', 1], ['Recibo', 'right'], [soles(x.recibo), 'right', 1], [x.calculado ? soles(x.facturado) : '—', 'right'], [x.calculado ? soles(x.dif) : '—', 'right', 1], [x.calculado ? soles(x.cobrado) : '—', 'right']], 'background:#F3F4F6;border-top:1px solid #9CA3AF'),
    ...x.filas.map((f) => fila([[`&nbsp;&nbsp;${esc(f.inquilino)} — ${esc(f.seccion)}`], [''], [''], [soles(f.importe), 'right'], [''], [soles(f.cobrado), 'right']])),
  ].join('')).join('');
  return `<html><head><meta charset="utf-8"><style>@page{margin:18px}body{font-family:Arial;font-size:10px;color:#111}table{width:100%;border-collapse:collapse}th{background:${cfg.acento};color:#fff;padding:6px;text-align:right}th:first-child{text-align:left}td{padding:5px;border-bottom:1px solid #E5E7EB}</style></head><body>
  <div style="font-size:18px;font-weight:800">COBERTURA DE RECIBOS GENERALES</div><div style="color:#4B5563;margin-bottom:8px">${esc(d.periodo)} · lo cobrado a inquilinos vs lo pagado en los recibos</div>
  <table><thead><tr><th>Recibo / inquilino</th><th></th><th>Recibo</th><th>Facturado</th><th>Diferencia</th><th>Cobrado</th></tr></thead><tbody>${cuerpo}
  ${fila([['TOTAL', 'left', 1], [''], [soles(d.total.recibo), 'right', 1], [soles(d.total.facturado), 'right', 1], [soles(d.total.dif), 'right', 1], [soles(d.total.cobrado), 'right', 1]], 'background:#E5E7EB;border-top:2px solid #111')}</tbody></table>
  <p style="color:#6B7280">Diferencia = recibo − facturado. Positivo: lo asume el propietario. Negativo: se cobró de más.</p></body></html>`;
}

function Cobertura({ periodo }) {
  const [d, setD] = useState(null); const [abierto, setAbierto] = useState({}); const [busy, setBusy] = useState(''); const [cfg, setCfg] = useState({ acento: '#1B3A5C' });
  useEffect(() => { getConfigReportes().then(setCfg).catch(() => {}); coberturaMes(periodo).then(setD).catch((e) => { console.error(e); avisar('Error', 'No se pudo calcular la cobertura.'); setD({ periodo, items: [], total: { recibo: 0, facturado: 0, cobrado: 0, dif: 0, cobertura: null }, porServicio: [], huerfanos: [] }); }); }, [periodo]);
  if (!d) return <Loading />;
  if (!d.items.length) return <Empty icon="🧾" text="No hay recibos generales de luz/agua en este mes." />;
  const t = d.total;
  const pdf = async () => { setBusy('Creando…'); try { await exportarHtmlPDF(htmlCobertura(d, cfg), `cobertura-recibos-${periodo}`, setBusy, { width: 595, height: 842 }); } catch (e) { console.error(e); avisar('No se pudo generar', e?.message ?? 'Intenta de nuevo.'); } finally { setBusy(''); } };
  return (
    <View>
      <Card accent={t.dif > 0.01 ? C.bad : C.ok}>
        <Text style={{ fontSize: 17, fontWeight: '800' }}>Resumen del mes</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
          <View><Text style={{ color: C.mute, fontSize: 14 }}>Pagas en recibos</Text><Text style={{ fontSize: 19, fontWeight: '800' }}>{soles(t.recibo)}</Text></View>
          <View><Text style={{ color: C.mute, fontSize: 14 }}>Cobras (facturado)</Text><Text style={{ fontSize: 19, fontWeight: '800' }}>{soles(t.facturado)}</Text></View>
        </View>
        <Text style={{ fontSize: 22, fontWeight: '800', color: tonoDif(t.dif), marginTop: 8 }}>{textoDif(t.dif)}</Text>
        <Text style={{ color: C.mute, fontSize: 15 }}>Cobertura {t.cobertura ?? '—'}% · ya cobrado {soles(t.cobrado)} · por cobrar {soles(t.facturado - t.cobrado)}</Text>
        {d.porServicio.length > 1 ? d.porServicio.map((sv) => (
          <Text key={sv.servicio} style={{ fontSize: 15, marginTop: 4 }}><Text style={{ fontWeight: '800', color: colorServicio(sv.servicio) }}>{sv.servicio}</Text>: recibos {soles(sv.recibo)} · facturado {soles(sv.facturado)} · <Text style={{ color: tonoDif(sv.dif), fontWeight: '700' }}>{sv.dif > 0.01 ? `falta ${soles(sv.dif)}` : sv.dif < -0.01 ? `sobra ${soles(-sv.dif)}` : 'exacto'}</Text></Text>
        )) : null}
      </Card>
      <Btn kind="ghost" label={busy || '📄 Descargar PDF'} disabled={!!busy} onPress={pdf} />
      {d.items.map((x) => (
        <Card key={x.id} accent={colorServicio(x.servicio)} onPress={() => setAbierto({ ...abierto, [x.id]: !abierto[x.id] })}>
          <Text style={{ fontSize: 18, fontWeight: '800' }}>{x.servicio} · {x.inmueble}</Text>
          {x.cuenta ? <Text style={{ color: C.mute, fontSize: 15 }}>{x.cuenta}</Text> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
            <View><Text style={{ color: C.mute, fontSize: 14 }}>Recibo</Text><Text style={{ fontSize: 18, fontWeight: '800' }}>{soles(x.recibo)}</Text></View>
            <View><Text style={{ color: C.mute, fontSize: 14 }}>Facturado a inquilinos</Text><Text style={{ fontSize: 18, fontWeight: '800' }}>{x.calculado ? soles(x.facturado) : '—'}</Text></View>
          </View>
          {x.calculado ? <Text style={{ fontSize: 16, fontWeight: '800', color: tonoDif(x.dif), marginTop: 4 }}>{textoDif(x.dif)} · {x.cobertura}%</Text> : <Pill tone="warn" text="Aún sin calcular cuotas" />}
          {x.calculado ? <Text style={{ color: C.mute, fontSize: 14 }}>Cobrado {soles(x.cobrado)} · {x.filas.length} inquilino(s) {abierto[x.id] ? '▲' : '▼'}</Text> : null}
          {abierto[x.id] ? x.filas.map((f, i) => (
            <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, marginTop: i ? 0 : 8 }}>
              <View style={{ flex: 1, paddingRight: 8 }}><Text style={{ fontSize: 15, fontWeight: '700' }}>{f.inquilino}</Text><Text style={{ fontSize: 14, color: C.mute }}>{f.seccion}</Text></View>
              <View style={{ alignItems: 'flex-end' }}><Text style={{ fontSize: 15, fontWeight: '800' }}>{soles(f.importe)}</Text><Text style={{ fontSize: 13, color: f.cobrado + 0.01 >= f.importe ? C.ok : C.mute }}>{f.cobrado + 0.01 >= f.importe ? 'Pagado' : `Pagó ${soles(f.cobrado)}`}</Text></View>
            </View>
          )) : null}
        </Card>
      ))}
      {d.huerfanos.length ? <P mute>{d.huerfanos.length} cobro(s) de este mes no se pudieron asociar a un recibo (el servicio tiene varias cuentas y el medidor no tiene cuenta).</P> : null}
    </View>
  );
}
