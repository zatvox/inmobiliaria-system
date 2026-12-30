import React, { useEffect, useState, useCallback } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { CampoFecha } from '../pickers';
import { Screen, Card, Chips, Btn, Field, Sheet, Pill, H, P, Empty, Loading, C, avisar, Text } from '../ui';
import FotoPicker from '../foto';
import { listPropiedades, listMedidoresInternos, lecturasDelPeriodo, ultimaLectura, crearLectura, editarLectura, subirFoto, hoyISO, fechaCorta } from '../api';

const periodoHoy = () => hoyISO().slice(0, 7);
const mover = (p, d) => { const [y, m] = p.split('-').map(Number); const x = new Date(y, m - 1 + d, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const nombreMes = (p) => `${MESES[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;
// Mismos colores que la web: agua azul, luz ámbar.
export const colorServicio = (nombre) => { const n = (nombre || '').toLowerCase(); return n.includes('agua') ? '#2563EB' : n.includes('luz') ? '#D97706' : '#374151'; };
const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

export default function Lecturas({ volver, params }) {
  const [props, setProps] = useState([]);
  const [propId, setPropId] = useState(params?.propId ?? '');
  const [periodo, setPeriodo] = useState(params?.periodo ?? periodoHoy());
  const [tipoId, setTipoId] = useState('');
  const [medidores, setMedidores] = useState(null);
  const [lecturas, setLecturas] = useState([]);
  const [sheet, setSheet] = useState(null); // { medidor, lectura|null }

  useEffect(() => { listPropiedades().then((p) => { setProps(p); if (p[0] && !params?.propId) setPropId(p[0].id); }).catch(() => avisar('Error', 'No se pudo cargar. Revisa tu internet.')); }, []);

  const cargar = useCallback(async () => {
    if (!propId) return;
    setMedidores(null);
    try {
      const ms = await listMedidoresInternos(propId);
      setMedidores(ms);
      setLecturas(await lecturasDelPeriodo(ms.map((m) => m.id), periodo));
    } catch (e) { console.error(e); avisar('Error', 'No se pudieron cargar los medidores.'); setMedidores([]); }
  }, [propId, periodo]);
  useEffect(() => { setTipoId(''); }, [propId]);
  useEffect(() => { cargar(); }, [cargar]);

  const porMedidor = new Map(lecturas.map((l) => [l.medidor_id, l]));
  const tiposPresentes = [...new Map((medidores ?? []).map((m) => [m.tipo_servicio_id, { id: m.tipo_servicio_id, nombre: m.tipo_servicio?.nombre ?? '' }])).values()];
  const visibles = (medidores ?? []).filter((m) => !tipoId || m.tipo_servicio_id === tipoId);
  const faltan = visibles.filter((m) => !porMedidor.has(m.id)).length;

  return (
    <Screen title="📷 Lecturas" onBack={volver}>
      <Text style={{ fontSize: 16, fontWeight: '800', marginBottom: 6 }}>¿Qué inmueble?</Text>
      <Chips small options={props.map((p) => ({ value: p.id, label: p.nombre_referencial }))} value={propId} onChange={setPropId} />
      <Text style={{ fontSize: 16, fontWeight: '800', marginBottom: 6 }}>Servicio</Text>
      <Chips small options={[{ value: '', label: 'Todos' }, ...tiposPresentes.map((t) => ({ value: t.id, label: t.nombre, color: colorServicio(t.nombre) }))]} value={tipoId} onChange={setTipoId} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <TouchableOpacity onPress={() => setPeriodo(mover(periodo, -1))} style={{ padding: 12 }}><Text style={{ fontSize: 30, color: C.primary }}>‹</Text></TouchableOpacity>
        <Text style={{ fontSize: 22, fontWeight: '800' }}>{nombreMes(periodo)}</Text>
        <TouchableOpacity onPress={() => setPeriodo(mover(periodo, 1))} style={{ padding: 12 }}><Text style={{ fontSize: 30, color: C.primary }}>›</Text></TouchableOpacity>
      </View>
      {medidores === null ? <Loading /> : !visibles.length ? <Empty text="No hay medidores internos con ese filtro." /> : (
        <>
          <P mute>{faltan ? `Faltan ${faltan} lectura(s) de ${visibles.length}` : '✅ Todas las lecturas del mes están registradas'}</P>
          <View style={{ height: 8 }} />
          {visibles.map((m) => {
            const l = porMedidor.get(m.id);
            const col = colorServicio(m.tipo_servicio?.nombre);
            return (
              <Card key={m.id} accent={col} onPress={() => setSheet({ medidor: m, lectura: l ?? null })}>
                <Text style={{ fontSize: 20, fontWeight: '800' }}>{m.titulo}</Text>
                <Text style={{ fontSize: 16, color: C.mute, marginBottom: 6 }}><Text style={{ color: col, fontWeight: '800' }}>{m.tipo_servicio?.nombre}</Text> · {m.inquilinos || 'Sin inquilino'}</Text>
                {l ? <><Pill tone="ok" text={`Lectura ${l.lectura_actual} · consumo ${l.consumo_calculado ?? '—'} ${m.tipo_servicio?.unidad_medida ?? ''}`} /><Text style={{ marginTop: 6, color: C.mute }}>{fechaCorta(l.fecha_lectura)} · toca para corregir</Text></>
                  : <Pill tone="warn" text="Falta registrar · toca aquí" />}
              </Card>
            );
          })}
        </>
      )}
      {sheet ? <LecturaSheet {...sheet} periodo={periodo} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); cargar(); }} /> : null}
    </Screen>
  );
}

// Ventana semi-automática: trae sola la lectura anterior; solo escribes la actual y ves el consumo al instante.
function LecturaSheet({ medidor, lectura, periodo, onClose, onSaved }) {
  const editando = !!lectura;
  const ultimoDia = (p) => { const [y, m] = p.split('-').map(Number); return `${p}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`; };
  const [fecha, setFecha] = useState(lectura?.fecha_lectura ?? (periodo === periodoHoy() ? hoyISO() : ultimoDia(periodo)));
  const [anterior, setAnterior] = useState(lectura?.lectura_anterior != null ? String(lectura.lectura_anterior) : '');
  const [fechaAnt, setFechaAnt] = useState(lectura?.fecha_lectura_anterior ?? '');
  const [actual, setActual] = useState(lectura ? String(lectura.lectura_actual) : '');
  const [notas, setNotas] = useState(lectura?.notas ?? '');
  const [foto, setFoto] = useState(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (editando) return;
    ultimaLectura(medidor.id, fecha).then((u) => { if (u) { setAnterior(String(u.lectura_actual)); setFechaAnt(u.fecha_lectura); } }).catch(() => {});
  }, [medidor.id, fecha, editando]);

  const a = num(anterior || 0); const c = num(actual);
  const consumo = Number.isFinite(a) && Number.isFinite(c) ? Math.round((c - a) * 1000) / 1000 : null;
  const unidad = medidor.tipo_servicio?.unidad_medida ?? '';

  const guardar = async () => {
    if (!Number.isFinite(c)) return avisar('Falta un dato', 'Escribe la lectura actual del medidor.');
    if (consumo !== null && consumo < 0) return avisar('Revisa el número', `La lectura actual (${c}) es menor que la anterior (${a}).`);
    setGuardando(true);
    try {
      const foto_url = foto ? await subirFoto(`medidores/${medidor.id}`, foto) : undefined;
      if (editando) {
        await editarLectura(lectura.id, { fecha_lectura: fecha, lectura_anterior: Number.isFinite(a) ? a : null, lectura_actual: c, notas: notas.trim() || null, ...(foto_url ? { foto_url } : {}) });
      } else {
        await crearLectura({ medidor_id: medidor.id, fecha_lectura: fecha, fecha_lectura_anterior: fechaAnt || null, lectura_anterior: Number.isFinite(a) ? a : null, lectura_actual: c, foto_url: foto_url ?? null, notas: notas.trim() || null });
      }
      avisar('✅ Listo', 'La lectura quedó guardada.');
      onSaved();
    } catch (e) {
      console.error(e);
      avisar('No se pudo guardar', /duplicate|unique/i.test(e.message ?? '') ? 'Ya existe una lectura de este medidor en ese mes.' : 'Revisa los datos e intenta de nuevo.');
    } finally { setGuardando(false); }
  };

  return (
    <Sheet visible title={editando ? 'Corregir lectura' : 'Nueva lectura'} onClose={onClose} footer={<Btn kind="ok" label={guardando ? 'Guardando…' : '✓ Guardar lectura'} disabled={guardando} onPress={guardar} />}>
      <Card accent={colorServicio(medidor.tipo_servicio?.nombre)}><Text style={{ fontSize: 21, fontWeight: '800' }}>{medidor.titulo}</Text><Text style={{ fontSize: 16, color: C.mute }}><Text style={{ color: colorServicio(medidor.tipo_servicio?.nombre), fontWeight: '800' }}>{medidor.tipo_servicio?.nombre}</Text> · {medidor.inquilinos || 'Sin inquilino'}</Text></Card>
      <CampoFecha label="Fecha de la lectura" value={fecha} onChange={setFecha} hint="Se pone sola con la fecha de hoy." />
      <Field label={`Lectura anterior${fechaAnt ? ` (${fechaCorta(fechaAnt)})` : ''}`} value={anterior} onChangeText={setAnterior} keyboardType="decimal-pad" hint="Se trae sola del mes pasado." />
      <Field label="Lectura actual ✍️" value={actual} onChangeText={setActual} keyboardType="decimal-pad" placeholder="Escribe lo que marca el medidor" />
      <Card tone={consumo !== null && consumo < 0 ? 'bad' : 'ok'}>
        <Text style={{ fontSize: 16, color: C.mute }}>Consumo del mes</Text>
        <Text style={{ fontSize: 30, fontWeight: '800', color: C.primaryDark }}>{consumo === null ? '—' : `${consumo} ${unidad}`}</Text>
      </Card>
      <FotoPicker value={foto} onChange={setFoto} label="Foto del medidor (opcional)" />
      <Field label="Notas (opcional)" value={notas} onChangeText={setNotas} multiline />
    </Sheet>
  );
}
