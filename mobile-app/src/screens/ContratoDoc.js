// ContratoDoc.js — "Generar contrato" (PDF) del alquiler: formulario por secciones con lo esencial + vista previa + PDF.
// Usa el mismo motor de cláusulas que la web. Los datos se guardan en contratos_alquiler.datos_contrato.
import React, { useEffect, useState } from 'react';
import { View, TouchableOpacity, Alert } from 'react-native';
import { Sheet, Field, Chips, Btn, Loading, C, avisar, Text } from '../ui';
import { CampoFecha } from '../pickers';
import { guardarDatosContrato } from '../api';
import { cargarContextoContrato, datosIniciales, armarContrato, nombreArchivoContrato, descargarContratoPDF, vistaPreviaContrato } from '../contrato-doc';

const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const clonar = (o) => JSON.parse(JSON.stringify(o));
const poner = (o, path, v) => { const ks = path.split('.'); ks.slice(0, -1).reduce((a, k) => { a[k] = a[k] ?? {}; return a[k]; }, o)[ks.at(-1)] = v; return o; };
const DOC_TIPOS = ['DNI', 'RUC', 'CE', 'PASAPORTE'].map((x) => ({ value: x, label: x }));
const SiNo = [{ value: false, label: 'No' }, { value: true, label: 'Sí' }];

function Seccion({ titulo, sub, abierto = false, children }) {
  const [open, setOpen] = useState(abierto);
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: C.line, marginBottom: 10, overflow: 'hidden' }}>
      <TouchableOpacity onPress={() => setOpen(!open)} style={{ padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}><Text style={{ fontSize: 18, fontWeight: '800' }}>{titulo}</Text>{sub ? <Text style={{ fontSize: 14, color: C.mute }}>{sub}</Text> : null}</View>
        <Text style={{ fontSize: 22, color: C.mute }}>{open ? '▲' : '▼'}</Text>
      </TouchableOpacity>
      {open ? <View style={{ paddingHorizontal: 14, paddingBottom: 6 }}>{children}</View> : null}
    </View>
  );
}
const Etq = ({ t }) => <Text style={{ fontSize: 16, fontWeight: '700', marginBottom: 6 }}>{t}</Text>;

export default function ContratoDoc({ contratoId, titulo, onClose }) {
  const [ctx, setCtx] = useState(null); const [f, setF] = useState(null); const [lineasTxt, setLineasTxt] = useState('');
  const [busy, setBusy] = useState(''); const [paso, setPaso] = useState('');

  useEffect(() => {
    cargarContextoContrato(contratoId).then((c) => { const ini = datosIniciales(c); setCtx(c); setF(ini); setLineasTxt((ini.inmueble.lineas ?? []).join('\n')); })
      .catch((e) => { console.error(e); avisar('Error', 'No se pudieron leer los datos del contrato.'); onClose(); });
  }, [contratoId]);

  const set = (path, v) => setF((p) => poner(clonar(p), path, v));
  const T = (path, label, extra = {}) => <Field label={label} value={String(get(f, path) ?? '')} onChangeText={(v) => set(path, v)} {...extra} />;
  const num = (path, label, extra = {}) => <Field label={label} value={String(get(f, path) ?? '')} onChangeText={(v) => set(path, v)} keyboardType="decimal-pad" {...extra} />;
  const chips = (path, options, small = true) => <Chips small={small} options={options} value={get(f, path)} onChange={(v) => set(path, v)} />;

  // Formulario final (la descripción del inmueble se guarda como lista de líneas).
  const formFinal = () => ({ ...f, inmueble: { ...f.inmueble, lineas: lineasTxt.split('\n').map((x) => x.trim()).filter(Boolean) } });

  const guardar = async () => {
    setBusy('guardar');
    const ok = await guardarDatosContrato(contratoId, formFinal());
    setBusy('');
    avisar(ok ? '✅ Guardado' : 'No se guardó', ok ? 'Los datos del contrato quedaron guardados.' : 'Para guardar estos datos ejecuta el SQL 27 en Supabase. El documento se puede generar igual.');
  };
  const generar = async (modo) => {
    const form = formFinal();
    const { html, faltantes } = armarContrato(form, ctx);
    const seguir = async () => {
      setBusy(modo); setPaso('Preparando…');
      try {
        guardarDatosContrato(contratoId, form); // sin esperar
        if (modo === 'pdf') await descargarContratoPDF(html, nombreArchivoContrato(form, ctx), setPaso);
        else await vistaPreviaContrato(html);
      } catch (e) { console.error(e); avisar('No se pudo generar', e?.message ?? 'Intenta de nuevo.'); } finally { setBusy(''); setPaso(''); }
    };
    if (faltantes.length) Alert.alert('Faltan datos', `En el documento quedarán resaltados con “…………”:\n\n• ${faltantes.slice(0, 12).join('\n• ')}${faltantes.length > 12 ? `\n• … y ${faltantes.length - 12} más` : ''}`, [{ text: 'Completar', style: 'cancel' }, { text: 'Generar igual', onPress: seguir }]);
    else seguir();
  };

  const upLista = (path, i, k, v) => set(path, get(f, path).map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const sinLista = (path, i) => set(path, get(f, path).filter((_, j) => j !== i));
  const masLista = (path, vacio) => set(path, [...get(f, path), vacio]);

  return (
    <Sheet visible title={titulo || 'Generar contrato'} onClose={onClose}
      footer={f ? (
        <View>
          <Btn kind="ok" label={busy === 'pdf' ? paso : '📄 Descargar PDF'} disabled={!!busy} onPress={() => generar('pdf')} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Btn kind="ghost" small label={busy === 'vista' ? 'Abriendo…' : '👁 Vista previa'} disabled={!!busy} onPress={() => generar('vista')} /></View>
            <View style={{ flex: 1 }}><Btn kind="ghost" small label={busy === 'guardar' ? 'Guardando…' : '💾 Guardar datos'} disabled={!!busy} onPress={guardar} /></View>
          </View>
        </View>
      ) : null}>
      {!f ? <Loading /> : (
        <>
          <Text style={{ color: C.mute, fontSize: 15, marginBottom: 10 }}>Renta, fechas y garantía vienen del contrato. Lo demás se precarga del sistema; revisa y completa lo que falte.</Text>

          <Seccion titulo="Documento" sub="tipo, uso y firma" abierto>
            <Etq t="Tipo de contrato" />{chips('renovacion.es', [{ value: false, label: 'Contrato nuevo' }, { value: true, label: 'Renovación' }])}
            {f.renovacion.es ? <CampoFecha label="Contrato anterior firmado el" value={f.renovacion.fechaAnterior} onChange={(v) => set('renovacion.fechaAnterior', v)} opcional hint="Se completa solo al renovar desde la app." /> : null}
            <Etq t="Uso del inmueble" />{chips('uso', [{ value: 'comercial', label: 'Comercial' }, { value: 'vivienda', label: 'Vivienda' }])}
            {T('ciudad', 'Ciudad de firma')}
            <CampoFecha label="Fecha de firma" value={f.fechaFirma} onChange={(v) => set('fechaFirma', v)} opcional hint="Vacía = se imprime “a los ……. días”, para completar a mano." />
            {num('aumentoPct', 'Aumento mínimo en renovación (%)')}
            {T('banco', 'Banco para depósitos')}
            <Etq t="Renovación automática" />{chips('renovacionAuto', [{ value: true, label: 'Sí, automática' }, { value: false, label: 'No' }])}
          </Seccion>

          <Seccion titulo="Propietario" sub={f.prop.nombre || 'EL PROPIETARIO'}>
            <Etq t="Tratamiento" />{chips('prop.tratamiento', [{ value: 'don', label: 'don' }, { value: 'doña', label: 'doña' }])}
            {T('prop.nombre', 'Nombre completo')}
            <Etq t="Tipo de documento" />{chips('prop.docTipo', DOC_TIPOS)}
            {T('prop.doc', 'N° de documento')}
            {T('prop.domicilio', 'Domicilio', { multiline: true })}
          </Seccion>

          <Seccion titulo="Inquilino" sub={f.inq.nombre || 'EL INQUILINO'}>
            <Etq t="Tipo de persona" />{chips('inq.juridica', [{ value: false, label: 'Persona natural' }, { value: true, label: 'Empresa' }])}
            {T('inq.nombre', f.inq.juridica ? 'Razón social' : 'Nombre completo')}
            <Etq t="Tipo de documento" />{chips('inq.docTipo', DOC_TIPOS)}
            {T('inq.doc', f.inq.juridica ? 'RUC' : 'N° de documento')}
            {f.inq.juridica ? null : <><Etq t="Tratamiento" />{chips('inq.tratamiento', [{ value: 'don', label: 'don' }, { value: 'doña', label: 'doña' }])}</>}
            {T('inq.domicilio', 'Domicilio', { multiline: true })}
            {f.inq.juridica ? (
              <>
                <Etq t="Representante legal" />{chips('inq.repTratamiento', [{ value: 'el Sr.', label: 'el Sr.' }, { value: 'la Sra.', label: 'la Sra.' }])}
                {T('inq.repNombre', 'Nombre del representante')}
                {T('inq.repCargo', 'Cargo')}
                {T('inq.partida', 'Partida electrónica N°')}
                {T('inq.oficinaRegistral', 'Registros públicos de')}
              </>
            ) : null}
          </Seccion>

          <Seccion titulo="Aval" sub={f.aval.tiene ? f.aval.nombre || 'con aval' : 'sin aval'}>
            <Etq t="¿Tiene aval?" />{chips('aval.tiene', SiNo)}
            {f.aval.tiene ? (
              <>
                <Etq t="Tratamiento" />{chips('aval.tratamiento', [{ value: 'el señor', label: 'el señor' }, { value: 'la señora', label: 'la señora' }])}
                {T('aval.nombre', 'Nombre completo')}
                <Etq t="Tipo de documento" />{chips('aval.docTipo', DOC_TIPOS)}
                {T('aval.doc', 'N° de documento')}
                {T('aval.domicilio', 'Domicilio', { multiline: true })}
              </>
            ) : null}
          </Seccion>

          <Seccion titulo="Inmueble" sub="ubicación y descripción">
            {T('inmueble.direccion', 'Dirección', { multiline: true })}
            {T('inmueble.partida', 'Partida registral N°')}
            {T('inmueble.oficinaRegistral', 'Oficina registral')}
            <Field label="Descripción (una línea por viñeta)" value={lineasTxt} onChangeText={setLineasTxt} multiline hint="Se arma con las secciones del contrato; edítala si quieres." />
            {num('inmueble.areaTotal', 'Área total a alquilar (m²)')}
          </Seccion>

          <Seccion titulo="Garantía y penalidad" sub={f.garantia.monto ? `Garantía ${f.garantia.monto}` : 'sin garantía'}>
            <Text style={{ color: C.mute, fontSize: 15, marginBottom: 8 }}>Monto de garantía: {f.garantia.monto || '—'} (se cambia en el contrato, en la web).</Text>
            {T('garantia.modalidad', 'Modalidad (opcional)', { placeholder: 'Ej. 2x1' })}
            {num('penalidadDiaria', 'Penalidad por día de permanencia adicional', { hint: 'Sugerida: renta ÷ 30 + 50%.' })}
            <Etq t="Abonos de la garantía" />
            {f.garantia.abonos.map((a, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                <View style={{ flex: 1 }}><Field label="" value={String(a.monto ?? '')} onChangeText={(v) => upLista('garantia.abonos', i, 'monto', v)} keyboardType="decimal-pad" placeholder="Monto" /></View>
                <View style={{ flex: 1 }}><Field label="" value={a.recibo ?? ''} onChangeText={(v) => upLista('garantia.abonos', i, 'recibo', v)} placeholder="N° recibo" /></View>
                <TouchableOpacity onPress={() => sinLista('garantia.abonos', i)} style={{ padding: 8 }}><Text style={{ fontSize: 20, color: C.mute }}>✕</Text></TouchableOpacity>
              </View>
            ))}
            <Btn kind="ghost" small label="＋ Agregar abono" onPress={() => masLista('garantia.abonos', { monto: '', recibo: '' })} />
          </Seccion>

          <Seccion titulo="Servicios" sub="la cláusula se arma con los marcados">
            {f.servicios.map((sv, i) => (
              <View key={sv.tipoId} style={{ marginBottom: 12, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
                <Text style={{ fontSize: 17, fontWeight: '800', marginBottom: 6 }}>{sv.nombre}</Text>
                <Chips small options={[{ value: 'no', label: 'No incluir' }, { value: 'medidor', label: 'Por consumo' }, { value: 'fijo', label: 'Monto fijo' }]} value={!sv.incluir ? 'no' : sv.modo} onChange={(v) => set('servicios', f.servicios.map((x, j) => (j === i ? { ...x, incluir: v !== 'no', modo: v === 'no' ? x.modo : v } : x)))} />
                {sv.incluir && sv.modo === 'fijo' ? <Field label="Monto fijo mensual" value={String(sv.monto ?? '')} onChangeText={(v) => upLista('servicios', i, 'monto', v)} keyboardType="decimal-pad" /> : null}
              </View>
            ))}
          </Seccion>

          <Seccion titulo="Entrega de llaves" sub="vacío = se omite la cláusula">
            {f.llaves.items.map((l, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                <View style={{ flex: 3 }}><Field label="" value={l.desc ?? ''} onChangeText={(v) => upLista('llaves.items', i, 'desc', v)} placeholder="Puerta / ambiente" /></View>
                <View style={{ flex: 1 }}><Field label="" value={String(l.cant ?? '')} onChangeText={(v) => upLista('llaves.items', i, 'cant', v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="Copias" /></View>
                <TouchableOpacity onPress={() => sinLista('llaves.items', i)} style={{ padding: 8 }}><Text style={{ fontSize: 20, color: C.mute }}>✕</Text></TouchableOpacity>
              </View>
            ))}
            <Btn kind="ghost" small label="＋ Agregar llave" onPress={() => masLista('llaves.items', { desc: '', cant: 1 })} />
            <View style={{ height: 8 }} />
            {num('llaves.costoReposicion', 'Costo de reposición de llave')}
          </Seccion>

          <Seccion titulo="Contacto y anexos">
            {T('contacto.whatsapp', 'WhatsApp de notificaciones', { placeholder: '+51 9…' })}
            {T('contacto.email', 'Correo de notificaciones', { keyboardType: 'email-address' })}
            <Etq t="Anexos" />
            <Chips small options={[{ value: true, label: 'Con anexo de DNIs' }, { value: false, label: 'Sin DNIs' }]} value={!!f.anexos.dni} onChange={(v) => set('anexos.dni', v)} />
            <Chips small options={[{ value: true, label: 'Con recibos de abonos' }, { value: false, label: 'Sin recibos' }]} value={!!f.anexos.recibos} onChange={(v) => set('anexos.recibos', v)} />
            <Text style={{ color: C.mute, fontSize: 14 }}>Las fotos del inmueble se anexan solo desde la versión web.</Text>
          </Seccion>
        </>
      )}
    </Sheet>
  );
}
