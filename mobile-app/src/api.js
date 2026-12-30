// api.js — conexión a Supabase y todas las consultas de la app (modo desarrollo, sin login).
import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { decode } from 'base64-arraybuffer';

export const SUPABASE_URL = 'https://lepzvqrtkoichsxyjtse.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxlcHp2cXJ0a29pY2hzeHlqdHNlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI1MjcwMTEsImV4cCI6MjA5ODEwMzAxMX0.rHBoVArG6smT2x8YW5C3oG19w_t7F6gEXKsOkILaSik';
export const BUCKET = 'inmuebles';

// La sesión se guarda en el celular: al cerrar anon (SQL 47) la app necesita
// un usuario autenticado, y nadie quiere escribir su clave cada vez que abre.
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

/* --------------------------------- sesión --------------------------------- */
export async function iniciarSesion(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  return data;
}
export const cerrarSesion = () => supabase.auth.signOut();
export async function sesionActual() {
  const { data } = await supabase.auth.getSession();
  return data.session ?? null;
}
/** Avisa cuando se inicia o se cierra sesión, para que App.js cambie de pantalla. */
export function alCambiarSesion(cb) {
  const { data } = supabase.auth.onAuthStateChange((_e, sesion) => cb(sesion ?? null));
  return () => data.subscription.unsubscribe();
}

/* ------------------------------- utilidades ------------------------------- */
const pad = (n) => String(n).padStart(2, '0');
export const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const periodoDe = (iso) => (iso || hoyISO()).slice(0, 7);
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const soles = (n, moneda = 'PEN') => `${moneda === 'USD' ? 'US$' : 'S/'} ${Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fechaCorta = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${d} ${meses[Number(m) - 1]} ${y}`;
};
export const diasPara = (iso) => {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, m - 1, d) - hoy) / 86400000);
};
const chk = ({ data, error }) => { if (error) throw error; return data; };

/* --------------------------------- fotos --------------------------------- */
// foto: { base64, mimeType? } devuelto por expo-image-picker (base64: true).
export async function subirFoto(carpeta, foto) {
  if (!foto?.base64 && !foto?.bytes) return null;
  const mime = foto.mimeType || 'image/jpeg';
  const delNombre = (foto.name || '').match(/\.([A-Za-z0-9]{2,5})$/)?.[1];
  const ext = (delNombre || (mime === 'application/pdf' ? 'pdf' : mime.split('/')[1]) || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
  const path = `${carpeta}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const cuerpo = foto.bytes ?? decode(foto.base64);
  const { error } = await supabase.storage.from(BUCKET).upload(path, cuerpo, { contentType: mime });
  if (error) throw error;
  return path;
}

/* ------------------------------- propiedades ------------------------------ */
export const listPropiedades = async () => chk(await supabase.from('propiedades').select('id, nombre_referencial, distrito').order('nombre_referencial'));
export const listSecciones = async (propiedadId) => chk(await supabase.from('secciones').select('id, nombre, estado').eq('propiedad_id', propiedadId).order('orden'));
export const listTiposServicio = async () => chk(await supabase.from('tipos_servicio').select('id, nombre, unidad_medida, prorrateable_por_consumo').eq('activo', true).order('orden'));

/* -------------------------------- lecturas -------------------------------- */
// Medidores INTERNOS (de cada sección/inquilino): no generales, activos, de servicios que se cobran.
// Inquilino actual por sección: contrato vigente/por vencer (recorre todas sus secciones), igual que la web.
async function inquilinoPorSeccion() {
  const cs = chk(await supabase.from('contratos_alquiler').select('seccion_id, estado, inquilino:inquilino_id(nombre), secciones_contrato:contratos_alquiler_secciones(seccion_id)').in('estado', ['vigente', 'por_vencer']));
  const mapa = new Map();
  cs.forEach((c) => {
    const ids = c.secciones_contrato?.length ? c.secciones_contrato.map((x) => x.seccion_id) : [c.seccion_id];
    ids.forEach((id) => { if (!mapa.has(id)) mapa.set(id, c.inquilino?.nombre ?? null); });
  });
  return mapa;
}
// Cada medidor trae `inquilinos`: nombre completo de cada inquilino asociado, separados por " / ".
export async function listMedidoresInternos(propiedadId) {
  const [data, porSec] = await Promise.all([
    supabase.from('medidores')
      .select('id, codigo_medidor, es_general, es_compartido, seccion_id, activo, seccion:seccion_id(nombre), tipo_servicio_id, tipo_servicio:tipo_servicio_id(nombre, unidad_medida), medidores_reparto(seccion_id, seccion:seccion_id(nombre))')
      .eq('propiedad_id', propiedadId).eq('activo', true).order('codigo_medidor').then(chk),
    inquilinoPorSeccion(),
  ]);
  return data.filter((m) => !m.es_general).map((m) => {
    const ids = m.es_compartido ? (m.medidores_reparto ?? []).map((r) => r.seccion_id) : [m.seccion_id];
    const nombres = [...new Set(ids.map((id) => porSec.get(id)).filter(Boolean))].map((n) => String(n).trim());
    const titulo = m.es_compartido ? `Compartido · ${(m.medidores_reparto ?? []).map((r) => r.seccion?.nombre).filter(Boolean).join(' + ')}` : (m.seccion?.nombre ?? 'Sin sección');
    return { ...m, titulo, inquilinos: nombres.join(' / ') };
  });
}
export async function lecturasDelPeriodo(medidorIds, periodo) {
  if (!medidorIds.length) return [];
  return chk(await supabase.from('lecturas_medidores').select('*').in('medidor_id', medidorIds).eq('periodo', periodo));
}
export async function ultimaLectura(medidorId, antesDe = '') {
  let q = supabase.from('lecturas_medidores').select('fecha_lectura, lectura_actual').eq('medidor_id', medidorId).order('fecha_lectura', { ascending: false }).limit(1);
  if (antesDe) q = q.lt('fecha_lectura', antesDe);
  return chk(await q.maybeSingle());
}
export const crearLectura = async (p) => chk(await supabase.from('lecturas_medidores').insert(p).select().single());
export const editarLectura = async (id, p) => chk(await supabase.from('lecturas_medidores').update(p).eq('id', id).select().single());

/* ---------------------------- recibos generales ---------------------------- */
export const listRecibos = async (mes = '') => {
  let q = supabase.from('recibos_generales_servicio')
    .select('*, propiedad:propiedad_id(nombre_referencial), tipo_servicio:tipo_servicio_id(nombre, unidad_medida, prorrateable_por_consumo), cuenta_servicio:cuenta_servicio_id(id, codigo, nombre)')
    .order('fecha_vencimiento_recibo', { ascending: true, nullsFirst: false }).limit(300);
  if (mes) q = q.eq('periodo', mes);
  return chk(await q);
};
// Si aún no se ejecutaron los SQL 36/37 (columnas nro_suministro, fecha_inicio_consumo, fecha_fin_consumo), se guarda igual sin esos datos.
const sinNuevas = ({ nro_suministro, fecha_inicio_consumo, fecha_fin_consumo, nro_recibo, ...resto }) => resto;
const faltanNuevas = (e) => /nro_suministro|fecha_inicio_consumo|fecha_fin_consumo|nro_recibo/i.test(e?.message ?? '') && !/uq_recibos_generales_nro_recibo/i.test(e?.message ?? '');
export const crearRecibo = async (p) => {
  const r = await supabase.from('recibos_generales_servicio').insert(p).select().single();
  if (r.error && faltanNuevas(r.error)) return chk(await supabase.from('recibos_generales_servicio').insert(sinNuevas(p)).select().single());
  return chk(r);
};
export const editarRecibo = async (id, p) => {
  const r = await supabase.from('recibos_generales_servicio').update(p).eq('id', id).select().single();
  if (r.error && faltanNuevas(r.error)) return chk(await supabase.from('recibos_generales_servicio').update(sinNuevas(p)).eq('id', id).select().single());
  return chk(r);
};
export const listCuentas = async (propiedadId, tipoId) => {
  const q = (cols) => supabase.from('cuentas_servicio').select(cols).eq('propiedad_id', propiedadId).eq('tipo_servicio_id', tipoId).eq('activo', true);
  let r = await q('id, codigo, nombre, nro_cliente, nro_suministro');
  if (r.error) r = await q('id, codigo, nombre, nro_cliente');
  return r.error ? chk(await q('id, codigo, nombre')) : r.data;
};
// Datos para sugerir en un recibo nuevo (inmueble + servicio [+ cuenta]):
//  · nro_suministro del último recibo que lo tenga
//  · fecha_fin_consumo del último recibo que la tenga → será la fecha de INICIO del nuevo
export const ultimoRecibo = async (propiedadId, tipoId, cuentaId) => {
  const vacio = { nro_suministro: '', fecha_fin_consumo: '' };
  try {
    let q = supabase.from('recibos_generales_servicio').select('nro_suministro, fecha_fin_consumo, periodo').eq('propiedad_id', propiedadId).eq('tipo_servicio_id', tipoId).order('periodo', { ascending: false }).limit(12);
    if (cuentaId) q = q.eq('cuenta_servicio_id', cuentaId);
    const { data, error } = await q;
    if (error || !data) return vacio;
    return { nro_suministro: data.find((x) => x.nro_suministro)?.nro_suministro ?? '', fecha_fin_consumo: data.find((x) => x.fecha_fin_consumo)?.fecha_fin_consumo ?? '' };
  } catch { return vacio; }
};

/* --------------------------------- cobros --------------------------------- */
export const listMediosPago = async () => {
  try { const d = chk(await supabase.from('catalogos').select('valor').eq('tipo', 'medio_pago').eq('activo', true).order('orden')); if (d.length) return d.map((x) => x.valor); } catch { /* usa valores por defecto */ }
  return ['Efectivo', 'Transferencia', 'Yape', 'Plin', 'Depósito'];
};

// Cuotas por cobrar de alquiler, préstamo y servicios, con el nombre de la persona y su saldo.
// mes = 'AAAA-MM' consulta solo ese mes de vencimiento (rápido); '' trae todo lo pendiente.
// estado: 'pendientes' (por cobrar) | 'pagadas' | 'todas'
export async function listCuotasPorCobrar(mes = '', estado = 'pendientes') {
  const estados = estado === 'pagadas' ? ['pagada'] : estado === 'todas' ? ['pendiente', 'vencida', 'parcial', 'pagada'] : ['pendiente', 'vencida', 'parcial'];
  let q = supabase.from('cuotas')
    .select('id, origen, contrato_id, calculo_servicio_detalle_id, numero_cuota, concepto, monto, mora_aplicada, fecha_vencimiento, estado, pagos(monto, estado)')
    .in('estado', estados).in('origen', ['alquiler', 'garantia', 'prestamo', 'servicio'])
    .order('fecha_vencimiento', { ascending: true }).limit(600);
  if (mes) { const [y, m] = mes.split('-').map(Number); const sig = new Date(y, m, 1); q = q.gte('fecha_vencimiento', `${mes}-01`).lt('fecha_vencimiento', `${sig.getFullYear()}-${String(sig.getMonth() + 1).padStart(2, '0')}-01`); }
  const cuotas = chk(await q);
  const idsAlq = [...new Set(cuotas.filter((c) => c.origen === 'alquiler' || c.origen === 'garantia').map((c) => c.contrato_id))];
  const idsPre = [...new Set(cuotas.filter((c) => c.origen === 'prestamo').map((c) => c.contrato_id))];
  const idsDet = cuotas.filter((c) => c.origen === 'servicio' && c.calculo_servicio_detalle_id).map((c) => c.calculo_servicio_detalle_id);
  const [alq, pre, det] = await Promise.all([
    idsAlq.length ? supabase.from('contratos_alquiler').select('id, inquilino:inquilino_id(nombre), seccion:seccion_id(nombre, propiedades(nombre_referencial))').in('id', idsAlq).then(chk) : [],
    idsPre.length ? supabase.from('contratos_prestamo').select('id, prestatario:prestatario_id(nombre)').in('id', idsPre).then(chk) : [],
    idsDet.length ? supabase.from('calculo_servicios_detalle').select('id, seccion_id, seccion:seccion_id(nombre, propiedades(nombre_referencial)), calculo:calculo_periodo_id(tipo_servicio:tipo_servicio_id(nombre))').in('id', idsDet).then(chk) : [],
  ]);
  // Inquilino por sección para las cuotas de servicios (contratos vigentes).
  const secIds = [...new Set(det.map((d) => d.seccion_id))];
  const porSeccion = new Map();
  if (secIds.length) {
    const cs = chk(await supabase.from('contratos_alquiler').select('seccion_id, inquilino:inquilino_id(nombre), estado').in('seccion_id', secIds).in('estado', ['vigente', 'por_vencer']));
    cs.forEach((c) => porSeccion.set(c.seccion_id, c.inquilino?.nombre));
  }
  const mA = new Map(alq.map((c) => [c.id, c])); const mP = new Map(pre.map((c) => [c.id, c])); const mD = new Map(det.map((d) => [d.id, d]));
  return cuotas.map((c) => {
    const pagado = (c.pagos ?? []).filter((p) => p.estado !== 'anulado').reduce((s, p) => s + Number(p.monto), 0);
    const total = Number(c.monto) + Number(c.mora_aplicada || 0);
    let deudor = '—'; let detalle = c.concepto ?? '';
    let servicio = null;   // nombre del servicio (Luz, Agua…) para poder filtrar sin leer el texto
    if (c.origen === 'alquiler') { const x = mA.get(c.contrato_id); deudor = x?.inquilino?.nombre ?? '—'; detalle = `Alquiler · ${x?.seccion?.propiedades?.nombre_referencial ?? ''} ${x?.seccion?.nombre ?? ''}`; }
    if (c.origen === 'garantia') { const x = mA.get(c.contrato_id); deudor = x?.inquilino?.nombre ?? '—'; detalle = `${c.concepto || 'Garantía'} · ${x?.seccion?.propiedades?.nombre_referencial ?? ''} ${x?.seccion?.nombre ?? ''}`; }
    if (c.origen === 'prestamo') { deudor = mP.get(c.contrato_id)?.prestatario?.nombre ?? '—'; detalle = `Préstamo · cuota ${c.numero_cuota ?? ''}`; }
    if (c.origen === 'servicio') {
      const d = mD.get(c.calculo_servicio_detalle_id);
      deudor = porSeccion.get(d?.seccion_id) ?? '—';
      servicio = d?.calculo?.tipo_servicio?.nombre ?? null;
      detalle = `${servicio ?? 'Servicio'} · ${d?.seccion?.propiedades?.nombre_referencial ?? ''} ${d?.seccion?.nombre ?? ''}`;
    }
    return { ...c, deudor, detalle: detalle.trim(), servicio, total, pagado, saldo: r2(total - pagado) };
  }).filter((c) => c.estado === 'pagada' || c.saldo > 0.005);
}
export const registrarPago = async (p) => chk(await supabase.from('pagos').insert(p).select().single());

/* -------------------------------- personas -------------------------------- */
export const ROLES = ['inquilino', 'propietario', 'comprador', 'lead', 'agente', 'proveedor', 'prestamista', 'prestatario'];
export const listPersonas = async (search = '') => {
  let q = supabase.from('personas').select('id, nombre, tipo_documento, dni_ruc, telefono, email, direccion, notas, personas_roles(rol)').order('nombre').limit(300);
  if (search) q = q.or(`nombre.ilike.%${search}%,dni_ruc.ilike.%${search}%,telefono.ilike.%${search}%`);
  return chk(await q);
};
export async function guardarPersona(id, payload, roles) {
  let pid = id;
  if (id) chk(await supabase.from('personas').update(payload).eq('id', id).select().single());
  else pid = chk(await supabase.from('personas').insert(payload).select().single()).id;
  chk(await supabase.from('personas_roles').delete().eq('persona_id', pid).select());
  if (roles.length) chk(await supabase.from('personas_roles').insert(roles.map((rol) => ({ persona_id: pid, rol }))).select());
  return pid;
}

/* -------------------------------- contratos -------------------------------- */
export async function listContratos() {
  const [alq, pre] = await Promise.all([
    supabase.from('contratos_alquiler').select('id, monto_renta, moneda, dia_vencimiento, fecha_inicio, fecha_fin, estado, renovacion_automatica, deposito_garantia, n_ocupantes, notas, seccion_id, inquilino_id, inquilino:inquilino_id(nombre, telefono), seccion:seccion_id(nombre, propiedades(nombre_referencial))').order('fecha_inicio', { ascending: false }).limit(200).then(chk),
    supabase.from('contratos_prestamo').select('id, monto, moneda, n_cuotas, tasa_valor, tasa_tipo, fecha_desembolso, estado, garantia, notas, prestamista:prestamista_id(nombre), prestatario:prestatario_id(nombre)').order('fecha_desembolso', { ascending: false }).limit(200).then(chk).catch(() => []),
  ]);
  return [...alq.map((c) => ({ ...c, tipo: 'alquiler' })), ...pre.map((c) => ({ ...c, tipo: 'prestamo' }))];
}
export const crearContratoAlquiler = async (p) => {
  const c = chk(await supabase.from('contratos_alquiler').insert({ ...p, estado: 'vigente' }).select().single());
  // Igual que la web: la sección principal también va en contratos_alquiler_secciones (las cuotas las genera la BD).
  chk(await supabase.from('contratos_alquiler_secciones').insert({ contrato_alquiler_id: c.id, seccion_id: p.seccion_id, monto_renta: p.monto_renta, fecha_inicio: p.fecha_inicio, fecha_fin: p.fecha_fin ?? null, es_adenda: false }).select());
  return c;
};
// Contrato completo (secciones, servicios fijos, aval…) — mismo select que la web.
export const getContratoAlquilerFull = async (id) => chk(await supabase.from('contratos_alquiler')
  .select('*, seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial, distrito)), inquilino:inquilino_id(id, nombre), aval:aval_id(id, nombre), servicios_fijos:contratos_alquiler_servicios_fijos(id, tipo_servicio_id, monto_fijo, notas), secciones_contrato:contratos_alquiler_secciones(id, seccion_id, monto_renta, fecha_inicio, fecha_fin, es_adenda, numero_adenda, notas, seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial, distrito)))')
  .eq('id', id).single());

// RENOVACIÓN: crea un contrato nuevo jalando los datos del anterior (inquilino, sección(es), aval, servicios fijos,
// día de pago, depósito, ocupantes y los datos del documento). El contrato anterior NO se toca.
export async function renovarContratoAlquiler(prev, { inicio, fin, renta, dia, deposito, ocupantes }) {
  const totalPrev = Number(prev.monto_renta) || 0;
  const factor = totalPrev > 0 ? Number(renta) / totalPrev : 1;
  const datos = { ...(prev.datos_contrato && typeof prev.datos_contrato === 'object' ? prev.datos_contrato : {}), renovacion: { es: true, fechaAnterior: prev.fecha_inicio ?? '' }, fechaFirma: '' };
  const base = {
    seccion_id: prev.seccion_id, inquilino_id: prev.inquilino_id, agente_id: prev.agente_id ?? null, aval_id: prev.aval_id ?? null, moneda: prev.moneda ?? 'PEN',
    monto_renta: Number(renta), dia_vencimiento: Number(dia), fecha_inicio: inicio, fecha_fin: fin || null, deposito_garantia: deposito ?? null,
    renovacion_automatica: !!prev.renovacion_automatica, n_ocupantes: ocupantes ?? null, notas: null, estado: 'vigente',
  };
  let r = await supabase.from('contratos_alquiler').insert({ ...base, datos_contrato: datos }).select().single();
  if (r.error && /datos_contrato/i.test(r.error.message ?? '')) r = await supabase.from('contratos_alquiler').insert(base).select().single(); // sin SQL 27
  const c = chk(r);
  const secs = prev.secciones_contrato?.length ? prev.secciones_contrato.filter((x) => !x.es_adenda) : [];
  const filas = (secs.length ? secs : [{ seccion_id: prev.seccion_id, monto_renta: totalPrev }]).map((x) => ({ contrato_alquiler_id: c.id, seccion_id: x.seccion_id, monto_renta: r2(Number(x.monto_renta) * factor), fecha_inicio: inicio, fecha_fin: fin || null, es_adenda: false }));
  chk(await supabase.from('contratos_alquiler_secciones').insert(filas).select());
  if (prev.servicios_fijos?.length) chk(await supabase.from('contratos_alquiler_servicios_fijos').insert(prev.servicios_fijos.map((sf) => ({ contrato_alquiler_id: c.id, tipo_servicio_id: sf.tipo_servicio_id, monto_fijo: sf.monto_fijo, notas: sf.notas ?? null }))).select());
  return c;
}
// Guarda los datos del documento (datos_contrato). Devuelve false si falta el SQL 27.
export const guardarDatosContrato = async (id, form) => { const { error } = await supabase.from('contratos_alquiler').update({ datos_contrato: form }).eq('id', id); return !error; };

// Alquileres que hay que renovar: vigentes/por vencer/vencidos con fecha de fin en ≤ 60 días (o ya pasada),
// sin renovación automática y sin un contrato posterior del mismo inquilino en la misma sección.
export function pendientesRenovar(lista, dias = 60) {
  const alq = lista.filter((c) => c.tipo === 'alquiler');
  return alq.filter((c) => {
    if (!['vigente', 'por_vencer', 'vencido'].includes(c.estado) || !c.fecha_fin || c.renovacion_automatica) return false;
    const d = diasPara(c.fecha_fin); if (d === null || d > dias) return false;
    return !alq.some((o) => o.id !== c.id && o.inquilino_id === c.inquilino_id && o.seccion_id === c.seccion_id && !['anulado', 'cancelado'].includes(o.estado) && (o.fecha_inicio ?? '') > (c.fecha_inicio ?? ''));
  }).sort((a, b) => (a.fecha_fin ?? '').localeCompare(b.fecha_fin ?? ''));
}
export const editarContratoAlquiler = async (id, p) => chk(await supabase.from('contratos_alquiler').update(p).eq('id', id).select().single());
export const editarContratoPrestamo = async (id, p) => chk(await supabase.from('contratos_prestamo').update(p).eq('id', id).select().single());

/* ------------------------- mantenimiento (bitácora + gastos) ------------------------- */
export const urlFirmada = async (path) => {
  if (!path) return null;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
};
export const listTrabajos = async () => chk(await supabase.from('mantenimientos')
  .select('id, titulo, descripcion, estado, fecha, equipo, costo_total, propiedad:propiedad_id(nombre_referencial), seccion:seccion_id(nombre)')
  .order('fecha', { ascending: false }).limit(150));
export async function crearTrabajo({ propiedad_id, seccion_id, titulo, problema }) {
  const row = chk(await supabase.from('mantenimientos').insert({ propiedad_id, seccion_id: seccion_id || null, titulo, descripcion: titulo, problema: problema || null, estado: 'reportado' }).select().single());
  if (problema) await supabase.from('mantenimiento_eventos').insert({ mantenimiento_id: row.id, tipo: 'reporte', nota: problema });
  return row;
}
export const cambiarEstadoTrabajo = async (id, estado) => chk(await supabase.from('mantenimientos').update({ estado }).eq('id', id).select().single());
export async function getCarpeta(id) {
  const [m, g, e] = await Promise.all([
    supabase.from('mantenimientos').select('id, titulo, descripcion, estado, fecha, equipo, problema, propiedad:propiedad_id(nombre_referencial), seccion:seccion_id(nombre)').eq('id', id).single(),
    supabase.from('mantenimiento_gastos').select('*').eq('mantenimiento_id', id).order('fecha', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('mantenimiento_eventos').select('*').eq('mantenimiento_id', id).order('fecha_hora', { ascending: false }),
  ]);
  return { m: chk(m), gastos: chk(g), eventos: chk(e) };
}
export async function addEvento(mantenimientoId, { tipo, nota, foto }) {
  const foto_url = foto ? await subirFoto(`mantenimientos/${mantenimientoId}`, foto) : null;
  chk(await supabase.from('mantenimiento_eventos').insert({ mantenimiento_id: mantenimientoId, tipo, nota, foto_url, fecha_hora: new Date().toISOString() }));
}
export async function addGasto(mantenimientoId, p) {
  const comprobante_url = p.foto ? await subirFoto(`mantenimientos/${mantenimientoId}`, p.foto) : null;
  chk(await supabase.from('mantenimiento_gastos').insert({
    mantenimiento_id: mantenimientoId, fecha: p.fecha, categoria: p.categoria, descripcion: p.descripcion, proveedor: p.proveedor || null,
    cantidad: 1, monto: p.monto, estado: p.estado, comprobante_tipo: p.comprobante_tipo || null, comprobante_nro: p.comprobante_nro || null, comprobante_url,
  }));
}
/**
 * Resuelve qué archivo queda guardado al editar un gasto o un evento.
 *
 * `foto` puede venir de tres formas:
 *   - null                        → el usuario quitó el adjunto; se borra el anterior
 *   - { existente: 'ruta/...' }   → no lo tocó; se deja tal cual
 *   - { bytes | base64, ... }     → eligió uno nuevo; se sube y se borra el anterior
 * El anterior se borra para no acumular archivos que ya nadie va a abrir.
 */
async function resolverAdjunto(carpeta, foto, anterior) {
  if (foto?.existente) return anterior;
  const nuevo = foto ? await subirFoto(carpeta, foto) : null;
  if (anterior && anterior !== nuevo) {
    const { error } = await supabase.storage.from(BUCKET).remove([anterior]);
    if (error) console.warn('No se pudo borrar el archivo anterior', error);   // no es motivo para perder la edición
  }
  return nuevo;
}

export async function editarGasto(id, mantenimientoId, p) {
  const comprobante_url = await resolverAdjunto(`mantenimientos/${mantenimientoId}`, p.foto, p.comprobante_anterior);
  return chk(await supabase.from('mantenimiento_gastos').update({
    fecha: p.fecha, categoria: p.categoria, descripcion: p.descripcion, proveedor: p.proveedor || null,
    monto: p.monto, estado: p.estado, comprobante_tipo: p.comprobante_tipo || null, comprobante_nro: p.comprobante_nro || null, comprobante_url,
  }).eq('id', id).select().single());
}

export async function editarEvento(id, mantenimientoId, p) {
  const foto_url = await resolverAdjunto(`mantenimientos/${mantenimientoId}`, p.foto, p.foto_anterior);
  return chk(await supabase.from('mantenimiento_eventos').update({ tipo: p.tipo, nota: p.nota, foto_url }).eq('id', id).select().single());
}

export const borrarGasto = async (id) => chk(await supabase.from('mantenimiento_gastos').delete().eq('id', id));
export const borrarEvento = async (id) => chk(await supabase.from('mantenimiento_eventos').delete().eq('id', id));
