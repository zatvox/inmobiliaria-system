import React, { useEffect, useState, useCallback } from 'react';
import { View, Image, Linking } from 'react-native';
import { Screen, Card, Chips, Btn, Field, Sheet, Pill, P, Empty, Loading, C, avisar, confirmar, Text } from '../ui';
import FotoPicker from '../foto';
import { CampoFecha } from '../pickers';
import { exportarHtmlPDF } from '../reporte-export';
import { informeMantenimientoHTML } from '../mantenimiento-informe';
import { listTrabajos, crearTrabajo, cambiarEstadoTrabajo, getCarpeta, addEvento, addGasto, editarGasto, editarEvento, borrarGasto, borrarEvento, listPropiedades, listSecciones, urlFirmada, hoyISO, fechaCorta, soles } from '../api';

const ESTADOS = [
  { value: 'reportado', label: 'Reportado' }, { value: 'en_proceso', label: 'En proceso' }, { value: 'esperando_repuesto', label: 'Esperando repuesto' },
  { value: 'terminado', label: 'Terminado' }, { value: 'informado', label: 'Informado' },
];
const ETQ_ESTADO = { reportado: 'Reportado', en_proceso: 'En proceso', esperando_repuesto: 'Esperando repuesto', terminado: 'Terminado', informado: 'Informado', planificado: 'Planificado', finalizado: 'Finalizado' };
const TONO = { reportado: 'bad', en_proceso: 'warn', esperando_repuesto: 'warn', terminado: 'ok', informado: 'ok', finalizado: 'ok', planificado: 'info' };
const TIPOS = [
  { value: 'nota', label: '📝 Nota' }, { value: 'trabajo', label: '🔧 Trabajo' }, { value: 'visita', label: '👷 Visita' }, { value: 'diagnostico', label: '🔍 Diagnóstico' },
  { value: 'compra', label: '🛒 Compra' }, { value: 'traslado', label: '🚚 Traslado' }, { value: 'incidencia', label: '⚠️ Incidencia' }, { value: 'pago', label: '💵 Pago' }, { value: 'reporte', label: '🚨 Reporte' },
];
const ETQ_TIPO = Object.fromEntries(TIPOS.map((t) => [t.value, t.label]));
const CATS = [
  { value: 'material', label: 'Material' }, { value: 'mano_obra', label: 'Mano de obra' }, { value: 'repuesto', label: 'Repuesto' },
  { value: 'servicio_taller', label: 'Taller' }, { value: 'transporte', label: 'Transporte' }, { value: 'otro', label: 'Otro' },
];
const ETQ_CAT = Object.fromEntries(CATS.map((c) => [c.value, c.label]));
const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

export default function Mantenimiento({ volver }) {
  const [lista, setLista] = useState(null);
  const [filtro, setFiltro] = useState('abiertos');
  const [nuevo, setNuevo] = useState(false);
  const [abierto, setAbierto] = useState(null);
  const cargar = useCallback(async () => { try { setLista(await listTrabajos()); } catch (e) { console.error(e); avisar('Error', 'No se pudieron cargar los trabajos. ¿Corriste el SQL 31?'); setLista([]); } }, []);
  useEffect(() => { cargar(); }, [cargar]);
  const cerrado = (e) => ['terminado', 'informado', 'finalizado'].includes(e);
  const vista = (lista ?? []).filter((t) => (filtro === 'abiertos' ? !cerrado(t.estado) : cerrado(t.estado)));

  if (abierto) return <Carpeta id={abierto} volver={() => { setAbierto(null); cargar(); }} />;
  return (
    <Screen title="🛠️ Mantenimiento" onBack={volver}>
      <Btn label="＋ Nuevo trabajo" onPress={() => setNuevo(true)} />
      <Chips options={[{ value: 'abiertos', label: 'En curso' }, { value: 'cerrados', label: 'Terminados' }]} value={filtro} onChange={setFiltro} />
      {lista === null ? <Loading /> : !vista.length ? <Empty icon="🛠️" text="No hay trabajos en esta lista." /> : vista.map((t) => (
        <Card key={t.id} tone={TONO[t.estado] === 'bad' ? 'bad' : TONO[t.estado] === 'warn' ? 'warn' : TONO[t.estado] === 'ok' ? 'ok' : undefined} onPress={() => setAbierto(t.id)}>
          <Text style={{ fontSize: 19, fontWeight: '800' }}>{t.titulo || t.descripcion}</Text>
          <Text style={{ fontSize: 15, color: C.mute }}>{t.propiedad?.nombre_referencial}{t.seccion?.nombre ? ` · ${t.seccion.nombre}` : ''} · {fechaCorta(t.fecha)}</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, alignItems: 'center' }}>
            <Pill tone={TONO[t.estado] ?? 'mute'} text={ETQ_ESTADO[t.estado] ?? t.estado} />
            <Text style={{ fontWeight: '800', fontSize: 17 }}>{soles(t.costo_total)}</Text>
          </View>
        </Card>
      ))}
      {nuevo ? <NuevoTrabajo onClose={() => setNuevo(false)} onSaved={(row) => { setNuevo(false); cargar(); setAbierto(row.id); }} /> : null}
    </Screen>
  );
}

function NuevoTrabajo({ onClose, onSaved }) {
  const [props, setProps] = useState([]); const [secs, setSecs] = useState([]);
  const [propId, setPropId] = useState(''); const [secId, setSecId] = useState(''); const [titulo, setTitulo] = useState(''); const [problema, setProblema] = useState(''); const [g, setG] = useState(false);
  useEffect(() => { listPropiedades().then(setProps).catch(() => {}); }, []);
  useEffect(() => { setSecId(''); if (propId) listSecciones(propId).then(setSecs).catch(() => setSecs([])); else setSecs([]); }, [propId]);
  const guardar = async () => {
    if (!propId) return avisar('Falta', 'Elige la propiedad.');
    if (titulo.trim().length < 3) return avisar('Falta', 'Escribe un título corto (ej. Bomba de agua no enciende).');
    setG(true);
    try { onSaved(await crearTrabajo({ propiedad_id: propId, seccion_id: secId, titulo: titulo.trim(), problema: problema.trim() })); }
    catch (e) { console.error(e); avisar('Error', 'No se pudo crear el trabajo.'); setG(false); }
  };
  return (
    <Sheet visible title="Nuevo trabajo" onClose={onClose} footer={<Btn label={g ? 'Guardando…' : 'Crear trabajo'} onPress={guardar} disabled={g} />}>
      <P>Propiedad</P><View style={{ height: 6 }} />
      <Chips options={props.map((p) => ({ value: p.id, label: p.nombre_referencial }))} value={propId} onChange={setPropId} />
      {secs.length ? <><P>Sección (opcional)</P><View style={{ height: 6 }} /><Chips small options={[{ value: '', label: 'Toda la propiedad' }, ...secs.map((x) => ({ value: x.id, label: x.nombre }))]} value={secId} onChange={setSecId} /></> : null}
      <Field label="Título del trabajo" value={titulo} onChangeText={setTitulo} placeholder="Ej. Pintura y limpieza 4to piso" />
      <Field label="Problema / detalle (opcional)" value={problema} onChangeText={setProblema} multiline />
    </Sheet>
  );
}

function Foto({ path }) {
  const [url, setUrl] = useState(null);
  useEffect(() => { urlFirmada(path).then(setUrl).catch(() => {}); }, [path]);
  if (!path) return null;
  if (/\.pdf$/i.test(path)) return <Btn kind="ghost" small label="📄 Ver PDF" onPress={() => url && Linking.openURL(url)} />;
  return url ? <Image source={{ uri: url }} style={{ width: '100%', height: 180, borderRadius: 10, marginTop: 8 }} resizeMode="cover" /> : null;
}

function Carpeta({ id, volver }) {
  const [d, setD] = useState(null);
  const [tab, setTab] = useState('bitacora');
  const [sheet, setSheet] = useState(null); // { tipo: 'evento'|'gasto', row? } — sin row = nuevo
  const [pdf, setPdf] = useState('');       // '' = libre; si no, el paso que se está ejecutando
  const cargar = useCallback(async () => { try { setD(await getCarpeta(id)); } catch (e) { console.error(e); avisar('Error', 'No se pudo abrir el trabajo.'); } }, [id]);
  useEffect(() => { cargar(); }, [cargar]);
  if (!d) return <Screen title="🛠️ Trabajo" onBack={volver}><Loading /></Screen>;
  const { m, gastos, eventos } = d;
  const total = gastos.reduce((t, x) => t + Number(x.monto || 0), 0);
  const cambiarEstado = async (e) => { try { await cambiarEstadoTrabajo(id, e); cargar(); } catch { avisar('Error', 'No se pudo cambiar el estado.'); } };
  const informe = async () => {
    if (pdf) return;                                    // evita dos PDF a la vez si se toca dos veces
    try {
      setPdf('Preparando…');
      const html = await informeMantenimientoHTML(d, setPdf);
      const nombre = `Informe-${(m.titulo || m.descripcion || 'trabajo').slice(0, 40)}`;
      await exportarHtmlPDF(html, nombre, setPdf);
    } catch (e) { console.error(e); avisar('No se pudo crear el informe', e?.message ?? 'Intenta de nuevo.'); }
    finally { setPdf(''); }
  };
  return (
    <Screen title={m.titulo || m.descripcion} onBack={volver}>
      <Card>
        <Text style={{ fontSize: 15, color: C.mute }}>{m.propiedad?.nombre_referencial}{m.seccion?.nombre ? ` · ${m.seccion.nombre}` : ''} · {fechaCorta(m.fecha)}</Text>
        {m.problema ? <Text style={{ fontSize: 16, marginTop: 4 }}>{m.problema}</Text> : null}
        <Text style={{ fontSize: 24, fontWeight: '800', marginTop: 6 }}>{soles(total)} <Text style={{ fontSize: 14, color: C.mute, fontWeight: '400' }}>en gastos</Text></Text>
      </Card>
      <Chips small options={ESTADOS} value={m.estado} onChange={cambiarEstado} />
      <Btn kind="ghost" label={pdf || '📄 Descargar informe PDF'} onPress={informe} disabled={!!pdf} />
      <Chips options={[{ value: 'bitacora', label: `📝 Bitácora (${eventos.length})` }, { value: 'gastos', label: `💵 Gastos (${gastos.length})` }]} value={tab} onChange={setTab} />
      {tab === 'bitacora' ? (
        <>
          <Btn label="＋ Agregar a la bitácora" onPress={() => setSheet({ tipo: 'evento' })} />
          {!eventos.length ? <Empty icon="📝" text="Aún no hay registros." /> : eventos.map((e) => (
            <Card key={e.id} onPress={() => setSheet({ tipo: 'evento', row: e })}>
              <Text style={{ fontWeight: '800', fontSize: 16 }}>{ETQ_TIPO[e.tipo] ?? e.tipo} <Text style={{ fontWeight: '400', color: C.mute, fontSize: 14 }}>{fechaCorta(e.fecha_hora)} {new Date(e.fecha_hora).toTimeString().slice(0, 5)}</Text></Text>
              <Text style={{ fontSize: 16, marginTop: 2 }}>{e.nota}</Text>
              <Foto path={e.foto_url} />
            </Card>
          ))}
        </>
      ) : (
        <>
          <Btn label="＋ Registrar un gasto" onPress={() => setSheet({ tipo: 'gasto' })} />
          {!gastos.length ? <Empty icon="💵" text="Aún no hay gastos." /> : gastos.map((x) => (
            <Card key={x.id} onPress={() => setSheet({ tipo: 'gasto', row: x })}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '800', fontSize: 17, flex: 1 }}>{x.descripcion}</Text>
                <Text style={{ fontWeight: '800', fontSize: 17 }}>{soles(x.monto)}</Text>
              </View>
              <Text style={{ fontSize: 14, color: C.mute }}>{ETQ_CAT[x.categoria] ?? x.categoria} · {fechaCorta(x.fecha)}{x.proveedor ? ` · ${x.proveedor}` : ''}{x.comprobante_tipo ? ` · ${x.comprobante_tipo}${x.comprobante_nro ? ' ' + x.comprobante_nro : ''}` : ''}</Text>
              {x.estado === 'estimado' ? <Pill tone="warn" text="Estimado" /> : null}
              <Foto path={x.comprobante_url} />
            </Card>
          ))}
        </>
      )}
      {sheet?.tipo === 'evento' ? <EventoSheet id={id} evento={sheet.row} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); cargar(); }} /> : null}
      {sheet?.tipo === 'gasto' ? <GastoSheet id={id} gasto={sheet.row} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); setTab('gastos'); cargar(); }} /> : null}
    </Screen>
  );
}

/**
 * Adjunto que ya estaba guardado, listo para FotoPicker.
 *
 * La marca `existente` le dice a la capa de datos que no vuelva a subir nada:
 * sin ella, abrir y guardar un gasto duplicaría el archivo en Storage.
 */
function useAdjuntoGuardado(path) {
  const [foto, setFoto] = useState(null);
  useEffect(() => {
    if (!path) { setFoto(null); return; }
    let vigente = true;
    (async () => {
      try {
        const uri = await urlFirmada(path);
        if (vigente && uri) setFoto({ uri, name: path.split('/').pop(), mimeType: /\.pdf$/i.test(path) ? 'application/pdf' : 'image/jpeg', existente: path });
      } catch (e) { console.warn('No se pudo abrir el adjunto guardado', e); }
    })();
    return () => { vigente = false; };   // evita escribir en un formulario ya cerrado
  }, [path]);
  return [foto, setFoto];
}

// Botón de borrado dentro de la hoja: antes se borraba al tocar la tarjeta y un
// toque sin querer eliminaba el registro.
function BorrarAqui({ que, onBorrar }) {
  return (
    <View style={{ marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: C.line }}>
      <Btn kind="ghost" small label={`🗑️ Eliminar ${que}`} onPress={onBorrar} />
    </View>
  );
}

function EventoSheet({ id, evento, onClose, onSaved }) {
  const editar = !!evento;
  const [tipo, setTipo] = useState(evento?.tipo ?? 'trabajo');
  const [nota, setNota] = useState(evento?.nota ?? '');
  const [foto, setFoto] = useAdjuntoGuardado(evento?.foto_url);
  const [g, setG] = useState(false);
  const guardar = async () => {
    if (!nota.trim()) return avisar('Falta', 'Escribe una descripción.');
    setG(true);
    try {
      if (editar) await editarEvento(evento.id, id, { tipo, nota: nota.trim(), foto, foto_anterior: evento.foto_url });
      else await addEvento(id, { tipo, nota: nota.trim(), foto });
      onSaved();
    } catch (e) { console.error(e); avisar('Error', 'No se pudo guardar.'); setG(false); }
  };
  const borrar = () => confirmar('Eliminar', '¿Borrar este registro de la bitácora?', async () => { await borrarEvento(evento.id); onSaved(); }, 'Borrar');
  return (
    <Sheet visible title={editar ? 'Editar registro' : 'Bitácora'} onClose={onClose} footer={<Btn label={g ? 'Guardando…' : 'Guardar'} onPress={guardar} disabled={g} />}>
      <Chips small options={TIPOS} value={tipo} onChange={setTipo} />
      <Field label="Descripción" value={nota} onChangeText={setNota} multiline />
      <FotoPicker value={foto} onChange={setFoto} label="Foto (opcional)" />
      {editar ? <BorrarAqui que="registro" onBorrar={borrar} /> : null}
    </Sheet>
  );
}

function GastoSheet({ id, gasto, onClose, onSaved }) {
  const editar = !!gasto;
  const [cat, setCat] = useState(gasto?.categoria ?? 'material');
  const [desc, setDesc] = useState(gasto?.descripcion ?? '');
  const [prov, setProv] = useState(gasto?.proveedor ?? '');
  const [monto, setMonto] = useState(gasto ? String(gasto.monto ?? '') : '');
  const [fecha, setFecha] = useState(gasto?.fecha ?? hoyISO());
  const [estado, setEstado] = useState(gasto?.estado ?? 'confirmado');
  const [ctipo, setCtipo] = useState(gasto?.comprobante_tipo ?? '');
  const [cnro, setCnro] = useState(gasto?.comprobante_nro ?? '');
  const [foto, setFoto] = useAdjuntoGuardado(gasto?.comprobante_url);
  const [g, setG] = useState(false);
  const guardar = async () => {
    if (!desc.trim()) return avisar('Falta', 'Escribe en qué se gastó.');
    if (!(num(monto) > 0)) return avisar('Falta', 'Escribe el monto.');
    setG(true);
    const p = { fecha, categoria: cat, descripcion: desc.trim(), proveedor: prov.trim(), monto: num(monto), estado, comprobante_tipo: ctipo, comprobante_nro: cnro.trim(), foto };
    try {
      if (editar) await editarGasto(gasto.id, id, { ...p, comprobante_anterior: gasto.comprobante_url });
      else await addGasto(id, p);
      onSaved();
    } catch (e) { console.error(e); avisar('Error', 'No se pudo guardar el gasto.'); setG(false); }
  };
  const borrar = () => confirmar('Eliminar', '¿Borrar este gasto?', async () => { await borrarGasto(gasto.id); onSaved(); }, 'Borrar');
  return (
    <Sheet visible title={editar ? 'Editar gasto' : 'Registrar gasto'} onClose={onClose} footer={<Btn label={g ? 'Guardando…' : editar ? 'Guardar cambios' : 'Guardar gasto'} onPress={guardar} disabled={g} />}>
      <Chips small options={CATS} value={cat} onChange={setCat} />
      <Field label="¿En qué se gastó?" value={desc} onChangeText={setDesc} placeholder="Ej. 2 galones de pintura" />
      <Field label="Monto total (S/)" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" />
      <CampoFecha label="Fecha" value={fecha} onChange={setFecha} />
      <Field label="Proveedor / tienda (opcional)" value={prov} onChangeText={setProv} />
      <Chips small options={[{ value: 'confirmado', label: 'Pagado' }, { value: 'estimado', label: 'Estimado' }]} value={estado} onChange={setEstado} />
      <P>Comprobante (opcional)</P><View style={{ height: 6 }} />
      <Chips small options={[{ value: '', label: 'Ninguno' }, { value: 'boleta', label: 'Boleta' }, { value: 'factura', label: 'Factura' }, { value: 'recibo', label: 'Recibo' }, { value: 'otro', label: 'Otro' }]} value={ctipo} onChange={setCtipo} />
      {ctipo ? <Field label="N° de comprobante" value={cnro} onChangeText={setCnro} /> : null}
      <FotoPicker value={foto} onChange={setFoto} label="Foto o PDF del comprobante" />
      {editar ? <BorrarAqui que="gasto" onBorrar={borrar} /> : null}
    </Sheet>
  );
}
