/**
 * supabase-data.js — Capa de datos (Fase 1: Propiedades, Secciones, Personas,
 * Catálogos, Storage, KPIs de dashboard). Cada función retorna los datos o
 * lanza el error de Supabase para que la UI lo capture y muestre un toast.
 */
import { supabase } from './supabase-client.js';
import { STORAGE_BUCKET } from './config.js';

/* ============================== CATÁLOGOS ================================ */
export async function getCatalogo(tipo) {
  const { data, error } = await supabase
    .from('catalogos')
    .select('id, valor, orden')
    .eq('tipo', tipo)
    .eq('activo', true)
    .order('orden', { ascending: true });
  if (error) throw error;
  return data;
}

/* ============================= PROPIEDADES ================================ */
export async function listPropiedades({ search = '' } = {}) {
  let query = supabase
    .from('propiedades')
    .select('id, nombre_referencial, tipo, direccion, distrito, n_pisos, notas, propietario_id, personas:propietario_id(nombre), secciones(id, estado), propiedades_fotos(url_storage, orden)')
    .order('created_at', { ascending: false });

  if (search) {
    query = query.or(`nombre_referencial.ilike.%${search}%,direccion.ilike.%${search}%,distrito.ilike.%${search}%`);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function getPropiedad(id) {
  const { data, error } = await supabase
    .from('propiedades')
    .select(`
      *,
      propietario:propietario_id ( id, nombre, dni_ruc, telefono ),
      propiedades_fotos ( id, url_storage, descripcion, orden ),
      propiedades_documentos ( id, tipo, url_storage, descripcion ),
      secciones ( id, nombre, tipo_seccion, area_m2, habitaciones, banos, cocheras, estado,
                  precio_venta, precio_alquiler_referencial, tiene_medidor_propio_luz,
                  tiene_medidor_propio_agua, partida_registral, codigo_pu_hr, orden, notas )
    `)
    .eq('id', id)
    .single();
  if (error) throw error;
  data.secciones = (data.secciones ?? []).sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  return data;
}

export async function createPropiedad(payload) {
  const { data, error } = await supabase.from('propiedades').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function updatePropiedad(id, payload) {
  const { data, error } = await supabase.from('propiedades').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function deletePropiedad(id) {
  const { error } = await supabase.from('propiedades').delete().eq('id', id);
  if (error) throw error;
}

export async function addPropiedadFoto(propiedadId, urlStorage, descripcion = '') {
  const { data, error } = await supabase
    .from('propiedades_fotos')
    .insert({ propiedad_id: propiedadId, url_storage: urlStorage, descripcion })
    .select().single();
  if (error) throw error;
  return data;
}

export async function removePropiedadFoto(fotoId) {
  const { error } = await supabase.from('propiedades_fotos').delete().eq('id', fotoId);
  if (error) throw error;
}

/* =============================== SECCIONES ================================ */
export async function createSeccion(payload) {
  const { data, error } = await supabase.from('secciones').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function updateSeccion(id, payload) {
  const { data, error } = await supabase.from('secciones').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function deleteSeccion(id) {
  const { error } = await supabase.from('secciones').delete().eq('id', id);
  if (error) throw error;
}

/* ================================ PERSONAS ================================= */
export async function listPersonas({ search = '', rol = '' } = {}) {
  let query = supabase
    .from('personas')
    .select('id, nombre, tipo_documento, dni_ruc, telefono, email, notas, personas_roles(rol)')
    .order('nombre', { ascending: true });

  if (search) {
    query = query.or(`nombre.ilike.%${search}%,dni_ruc.ilike.%${search}%,email.ilike.%${search}%`);
  }
  const { data, error } = await query;
  if (error) throw error;
  const filtered = rol ? data.filter((p) => p.personas_roles?.some((r) => r.rol === rol)) : data;
  return filtered;
}

export async function getPersona(id) {
  const { data, error } = await supabase
    .from('personas')
    .select('*, personas_roles(rol)')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data;
}

export async function createPersona(payload, roles = []) {
  const { data, error } = await supabase.from('personas').insert(payload).select().single();
  if (error) throw error;
  if (roles.length) {
    const rows = roles.map((rol) => ({ persona_id: data.id, rol }));
    const { error: rolesError } = await supabase.from('personas_roles').insert(rows);
    if (rolesError) throw rolesError;
  }
  return data;
}

export async function updatePersona(id, payload, roles = []) {
  const { data, error } = await supabase.from('personas').update(payload).eq('id', id).select().single();
  if (error) throw error;

  const { error: delError } = await supabase.from('personas_roles').delete().eq('persona_id', id);
  if (delError) throw delError;
  if (roles.length) {
    const rows = roles.map((rol) => ({ persona_id: id, rol }));
    const { error: insError } = await supabase.from('personas_roles').insert(rows);
    if (insError) throw insError;
  }
  return data;
}

export async function deletePersona(id) {
  const { error } = await supabase.from('personas').delete().eq('id', id);
  if (error) throw error;
}

/* ================================ STORAGE =================================== */
/**
 * Sube un archivo al bucket configurado bajo una carpeta lógica
 * (ej. `propiedades/{propiedad_id}`) y devuelve la ruta guardada en BD.
 * El bucket es privado: para mostrar la imagen usa getSignedUrl().
 */
export async function uploadArchivo(file, folder) {
  const ext = file.name.split('.').pop();
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, file, { upsert: false });
  if (error) throw error;
  return path;
}

export async function getSignedUrl(path, expiresInSeconds = 3600) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrl(path, expiresInSeconds);
  if (error) throw error;
  return data.signedUrl;
}

export async function removeArchivo(path) {
  const { error } = await supabase.storage.from(STORAGE_BUCKET).remove([path]);
  if (error) throw error;
}

/* =========================== SECCIONES (helpers) ============================ */
export async function listSeccionesDisponibles({ paraVenta = false } = {}) {
  const estados = paraVenta ? ['disponible', 'en_venta'] : ['disponible', 'en_alquiler'];
  const { data, error } = await supabase
    .from('secciones')
    .select('id, nombre, tipo_seccion, estado, precio_venta, precio_alquiler_referencial, propiedad_id, propiedades(nombre_referencial)')
    .in('estado', estados)
    .order('nombre', { ascending: true });
  if (error) throw error;
  return data;
}

export async function listSeccionesPorPropiedad(propiedadId) {
  const { data, error } = await supabase
    .from('secciones')
    .select('id, nombre, tipo_seccion, estado, tiene_medidor_propio_luz, tiene_medidor_propio_agua, partida_registral, codigo_pu_hr')
    .eq('propiedad_id', propiedadId)
    .order('orden', { ascending: true });
  if (error) throw error;
  return data;
}

/* ============================== CONTRATOS =================================== */
export async function listContratosAlquiler({ search = '' } = {}) {
  let query = supabase
    .from('contratos_alquiler')
    .select(`
      id, monto_renta, moneda, dia_vencimiento, fecha_inicio, fecha_fin, estado, deposito_garantia, renovacion_automatica, notas, n_ocupantes,
      seccion:seccion_id ( id, nombre, propiedad_id, propiedades(nombre_referencial, distrito) ),
      inquilino:inquilino_id ( id, nombre, telefono ),
      agente:agente_id ( id, nombre ),
      aval:aval_id ( id, nombre, telefono ),
      servicios_fijos:contratos_alquiler_servicios_fijos ( id, tipo_servicio_id, monto_fijo, notas ),
      secciones_contrato:contratos_alquiler_secciones ( id, seccion_id, monto_renta, fecha_inicio, fecha_fin, es_adenda, numero_adenda, notas, seccion:seccion_id(id, nombre) )
    `)
    .order('fecha_inicio', { ascending: false });
  const { data, error } = await query;
  if (error) throw error;
  if (search) {
    const s = search.toLowerCase();
    return data.filter((c) =>
      c.inquilino?.nombre?.toLowerCase().includes(s) ||
      c.seccion?.nombre?.toLowerCase().includes(s) ||
      c.seccion?.propiedades?.nombre_referencial?.toLowerCase().includes(s));
  }
  return data;
}

export async function getContratoAlquiler(id) {
  const { data, error } = await supabase
    .from('contratos_alquiler')
    .select(`*, seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial, distrito)), inquilino:inquilino_id(id, nombre), agente:agente_id(id, nombre), aval:aval_id(id, nombre), servicios_fijos:contratos_alquiler_servicios_fijos(id, tipo_servicio_id, monto_fijo, notas), secciones_contrato:contratos_alquiler_secciones(id, seccion_id, monto_renta, fecha_inicio, fecha_fin, es_adenda, numero_adenda, notas, seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial, distrito)))`)
    .eq('id', id).single();
  if (error) throw error;
  return data;
}

export async function createContratoAlquiler(payload) {
  const { data, error } = await supabase.from('contratos_alquiler').insert(payload).select().single();
  if (error) throw error;
  return data;
}

/** Crea/actualiza las cuotas de garantía del contrato según su plan (SQL 40). Idempotente. */
export async function generarCuotasGarantia(contratoId) {
  const { error } = await supabase.rpc('generar_cuotas_garantia', { p_contrato_id: contratoId });
  if (error) throw error;
}

export async function updateContratoAlquiler(id, payload) {
  const { data, error } = await supabase.from('contratos_alquiler').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

// Cuotas de alquiler de un contrato que TODAVÍA no están cobradas del todo
// (pendiente / vencida / parcial) — se usa al editar el contrato para avisar
// cuáles cuotas futuras se verían afectadas si cambia el monto de renta. Las
// ya pagadas o anuladas nunca se tocan: alterarlas rompería el historial de
// cobros ya cerrado.
export async function listCuotasAlquilerPendientes(contratoId) {
  const { data, error } = await supabase
    .from('cuotas')
    .select('id, monto, fecha_vencimiento, estado, numero_cuota')
    .eq('origen', 'alquiler')
    .eq('contrato_id', contratoId)
    .in('estado', ['pendiente', 'vencida', 'parcial'])
    .order('fecha_vencimiento', { ascending: true });
  if (error) throw error;
  return data;
}

// Aplica el nuevo monto de renta a esas mismas cuotas pendientes/vencidas/
// parciales — se llama justo después de guardar el contrato, y solo si el
// usuario confirmó el aviso (ver bindFormAlquiler en contratos.js). No crea
// ni elimina cuotas, solo corrige el monto de las que ya existían.
export async function actualizarMontoCuotasAlquilerPendientes(contratoId, nuevoMonto) {
  const { data, error } = await supabase
    .from('cuotas')
    .update({ monto: nuevoMonto })
    .eq('origen', 'alquiler')
    .eq('contrato_id', contratoId)
    .in('estado', ['pendiente', 'vencida', 'parcial'])
    .select('id');
  if (error) throw error;
  return data;
}

// Fechas de vencimiento mensuales que le corresponden a un contrato según su
// inicio / día de pago / fin (el día se recorta al último día del mes, p.ej.
// 30 → 28 en febrero). Sin fecha_fin se proyecta hasta `hasta` (YYYY-MM-DD).
function calcularFechasCronograma({ fecha_inicio, dia_vencimiento, fecha_fin }, hasta) {
  const limite = fecha_fin || hasta;
  const [y0, m0] = fecha_inicio.split('-').map(Number);
  const fechas = [];
  for (let i = 0; i < 600; i += 1) {
    const y = y0 + Math.floor((m0 - 1 + i) / 12);
    const m = ((m0 - 1 + i) % 12) + 1;
    const ultimoDia = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const d = Math.min(Number(dia_vencimiento), ultimoDia);
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (iso > limite) break;
    if (iso >= fecha_inicio) fechas.push(iso);
  }
  return fechas;
}

// Compara el cronograma que tendría el contrato con las fechas dadas contra
// las cuotas que ya existen y devuelve qué se anularía (cuotas pendientes /
// vencidas SIN pagos que ya no calzan con el cronograma) y qué se crearía.
// No modifica nada — sirve para avisar al usuario antes de guardar.
// reemplazarTodo (cambio de fechas/día de pago): se anulan TODAS las cuotas del
// contrato y se crea el cronograma nuevo; si alguna ya tiene un pago vigente
// (no anulado) NO se puede — se devuelve en `bloqueadas` y el caller debe
// impedir guardar hasta que anulen ese pago en Cobranzas > Abonos.
export async function planCronogramaAlquiler(contratoId, valores, { soloObsoletas = false, reemplazarTodo = false } = {}) {
  const { data: cuotas, error } = await supabase
    .from('cuotas')
    .select('id, numero_cuota, fecha_vencimiento, estado')
    .eq('origen', 'alquiler').eq('contrato_id', contratoId).neq('estado', 'anulada')
    .order('fecha_vencimiento', { ascending: true });
  if (error) throw error;
  const ids = cuotas.map((c) => c.id);
  let conPago = new Set();
  if (ids.length) {
    const { data: pagos, error: ePagos } = await supabase.from('pagos').select('cuota_id, estado').in('cuota_id', ids);
    if (ePagos) throw ePagos;
    conPago = new Set(pagos.filter((p) => p.estado !== 'anulado').map((p) => p.cuota_id));
  }
  const hoy = new Date();
  const proyeccion = new Date(Date.UTC(hoy.getFullYear() + 1, hoy.getMonth(), hoy.getDate())).toISOString().slice(0, 10);
  const ultimaExistente = cuotas.length ? cuotas[cuotas.length - 1].fecha_vencimiento : '';
  const hasta = ultimaExistente > proyeccion ? ultimaExistente : proyeccion;
  const fechas = calcularFechasCronograma(valores, hasta);
  if (reemplazarTodo) {
    const bloqueadas = cuotas.filter((c) => conPago.has(c.id) || c.estado === 'pagada' || c.estado === 'parcial');
    return {
      anular: cuotas.filter((c) => !bloqueadas.includes(c)),
      crear: fechas.map((f, i) => ({ fecha_vencimiento: f, numero_cuota: i + 1 })),
      bloqueadas,
    };
  }
  const setFechas = new Set(fechas);
  const finContrato = valores.fecha_fin || '9999-12-31';
  const mesesConCuotaCorrecta = new Set(cuotas.filter((c) => setFechas.has(c.fecha_vencimiento)).map((c) => c.fecha_vencimiento.slice(0, 7)));
  const anular = cuotas.filter((c) => {
    if (!['pendiente', 'vencida'].includes(c.estado) || conPago.has(c.id) || setFechas.has(c.fecha_vencimiento)) return false;
    if (!soloObsoletas) return true;
    // Sin cambio de fechas solo se limpian las claramente sobrantes: fuera del
    // rango del contrato, o en un mes que ya tiene su cuota correcta (duplicada).
    return c.fecha_vencimiento < valores.fecha_inicio || c.fecha_vencimiento > finContrato
      || mesesConCuotaCorrecta.has(c.fecha_vencimiento.slice(0, 7));
  });
  const existentes = new Set(cuotas.filter((c) => !anular.includes(c)).map((c) => c.fecha_vencimiento));
  const crear = (soloObsoletas ? [] : fechas)
    .map((f, i) => ({ fecha_vencimiento: f, numero_cuota: i + 1 }))
    .filter((c) => !existentes.has(c.fecha_vencimiento));
  return { anular, crear, bloqueadas: [] };
}

// Aplica el plan: anula (no borra) las cuotas obsoletas y crea las faltantes
// con el monto vigente del contrato.
export async function aplicarCronogramaAlquiler(contratoId, plan, monto) {
  if (plan.anular.length) {
    const { error } = await supabase.from('cuotas').update({ estado: 'anulada' }).in('id', plan.anular.map((c) => c.id));
    if (error) throw error;
  }
  if (plan.crear.length) {
    const filas = plan.crear.map((c) => ({
      origen: 'alquiler', contrato_id: contratoId, numero_cuota: c.numero_cuota, concepto: 'Renta mensual',
      monto, fecha_vencimiento: c.fecha_vencimiento, estado: 'pendiente',
    }));
    const { error } = await supabase.from('cuotas').insert(filas);
    if (error) throw error;
  }
}

// Secciones que cubre un contrato de alquiler (uno o varias — ej. un
// inquilino que toma 2 pisos, o que amplía después con una "adenda" al
// tomar un piso más). Reemplaza siempre TODA la lista, igual que
// guardarRepartoMedidor/guardarServiciosFijosContrato — el caller
// (contratos.js) ya arma cada fila con su es_adenda/numero_adenda correcto
// antes de llamar, comparando contra lo que había cargado del contrato.
export async function guardarSeccionesContrato(contratoAlquilerId, filas) {
  const { error: delError } = await supabase.from('contratos_alquiler_secciones').delete().eq('contrato_alquiler_id', contratoAlquilerId);
  if (delError) throw delError;
  if (!filas.length) return [];
  const rows = filas.map((f) => ({
    contrato_alquiler_id: contratoAlquilerId,
    seccion_id: f.seccion_id,
    monto_renta: f.monto_renta,
    fecha_inicio: f.fecha_inicio,
    fecha_fin: f.fecha_fin ?? null,
    es_adenda: !!f.es_adenda,
    numero_adenda: f.numero_adenda ?? null,
    notas: f.notas ?? null,
  }));
  const { data, error } = await supabase.from('contratos_alquiler_secciones').insert(rows).select();
  if (error) throw error;
  return data;
}

// Contratos de alquiler VIGENTES/por_vencer que cubren alguna de las
// secciones dadas, con TODAS sus secciones (no solo las que coinciden) y sus
// servicios de monto fijo — para poder prorratear un monto fijo de contrato
// entre todas las secciones que le corresponden (ej. agua fija de un
// contrato que cubre 3 pisos, repartida entre los que no tienen medidor).
export async function listContratosVigentesConServiciosFijos(seccionIds) {
  if (!seccionIds?.length) return [];
  const { data: enlaces, error: e1 } = await supabase
    .from('contratos_alquiler_secciones')
    .select('contrato_alquiler_id, seccion_id, contrato:contrato_alquiler_id!inner(estado)')
    .in('seccion_id', seccionIds)
    .in('contrato.estado', ['vigente', 'por_vencer']);
  if (e1) throw e1;
  const contratoIds = [...new Set((enlaces ?? []).map((e) => e.contrato_alquiler_id))];
  if (!contratoIds.length) return [];

  const [{ data: todasSecciones, error: e2 }, { data: serviciosFijos, error: e3 }] = await Promise.all([
    supabase.from('contratos_alquiler_secciones').select('contrato_alquiler_id, seccion_id').in('contrato_alquiler_id', contratoIds),
    supabase.from('contratos_alquiler_servicios_fijos').select('contrato_alquiler_id, tipo_servicio_id, monto_fijo').in('contrato_alquiler_id', contratoIds),
  ]);
  if (e2) throw e2;
  if (e3) throw e3;

  const porContrato = new Map();
  contratoIds.forEach((id) => porContrato.set(id, { contratoId: id, seccionIds: [], serviciosFijos: new Map() }));
  (todasSecciones ?? []).forEach((r) => porContrato.get(r.contrato_alquiler_id)?.seccionIds.push(r.seccion_id));
  (serviciosFijos ?? []).forEach((sf) => porContrato.get(sf.contrato_alquiler_id)?.serviciosFijos.set(sf.tipo_servicio_id, Number(sf.monto_fijo)));
  return Array.from(porContrato.values());
}

// Montos fijos de servicio por contrato (ej. agua fija S/50/mes para un
// local sin medidor) — reemplaza siempre TODA la lista del contrato, igual
// que guardarRepartoMedidor: más simple que hacer diffs fila por fila.
// Qué pasaría con los consumos YA calculados (método monto_fijo) de este
// contrato si el monto fijo mensual de un servicio cambia. El monto fijo viaja
// copiado en cada calculo_servicios_detalle, así que cambiarlo en el contrato
// no tocaba lo ya generado. Se reparte el nuevo monto entre las filas
// monto_fijo del mismo servicio/periodo (igual que el prorrateo original) y se
// ajusta la cuota solo si sigue sin pagos; pagadas/parciales se reportan como
// "bloqueadas" y nunca se modifican. No escribe nada.
export async function planSincronizarMontoFijoServicios(contratoId, serviciosFijos) {
  const nuevos = new Map((serviciosFijos ?? []).map((sf) => [sf.tipo_servicio_id, Number(sf.monto_fijo)]));
  if (!nuevos.size) return { items: [], bloqueadas: [] };
  const { data, error } = await supabase
    .from('calculo_servicios_detalle')
    .select('id, seccion_id, tarifa_por_persona, n_personas, monto_calculado, cuota_id, calculo_periodo:calculo_periodo_id(periodo, tipo_servicio_id, tipo_servicio:tipo_servicio_id(nombre)), cuota:cuota_id(id, estado, monto, pagos(id, estado))')
    .eq('contrato_alquiler_id', contratoId)
    .eq('metodo', 'monto_fijo');
  if (error) throw error;
  const filas = (data ?? []).filter((d) => nuevos.has(d.calculo_periodo?.tipo_servicio_id));
  const porGrupo = new Map();
  filas.forEach((d) => {
    const k = `${d.calculo_periodo.tipo_servicio_id}|${d.calculo_periodo.periodo}`;
    porGrupo.set(k, (porGrupo.get(k) ?? 0) + 1);
  });
  const items = [], bloqueadas = [];
  filas.forEach((d) => {
    const tipoId = d.calculo_periodo.tipo_servicio_id;
    const n = porGrupo.get(`${tipoId}|${d.calculo_periodo.periodo}`) || 1;
    const despues = Math.round((nuevos.get(tipoId) / n) * 100) / 100;
    const antes = Number(d.monto_calculado);
    if (Math.abs(despues - antes) < 0.009) return;
    const base = {
      detalleId: d.id, cuotaId: d.cuota_id, cuotaMonto: d.cuota ? Number(d.cuota.monto) : null,
      nPersonas: d.n_personas || 1, periodo: d.calculo_periodo.periodo,
      tipoNombre: d.calculo_periodo.tipo_servicio?.nombre ?? 'Servicio', antes, despues,
    };
    if (!d.cuota) { items.push({ ...base, sinCuota: true }); return; }
    if (d.cuota.estado === 'anulada') return;
    const tienePagos = (d.cuota.pagos ?? []).some((p) => p.estado !== 'anulado');
    if (['pendiente', 'vencida'].includes(d.cuota.estado) && !tienePagos) items.push(base);
    else bloqueadas.push(base);
  });
  const orden = (a, b) => a.periodo.localeCompare(b.periodo);
  return { items: items.sort(orden), bloqueadas: bloqueadas.sort(orden) };
}

export async function aplicarSincronizacionMontoFijoServicios(items) {
  const deltaPorCuota = new Map();
  for (const it of items) {
    const { error } = await supabase.from('calculo_servicios_detalle')
      .update({ tarifa_por_persona: Math.round((it.despues / it.nPersonas) * 100) / 100, monto_calculado: it.despues })
      .eq('id', it.detalleId);
    if (error) throw error;
    if (it.cuotaId) {
      const acc = deltaPorCuota.get(it.cuotaId) ?? { base: it.cuotaMonto, delta: 0 };
      acc.delta += it.despues - it.antes;
      deltaPorCuota.set(it.cuotaId, acc);
    }
  }
  for (const [cuotaId, { base, delta }] of deltaPorCuota) {
    const { error } = await supabase.from('cuotas')
      .update({ monto: Math.round((base + delta) * 100) / 100 })
      .eq('id', cuotaId).in('estado', ['pendiente', 'vencida']);
    if (error) throw error;
  }
  return deltaPorCuota.size;
}

export async function guardarServiciosFijosContrato(contratoAlquilerId, items) {
  const { error: delError } = await supabase.from('contratos_alquiler_servicios_fijos').delete().eq('contrato_alquiler_id', contratoAlquilerId);
  if (delError) throw delError;
  if (!items.length) return [];
  const rows = items.map((it) => ({ contrato_alquiler_id: contratoAlquilerId, tipo_servicio_id: it.tipo_servicio_id, monto_fijo: it.monto_fijo, notas: it.notas ?? null }));
  const { data, error } = await supabase.from('contratos_alquiler_servicios_fijos').insert(rows).select();
  if (error) throw error;
  return data;
}

export async function listContratosVenta({ search = '' } = {}) {
  const { data, error } = await supabase
    .from('contratos_venta')
    .select(`
      id, precio_pactado, forma_pago, fecha_firma, estado, n_cuotas, notas,
      seccion:seccion_id ( id, nombre, propiedad_id, propiedades(nombre_referencial, distrito) ),
      comprador:comprador_id ( id, nombre, telefono ),
      agente:agente_id ( id, nombre ),
      aval:aval_id ( id, nombre, telefono )
    `)
    .order('fecha_firma', { ascending: false });
  if (error) throw error;
  if (search) {
    const s = search.toLowerCase();
    return data.filter((c) =>
      c.comprador?.nombre?.toLowerCase().includes(s) ||
      c.seccion?.nombre?.toLowerCase().includes(s) ||
      c.seccion?.propiedades?.nombre_referencial?.toLowerCase().includes(s));
  }
  return data;
}

export async function getContratoVenta(id) {
  const { data, error } = await supabase
    .from('contratos_venta')
    .select(`*, seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial, distrito)), comprador:comprador_id(id, nombre), agente:agente_id(id, nombre), aval:aval_id(id, nombre)`)
    .eq('id', id).single();
  if (error) throw error;
  return data;
}

export async function createContratoVenta(payload) {
  const { data, error } = await supabase.from('contratos_venta').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function updateContratoVenta(id, payload) {
  const { data, error } = await supabase.from('contratos_venta').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

/* ========================== COMISIONES DE AGENTES ============================ */
export async function createComisionAgente(payload) {
  const { data, error } = await supabase.from('comisiones_agentes').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function listComisionesAgentes() {
  const { data, error } = await supabase
    .from('comisiones_agentes')
    .select('id, agente_id, contrato_tipo, contrato_id, monto, porcentaje, estado, fecha_pago, notas, created_at, agente:agente_id(nombre)')
    .order('created_at', { ascending: false });
  if (error) throw error;

  // contrato_id es una FK lógica (apunta a contratos_alquiler o
  // contratos_venta según contrato_tipo, no hay una sola tabla), así que se
  // resuelve el inquilino/comprador y la fecha de inicio con consultas
  // aparte agrupadas por tipo — mismo patrón que ya usa listCuotas().
  const idsAlquiler = data.filter((c) => c.contrato_tipo === 'alquiler').map((c) => c.contrato_id);
  const idsVenta = data.filter((c) => c.contrato_tipo === 'venta').map((c) => c.contrato_id);
  const [alquileres, ventas] = await Promise.all([
    idsAlquiler.length
      ? supabase.from('contratos_alquiler').select('id, fecha_inicio, inquilino:inquilino_id(nombre)').in('id', idsAlquiler)
      : Promise.resolve({ data: [] }),
    idsVenta.length
      ? supabase.from('contratos_venta').select('id, fecha_firma, comprador:comprador_id(nombre)').in('id', idsVenta)
      : Promise.resolve({ data: [] }),
  ]);
  const alquilerPorId = new Map((alquileres.data ?? []).map((c) => [c.id, c]));
  const ventaPorId = new Map((ventas.data ?? []).map((c) => [c.id, c]));

  return data.map((c) => {
    if (c.contrato_tipo === 'alquiler') {
      const contrato = alquilerPorId.get(c.contrato_id);
      return { ...c, clienteNombre: contrato?.inquilino?.nombre ?? null, fechaInicioContrato: contrato?.fecha_inicio ?? null };
    }
    if (c.contrato_tipo === 'venta') {
      const contrato = ventaPorId.get(c.contrato_id);
      return { ...c, clienteNombre: contrato?.comprador?.nombre ?? null, fechaInicioContrato: contrato?.fecha_firma ?? null };
    }
    return { ...c, clienteNombre: null, fechaInicioContrato: null };
  });
}

export async function marcarComisionPagada(id, comprobanteUrl = null) {
  const payload = { estado: 'pagada', fecha_pago: new Date().toISOString().slice(0, 10) };
  if (comprobanteUrl) payload.comprobante_url = comprobanteUrl;
  const { data, error } = await supabase.from('comisiones_agentes').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

/* ============================ CUOTAS Y COBRANZAS ============================= */
export async function listCuotas({ origen = '', estado = '', search = '', propiedadId = '', tipoServicioId = '', deudor = '', periodo = '' } = {}) {
  // Columnas del correlativo (SQL 29): si todavía no se ejecutó, se reintenta sin ellas.
  const COLS = 'id, origen, contrato_id, calculo_servicio_detalle_id, numero_cuota, concepto, monto, fecha_vencimiento, estado, mora_aplicada, created_at';
  const COLS_NRO = ', nro_cobro, nro_cobro_serie, impresa_at, n_impresiones, archivada_at, papel_retirado_at';
  const armarQuery = (conNro) => {
  let query = supabase
    .from('cuotas')
    .select(`${COLS}${conNro ? COLS_NRO : ''}, pagos ( id, monto, estado )`)
    .order('fecha_vencimiento', { ascending: true });
  if (origen) query = query.eq('origen', origen);
  if (estado === 'activas') query = query.neq('estado', 'anulada');
  else if (estado) query = query.eq('estado', estado);
  // Filtro por mes de vencimiento (periodo = 'YYYY-MM') usando rango de fecha
  // — se resuelve en el servidor porque fecha_vencimiento sí es una columna
  // directa de cuotas (a diferencia de propiedad/servicio, que dependen del
  // origen y se resuelven más abajo).
  if (periodo) {
    const [y, m] = periodo.split('-').map(Number);
    const desde = `${periodo}-01`;
    const siguiente = new Date(y, m, 1); // día 1 del mes siguiente
    const hasta = `${siguiente.getFullYear()}-${String(siguiente.getMonth() + 1).padStart(2, '0')}-01`;
    query = query.gte('fecha_vencimiento', desde).lt('fecha_vencimiento', hasta);
  }
  return query;
  };
  let { data, error } = await armarQuery(true);
  if (error && /nro_cobro|impresa_at|n_impresiones|archivada_at|papel_retirado_at/.test(error.message ?? '')) {
    ({ data, error } = await armarQuery(false));
  }
  if (error) throw error;

  // Resolver el "deudor" y referencia segun el origen, en llamadas separadas
  // agrupadas (evita N+1 con joins logicos que Supabase no puede hacer directo
  // porque contrato_id apunta a dos tablas distintas segun el origen).
  const idsAlquiler = data.filter((c) => (c.origen === 'alquiler' || c.origen === 'mantenimiento' || c.origen === 'garantia') && c.contrato_id).map((c) => c.contrato_id);
  const idsVenta = data.filter((c) => c.origen === 'venta' && c.contrato_id).map((c) => c.contrato_id);
  const idsDetalle = data.filter((c) => c.origen === 'servicio' && c.calculo_servicio_detalle_id).map((c) => c.calculo_servicio_detalle_id);
  const idsPrestamo = data.filter((c) => c.origen === 'prestamo' && c.contrato_id).map((c) => c.contrato_id);

  const [alquileres, ventas, detalles, prestamos] = await Promise.all([
    idsAlquiler.length
      ? supabase.from('contratos_alquiler').select('id, inquilino:inquilino_id(nombre, telefono), seccion:seccion_id(nombre, propiedad_id, propiedades(nombre_referencial)), secciones_contrato:contratos_alquiler_secciones(seccion:seccion_id(nombre))').in('id', idsAlquiler)
      : Promise.resolve({ data: [] }),
    idsVenta.length
      ? supabase.from('contratos_venta').select('id, comprador:comprador_id(nombre, telefono), seccion:seccion_id(nombre, propiedad_id, propiedades(nombre_referencial))').in('id', idsVenta)
      : Promise.resolve({ data: [] }),
    idsDetalle.length
      ? supabase.from('calculo_servicios_detalle').select('id, seccion:seccion_id(nombre, propiedad_id, propiedades(nombre_referencial)), calculo_periodo:calculo_periodo_id(periodo, tipo_servicio_id, tipo_servicio:tipo_servicio_id(nombre)), contrato_alquiler:contrato_alquiler_id(inquilino:inquilino_id(nombre, telefono), seccion:seccion_id(nombre), secciones_contrato:contratos_alquiler_secciones(seccion:seccion_id(nombre)))').in('id', idsDetalle)
      : Promise.resolve({ data: [] }),
    idsPrestamo.length
      ? supabase.from('contratos_prestamo').select('id, prestatario:prestatario_id(nombre, telefono), prestamista:prestamista_id(nombre)').in('id', idsPrestamo)
      : Promise.resolve({ data: [] }),
  ]);

  const mapPrestamo = new Map((prestamos.data ?? []).map((p) => [p.id, p]));
  const mapAlquiler = new Map((alquileres.data ?? []).map((a) => [a.id, a]));
  const mapVenta = new Map((ventas.data ?? []).map((v) => [v.id, v]));
  const mapDetalle = new Map((detalles.data ?? []).map((d) => [d.id, d]));

  // Un contrato puede cubrir varias secciones (ampliación por adenda, ej.
  // Piso 4 + Piso 5): se listan todas, sin repetir y con la principal primero.
  function nombresSeccionesContrato(contrato, nombrePrincipal) {
    const nombres = [];
    const add = (n) => { if (n && !nombres.includes(n)) nombres.push(n); };
    add(nombrePrincipal ?? contrato?.seccion?.nombre);
    (contrato?.secciones_contrato ?? []).forEach((sc) => add(sc.seccion?.nombre));
    return nombres.join(' + ') || '';
  }

  const enriched = data.map((c) => {
    let deudor = '—', referencia = '—', propId = null, tipoServId = null, telefono = null, propiedadNombre = '—';
    if (c.origen === 'alquiler' || c.origen === 'mantenimiento' || c.origen === 'garantia') {
      const a = mapAlquiler.get(c.contrato_id);
      deudor = a?.inquilino?.nombre ?? '—';
      telefono = a?.inquilino?.telefono ?? null;
      propId = a?.seccion?.propiedad_id ?? null;
      propiedadNombre = a?.seccion?.propiedades?.nombre_referencial ?? '—';
      referencia = a ? `${a.seccion?.propiedades?.nombre_referencial ?? ''} · ${nombresSeccionesContrato(a, a.seccion?.nombre)}` : '—';
    } else if (c.origen === 'prestamo') {
      const p = mapPrestamo.get(c.contrato_id);
      deudor = p?.prestatario?.nombre ?? '—';
      telefono = p?.prestatario?.telefono ?? null;
      referencia = p ? `Préstamo · prestamista ${p.prestamista?.nombre ?? '—'}` : '—';
    } else if (c.origen === 'venta') {
      const v = mapVenta.get(c.contrato_id);
      deudor = v?.comprador?.nombre ?? '—';
      telefono = v?.comprador?.telefono ?? null;
      propId = v?.seccion?.propiedad_id ?? null;
      propiedadNombre = v?.seccion?.propiedades?.nombre_referencial ?? '—';
      referencia = v ? `${v.seccion?.propiedades?.nombre_referencial ?? ''} · ${v.seccion?.nombre ?? ''}` : '—';
    } else if (c.origen === 'servicio') {
      const d = mapDetalle.get(c.calculo_servicio_detalle_id);
      deudor = d?.contrato_alquiler?.inquilino?.nombre ?? '—';
      telefono = d?.contrato_alquiler?.inquilino?.telefono ?? null;
      propId = d?.seccion?.propiedad_id ?? null;
      tipoServId = d?.calculo_periodo?.tipo_servicio_id ?? null;
      propiedadNombre = d?.seccion?.propiedades?.nombre_referencial ?? '—';
      referencia = d ? `${d.seccion?.propiedades?.nombre_referencial ?? ''} · ${nombresSeccionesContrato(d.contrato_alquiler, d.seccion?.nombre)} · ${d.calculo_periodo?.tipo_servicio?.nombre ?? ''}` : '—';
    }
    const totalPagado = (c.pagos ?? []).filter((p) => p.estado !== 'anulado').reduce((s, p) => s + Number(p.monto), 0);
    return { ...c, deudor, telefono, referencia, propiedadNombre, propiedadId: propId, tipoServicioId: tipoServId, totalPagado, saldo: Number(c.monto) + Number(c.mora_aplicada) - totalPagado };
  });

  let result = enriched;
  if (propiedadId) result = result.filter((c) => c.propiedadId === propiedadId);
  if (tipoServicioId) result = result.filter((c) => c.tipoServicioId === tipoServicioId);
  if (deudor) result = result.filter((c) => c.deudor === deudor);
  if (search) {
    const s = search.toLowerCase();
    result = result.filter((c) => c.deudor.toLowerCase().includes(s) || c.referencia.toLowerCase().includes(s) || (c.concepto ?? '').toLowerCase().includes(s) || (c.nro_cobro ?? '').toLowerCase().includes(s));
  }
  return result;
}

/* ================================= REPORTES =================================== */
// Reporte consolidado de cuotas de servicio (agua/luz) de un periodo,
// agrupable por inmueble — pensado para imprimirse como el control físico
// que ya llevaban en Excel (columna INMUEBLE, INQUILINO, IMPORTE...).
// Reutiliza el mismo patrón de listCuotas (contrato_id es FK lógica, así que
// el detalle de cada cuota de servicio se resuelve en una consulta aparte).
export async function listCuotasServicioParaReporte({ periodo, tipoServicioId = '', soloPendientes = true } = {}) {
  if (!periodo) return [];
  let query = supabase
    .from('cuotas')
    .select('id, calculo_servicio_detalle_id, concepto, monto, mora_aplicada, fecha_vencimiento, estado, pagos(id, monto, fecha_pago, medio_pago, n_operacion, estado)')
    .eq('origen', 'servicio')
    .order('fecha_vencimiento', { ascending: true });
  if (soloPendientes) query = query.neq('estado', 'anulada');
  const { data: cuotas, error } = await query;
  if (error) throw error;
  if (!cuotas.length) return [];

  const idsDetalle = cuotas.filter((c) => c.calculo_servicio_detalle_id).map((c) => c.calculo_servicio_detalle_id);
  if (!idsDetalle.length) return [];
  const { data: detalles, error: e2 } = await supabase
    .from('calculo_servicios_detalle')
    .select(`
      id,
      seccion:seccion_id(nombre, propiedad_id, propiedades(nombre_referencial)),
      contrato_alquiler:contrato_alquiler_id(inquilino:inquilino_id(nombre)),
      calculo_periodo:calculo_periodo_id!inner(periodo, tipo_servicio_id, propiedad_id, tipo_servicio:tipo_servicio_id(nombre))
    `)
    .in('id', idsDetalle)
    .eq('calculo_periodo.periodo', periodo);
  if (e2) throw e2;
  const mapDetalle = new Map((detalles ?? []).map((d) => [d.id, d]));

  const filtrado = tipoServicioId
    ? (detalles ?? []).filter((d) => d.calculo_periodo?.tipo_servicio_id === tipoServicioId)
    : (detalles ?? []);
  const idsValidos = new Set(filtrado.map((d) => d.id));

  return cuotas
    .filter((c) => idsValidos.has(c.calculo_servicio_detalle_id))
    .map((c) => {
      const d = mapDetalle.get(c.calculo_servicio_detalle_id);
      // Una cuota puede tener varios pagos (cobro parcial en distintas
      // fechas) — se listan todos los no anulados, ordenados por fecha, así
      // el reporte puede mostrar "Fch. pago" y "Recibo/método" con más de
      // un valor cuando corresponda.
      const pagosValidos = (c.pagos ?? [])
        .filter((p) => p.estado !== 'anulado')
        .sort((a, b) => (a.fecha_pago ?? '').localeCompare(b.fecha_pago ?? ''));
      const totalPagado = pagosValidos.reduce((s, p) => s + Number(p.monto), 0);
      const importeTotal = Number(c.monto) + Number(c.mora_aplicada);
      const saldo = importeTotal - totalPagado;
      return {
        id: c.id,
        propiedadId: d?.seccion?.propiedad_id ?? d?.calculo_periodo?.propiedad_id ?? null,
        propiedadNombre: d?.seccion?.propiedades?.nombre_referencial ?? '—',
        seccionNombre: d?.seccion?.nombre ?? '—',
        inquilinoNombre: d?.contrato_alquiler?.inquilino?.nombre ?? '—',
        tipoServicioNombre: d?.calculo_periodo?.tipo_servicio?.nombre ?? '—',
        concepto: c.concepto,
        monto: Number(c.monto),
        moraAplicada: Number(c.mora_aplicada),
        importeTotal,
        totalPagado,
        saldo,
        estado: c.estado,
        fechaVencimiento: c.fecha_vencimiento,
        pagos: pagosValidos.map((p) => ({
          monto: Number(p.monto),
          fechaPago: p.fecha_pago,
          medioPago: p.medio_pago,
          nOperacion: p.n_operacion,
        })),
      };
    })
    .filter((r) => !soloPendientes || r.saldo > 0.009);
}

// Rango [desde, hasta) de fechas para un periodo 'YYYY-MM' — compartido por
// los reportes de alquiler y servicios para no repetir el cálculo del mes
// siguiente en cada función.
function rangoDePeriodo(periodo) {
  const [y, m] = periodo.split('-').map(Number);
  const desde = `${periodo}-01`;
  const siguiente = new Date(y, m, 1);
  const hasta = `${siguiente.getFullYear()}-${String(siguiente.getMonth() + 1).padStart(2, '0')}-01`;
  return { desde, hasta };
}

// Reporte consolidado de cuotas de ALQUILER (mensualidades de renta) de un
// periodo, agrupable por inmueble — mismo patrón y misma forma de fila que
// listCuotasServicioParaReporte, para poder reutilizar el mismo render de
// tabla en reportes.js. Un contrato multi-sección (varios pisos bajo un
// mismo contrato) se muestra con sus secciones unidas en seccionNombre,
// porque la cuota es una sola por contrato, no por sección.
export async function listCuotasAlquilerParaReporte({ periodo, propiedadId = '', soloPendientes = true } = {}) {
  if (!periodo) return [];
  const { desde, hasta } = rangoDePeriodo(periodo);
  let query = supabase
    .from('cuotas')
    .select('id, contrato_id, concepto, monto, mora_aplicada, fecha_vencimiento, estado, pagos(id, monto, fecha_pago, medio_pago, n_operacion, estado)')
    .eq('origen', 'alquiler')
    .gte('fecha_vencimiento', desde).lt('fecha_vencimiento', hasta)
    .order('fecha_vencimiento', { ascending: true });
  // Las anuladas (cuotas obsoletas/duplicadas) nunca deben figurar en reportes.
  query = query.neq('estado', 'anulada');
  const { data: cuotas, error } = await query;
  if (error) throw error;
  if (!cuotas.length) return [];

  const idsContrato = [...new Set(cuotas.map((c) => c.contrato_id).filter(Boolean))];
  if (!idsContrato.length) return [];
  const { data: contratos, error: e2 } = await supabase
    .from('contratos_alquiler')
    .select(`
      id, inquilino:inquilino_id(nombre),
      seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial)),
      secciones_contrato:contratos_alquiler_secciones(seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial)))
    `)
    .in('id', idsContrato);
  if (e2) throw e2;
  const mapContrato = new Map((contratos ?? []).map((c) => [c.id, c]));

  const filas = cuotas.map((c) => {
    const ct = mapContrato.get(c.contrato_id);
    const secciones = ct?.secciones_contrato?.length
      ? ct.secciones_contrato.map((sc) => sc.seccion).filter(Boolean)
      : (ct?.seccion ? [ct.seccion] : []);
    const pagosValidos = (c.pagos ?? [])
      .filter((p) => p.estado !== 'anulado')
      .sort((a, b) => (a.fecha_pago ?? '').localeCompare(b.fecha_pago ?? ''));
    const totalPagado = pagosValidos.reduce((s, p) => s + Number(p.monto), 0);
    const importeTotal = Number(c.monto) + Number(c.mora_aplicada);
    const saldo = importeTotal - totalPagado;
    return {
      id: c.id,
      propiedadId: secciones[0]?.propiedad_id ?? null,
      propiedadNombre: secciones[0]?.propiedades?.nombre_referencial ?? '—',
      seccionNombre: secciones.length ? secciones.map((s) => s.nombre).join(' + ') : '—',
      inquilinoNombre: ct?.inquilino?.nombre ?? '—',
      tipoServicioNombre: 'Alquiler',
      concepto: c.concepto,
      monto: Number(c.monto),
      moraAplicada: Number(c.mora_aplicada),
      importeTotal,
      totalPagado,
      saldo,
      // Importe 0 (ej. servicio de monto fijo S/ 0 ese mes): no hay nada que cobrar → no queda como pendiente.
      estado: (saldo <= 0.009 && importeTotal <= 0.009 && ['pendiente', 'vencida', 'parcial'].includes(c.estado)) ? 'pagada' : c.estado,
      fechaVencimiento: c.fecha_vencimiento,
      pagos: pagosValidos.map((p) => ({
        monto: Number(p.monto),
        fechaPago: p.fecha_pago,
        medioPago: p.medio_pago,
        nOperacion: p.n_operacion,
      })),
    };
  });

  const filtradas = propiedadId ? filas.filter((f) => f.propiedadId === propiedadId) : filas;
  return filtradas.filter((r) => !soloPendientes || r.saldo > 0.009);
}

// Estado de cuenta de UN inquilino: TODAS sus cuotas con deuda (o su
// historial completo si soloConDeuda=false), mezclando alquiler + servicios
// en una sola lista — a diferencia de los dos reportes de arriba, este no
// está acotado a un periodo porque es "todo lo que debe", no "lo de este
// mes". El origen de cada fila queda marcado para que la pantalla pueda
// filtrar a solo-renta / solo-servicios sin volver a pedir datos.
export async function listCuotasPorInquilino({ inquilinoId, soloConDeuda = true } = {}) {
  if (!inquilinoId) return [];

  const { data: contratos, error: eContratos } = await supabase
    .from('contratos_alquiler')
    .select(`
      id, inquilino:inquilino_id(nombre),
      seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial)),
      secciones_contrato:contratos_alquiler_secciones(seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial)))
    `)
    .eq('inquilino_id', inquilinoId);
  if (eContratos) throw eContratos;
  if (!contratos.length) return [];
  const mapContrato = new Map(contratos.map((c) => [c.id, c]));
  const idsContrato = contratos.map((c) => c.id);
  const inquilinoNombre = contratos[0]?.inquilino?.nombre ?? '—';

  const seccionesDe = (ct) => (ct?.secciones_contrato?.length
    ? ct.secciones_contrato.map((sc) => sc.seccion).filter(Boolean)
    : (ct?.seccion ? [ct.seccion] : []));

  const [{ data: cuotasAlquiler, error: e1 }, { data: detalles, error: e2 }] = await Promise.all([
    supabase
      .from('cuotas')
      .select('id, contrato_id, concepto, monto, mora_aplicada, fecha_vencimiento, estado, pagos(id, monto, fecha_pago, medio_pago, n_operacion, estado)')
      .eq('origen', 'alquiler')
      .in('contrato_id', idsContrato)
      .neq('estado', 'anulada')
      .order('fecha_vencimiento', { ascending: true }),
    supabase
      .from('calculo_servicios_detalle')
      .select('id, seccion:seccion_id(nombre, propiedad_id, propiedades(nombre_referencial)), calculo_periodo:calculo_periodo_id(periodo, tipo_servicio:tipo_servicio_id(nombre))')
      .in('contrato_alquiler_id', idsContrato),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;

  const idsDetalle = (detalles ?? []).map((d) => d.id);
  const mapDetalle = new Map((detalles ?? []).map((d) => [d.id, d]));
  const { data: cuotasServicio, error: e3 } = idsDetalle.length
    ? await supabase
        .from('cuotas')
        .select('id, calculo_servicio_detalle_id, concepto, monto, mora_aplicada, fecha_vencimiento, estado, pagos(id, monto, fecha_pago, medio_pago, n_operacion, estado)')
        .eq('origen', 'servicio')
        .in('calculo_servicio_detalle_id', idsDetalle)
        .neq('estado', 'anulada')
        .order('fecha_vencimiento', { ascending: true })
    : { data: [], error: null };
  if (e3) throw e3;

  const armarFila = (c, { origen, propiedadNombre, seccionNombre, tipoServicioNombre }) => {
    const pagosValidos = (c.pagos ?? [])
      .filter((p) => p.estado !== 'anulado')
      .sort((a, b) => (a.fecha_pago ?? '').localeCompare(b.fecha_pago ?? ''));
    const totalPagado = pagosValidos.reduce((s, p) => s + Number(p.monto), 0);
    const importeTotal = Number(c.monto) + Number(c.mora_aplicada);
    const saldo = importeTotal - totalPagado;
    return {
      id: c.id,
      origen,
      propiedadNombre,
      seccionNombre,
      inquilinoNombre,
      tipoServicioNombre,
      concepto: c.concepto,
      monto: Number(c.monto),
      moraAplicada: Number(c.mora_aplicada),
      importeTotal,
      totalPagado,
      saldo,
      estado: c.estado,
      fechaVencimiento: c.fecha_vencimiento,
      pagos: pagosValidos.map((p) => ({ monto: Number(p.monto), fechaPago: p.fecha_pago, medioPago: p.medio_pago, nOperacion: p.n_operacion })),
    };
  };

  const filasAlquiler = (cuotasAlquiler ?? []).map((c) => {
    const ct = mapContrato.get(c.contrato_id);
    const secciones = seccionesDe(ct);
    return armarFila(c, {
      origen: 'alquiler',
      propiedadNombre: secciones[0]?.propiedades?.nombre_referencial ?? '—',
      seccionNombre: secciones.length ? secciones.map((s) => s.nombre).join(' + ') : '—',
      tipoServicioNombre: 'Alquiler',
    });
  });

  const filasServicio = (cuotasServicio ?? []).map((c) => {
    const d = mapDetalle.get(c.calculo_servicio_detalle_id);
    return armarFila(c, {
      origen: 'servicio',
      propiedadNombre: d?.seccion?.propiedades?.nombre_referencial ?? '—',
      seccionNombre: d?.seccion?.nombre ?? '—',
      tipoServicioNombre: d?.calculo_periodo?.tipo_servicio?.nombre ?? '—',
    });
  });

  const todas = [...filasAlquiler, ...filasServicio].sort((a, b) => (a.fechaVencimiento ?? '').localeCompare(b.fechaVencimiento ?? ''));
  return todas.filter((r) => !soloConDeuda || r.saldo > 0.009);
}

export async function getCuota(id) {
  const { data, error } = await supabase
    .from('cuotas')
    .select('*, pagos(id, monto, fecha_pago, medio_pago, n_recibo, n_operacion, estado, comprobante_url, foto_cobranza_url, notas, created_at)')
    .eq('id', id).single();
  if (error) throw error;
  return data;
}

export async function aplicarMoraVencidas() {
  const { data, error } = await supabase.rpc('aplicar_mora_cuotas_vencidas');
  if (error) throw error;
  return data;
}

export async function anularCuota(id) {
  const { data, error } = await supabase.from('cuotas').update({ estado: 'anulada' }).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

/* =================================== PAGOS ==================================== */
export async function registrarPago(payload) {
  const { data, error } = await supabase.from('pagos').insert(payload).select().single();
  if (error) throw error;
  return data;
}

// Todos los pagos (abonos) con los datos de su cuota/deudor, para la pestaña
// "Abonos" de Cobranzas. Reutiliza listCuotas para resolver deudor/referencia.
export async function listPagos() {
  const [{ data, error }, cuotas] = await Promise.all([
    supabase.from('pagos').select('*').order('fecha_pago', { ascending: false }).order('created_at', { ascending: false }),
    listCuotas({}),
  ]);
  if (error) throw error;
  const mapCuota = new Map(cuotas.map((c) => [c.id, c]));
  return data.map((p) => {
    const c = mapCuota.get(p.cuota_id);
    return { ...p, cuota: c ?? null, deudor: c?.deudor ?? '—', referencia: c?.referencia ?? '—', origen: c?.origen ?? '', concepto: c?.concepto ?? '', saldoCuota: c?.saldo ?? 0, estadoCuota: c?.estado ?? '' };
  });
}

// Inserta varios pagos en una sola operación (cobro masivo).
export async function registrarPagosMasivo(pagos) {
  const { data, error } = await supabase.from('pagos').insert(pagos).select();
  if (error) throw error;
  return data;
}

export async function actualizarPago(id, patch) {
  const { data, error } = await supabase.from('pagos').update(patch).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function verificarPago(id) {
  const { data, error } = await supabase
    .from('pagos')
    .update({ estado: 'verificado', fecha_verificacion: new Date().toISOString() })
    .eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function anularPago(id) {
  const { data, error } = await supabase.from('pagos').update({ estado: 'anulado' }).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

/* ===================== MODULO CALCULO DE SERVICIOS ============================ */
export async function listTiposServicio() {
  const { data, error } = await supabase.from('tipos_servicio').select('*').eq('activo', true).order('orden');
  if (error) throw error;
  return data;
}

export async function listMedidores({ propiedadId = '', soloActivos = false } = {}) {
  let query = supabase
    .from('medidores')
    .select('*, propiedad:propiedad_id(nombre_referencial), seccion:seccion_id(nombre), tipo_servicio:tipo_servicio_id(nombre, unidad_medida), cuenta_servicio:cuenta_servicio_id(id, codigo, nombre), medidores_reparto(id, seccion_id, porcentaje, seccion:seccion_id(nombre))')
    .order('created_at', { ascending: false });
  if (propiedadId) query = query.eq('propiedad_id', propiedadId);
  if (soloActivos) query = query.neq('activo', false);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/* ------------------------------ Reparto de medidores compartidos ---------------
 * Un medidor "compartido" (es_compartido = true) no tiene seccion_id propia;
 * en cambio, su consumo se reparte por porcentaje entre varias secciones
 * (ej. un baño común entre 2 locales). guardarRepartoMedidor reemplaza el
 * reparto completo de un medidor de una sola vez (borra y vuelve a insertar).
 * ------------------------------------------------------------------------- */
export async function guardarRepartoMedidor(medidorId, repartos) {
  const { error: delError } = await supabase.from('medidores_reparto').delete().eq('medidor_id', medidorId);
  if (delError) throw delError;
  if (!repartos.length) return [];
  const rows = repartos.map((r) => ({ medidor_id: medidorId, seccion_id: r.seccion_id, porcentaje: r.porcentaje }));
  const { data, error } = await supabase.from('medidores_reparto').insert(rows).select();
  if (error) throw error;
  return data;
}

/* ------------------------------ Cuentas de servicio ---------------------------
 * Representa una cuenta municipal independiente (ej. "Lt14") cuando una
 * propiedad tiene varias cuentas del mismo servicio (agua/luz), cada una
 * alimentando un subconjunto de medidores. Opcional: si una propiedad solo
 * tiene una cuenta por servicio, no hace falta crear ninguna aquí.
 * ------------------------------------------------------------------------- */
export async function listCuentasServicio({ propiedadId = '', tipoServicioId = '' } = {}) {
  let query = supabase
    .from('cuentas_servicio')
    .select('*, propiedad:propiedad_id(nombre_referencial), tipo_servicio:tipo_servicio_id(nombre)')
    .order('codigo', { ascending: true });
  if (propiedadId) query = query.eq('propiedad_id', propiedadId);
  if (tipoServicioId) query = query.eq('tipo_servicio_id', tipoServicioId);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function createCuentaServicio(payload) {
  const { data, error } = await supabase.from('cuentas_servicio').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function updateCuentaServicio(id, payload) {
  const { data, error } = await supabase.from('cuentas_servicio').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function deleteCuentaServicio(id) {
  const { error } = await supabase.from('cuentas_servicio').delete().eq('id', id);
  if (error) throw error;
}

export async function createMedidor(payload) {
  const { data, error } = await supabase.from('medidores').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function updateMedidor(id, payload) {
  const { data, error } = await supabase.from('medidores').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function deleteMedidor(id) {
  const { error } = await supabase.from('medidores').delete().eq('id', id);
  if (error) throw error;
}

export async function listLecturas({ medidorId = '', periodo = '', propiedadId = '', tipoServicioId = '' } = {}) {
  // !inner en el embed de medidor es necesario para que el filtro por
  // propiedad_id / tipo_servicio_id se aplique también a las filas de nivel
  // superior (lecturas), no solo al objeto anidado — si no, el filtro no
  // tiene ningún efecto.
  const embedMedidor = (propiedadId || tipoServicioId) ? 'medidor:medidor_id!inner' : 'medidor:medidor_id';
  let query = supabase
    .from('lecturas_medidores')
    .select(`*, ${embedMedidor}(propiedad_id, seccion_id, tipo_servicio_id, codigo_medidor, es_general, es_compartido, propiedad:propiedad_id(nombre_referencial), seccion:seccion_id(nombre), tipo_servicio:tipo_servicio_id(nombre, unidad_medida), medidores_reparto(seccion_id))`)
    .order('fecha_lectura', { ascending: false });
  if (medidorId) query = query.eq('medidor_id', medidorId);
  if (periodo) query = query.eq('periodo', periodo);
  if (propiedadId) query = query.eq('medidor.propiedad_id', propiedadId);
  if (tipoServicioId) query = query.eq('medidor.tipo_servicio_id', tipoServicioId);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

// Trae la lectura ANTERIOR más reciente ANTES de `antesDeFecha` (formato
// 'YYYY-MM-DD'), encadenando por FECHA real de lectura y no por el mes
// calendario — importante cuando se registran lecturas fuera de orden (ej.
// primero agosto y luego, para completar el historial, julio): la "lectura
// anterior" de julio debe ser la de junio, no la de agosto que ya se cargó
// después. Devuelve también su fecha, para poder autocompletar tanto la
// fecha como el valor de "lectura anterior" del formulario.
export async function getUltimaLectura(medidorId, antesDeFecha = '') {
  let query = supabase
    .from('lecturas_medidores')
    .select('fecha_lectura, lectura_actual')
    .eq('medidor_id', medidorId)
    .order('fecha_lectura', { ascending: false })
    .limit(1);
  if (antesDeFecha) query = query.lt('fecha_lectura', antesDeFecha);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

export async function createLectura(payload) {
  const { data, error } = await supabase.from('lecturas_medidores').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function updateLectura(id, payload) {
  const { data, error } = await supabase.from('lecturas_medidores').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function deleteLectura(id) {
  const { error } = await supabase.from('lecturas_medidores').delete().eq('id', id);
  if (error) throw error;
}

export async function listRecibosGenerales({ propiedadId = '', tipoServicioId = '' } = {}) {
  let query = supabase
    .from('recibos_generales_servicio')
    .select('*, propiedad:propiedad_id(nombre_referencial), tipo_servicio:tipo_servicio_id(nombre), cuenta_servicio:cuenta_servicio_id(id, codigo, nombre)')
    .order('periodo', { ascending: false });
  if (propiedadId) query = query.eq('propiedad_id', propiedadId);
  if (tipoServicioId) query = query.eq('tipo_servicio_id', tipoServicioId);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function createReciboGeneral(payload) {
  const { data, error } = await supabase.from('recibos_generales_servicio').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function updateReciboGeneral(id, payload) {
  const { data, error } = await supabase.from('recibos_generales_servicio').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function deleteReciboGeneral(id) {
  const { error } = await supabase.from('recibos_generales_servicio').delete().eq('id', id);
  if (error) throw error;
}

export async function listCalculosPeriodo({ propiedadId = '' } = {}) {
  let query = supabase
    .from('calculo_servicios_periodo')
    .select('*, propiedad:propiedad_id(nombre_referencial), tipo_servicio:tipo_servicio_id(nombre)')
    .order('periodo', { ascending: false });
  if (propiedadId) query = query.eq('propiedad_id', propiedadId);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function getDetalleCalculo(calculoPeriodoId) {
  const { data, error } = await supabase
    .from('calculo_servicios_detalle')
    .select('*, seccion:seccion_id(nombre)')
    .eq('calculo_periodo_id', calculoPeriodoId);
  if (error) throw error;
  return data;
}

export async function calcularPeriodoServicio({ propiedadId, tipoServicioId, periodo, reciboGeneralId, detalles, precioUnitario = null }) {
  const { data, error } = await supabase.rpc('calcular_periodo_servicio', {
    p_propiedad_id: propiedadId,
    p_tipo_servicio_id: tipoServicioId,
    p_periodo: periodo,
    p_recibo_general_id: reciboGeneralId,
    p_detalles: detalles,
    p_precio_unitario_override: precioUnitario,
  });
  if (error) throw error;
  return data;
}

// Junta el detalle de TODAS las cuentas ya calculadas de una propiedad +
// servicio + periodo (agrupado por sección) y genera UNA cuota de cobranza
// combinada por sección — exige que todas las cuentas de ese periodo ya
// estén calculadas (si no, el RPC lanza error y se muestra como toast).
export async function generarCobranzasServicio({ propiedadId, tipoServicioId, periodo }) {
  const { data, error } = await supabase.rpc('generar_cobranzas_servicio', {
    p_propiedad_id: propiedadId,
    p_tipo_servicio_id: tipoServicioId,
    p_periodo: periodo,
  });
  if (error) throw error;
  return data;
}

// Detalle de cálculo (por sección) de TODAS las cuentas ya calculadas para
// una propiedad + servicio + periodo — usado para saber si ya se generaron
// las cobranzas (cuota_id no nulo) antes de habilitar el botón.
export async function listDetalleCalculoPorPeriodo({ propiedadId, tipoServicioId, periodo }) {
  const { data, error } = await supabase
    .from('calculo_servicios_detalle')
    .select('id, seccion_id, monto_calculado, cuota_id, calculo_periodo:calculo_periodo_id!inner(propiedad_id, tipo_servicio_id, periodo)')
    .eq('calculo_periodo.propiedad_id', propiedadId)
    .eq('calculo_periodo.tipo_servicio_id', tipoServicioId)
    .eq('calculo_periodo.periodo', periodo);
  if (error) throw error;
  return data;
}

// Detalle "rico" (con lecturas, sección, cuenta e inquilino) de todas las
// cuentas ya calculadas de una propiedad+servicio+periodo — usado para
// armar el "cuadro de consumo" que se le presenta al inquilino (vista
// previa en el tab Cálculo, antes de generar la cobranza combinada).
const SELECT_DETALLE_CUADRO = `
  id, seccion_id, metodo, consumo, precio_unitario_aplicado, n_personas, tarifa_por_persona, monto_calculado, cuota_id,
  seccion:seccion_id(nombre, propiedades(nombre_referencial)),
  lectura:lectura_id(periodo, fecha_lectura, fecha_lectura_anterior, lectura_anterior, lectura_actual, medidor:medidor_id(codigo_medidor, es_compartido)),
  contrato_alquiler:contrato_alquiler_id(inquilino:inquilino_id(nombre)),
  calculo_periodo:calculo_periodo_id!inner(
    propiedad_id, tipo_servicio_id, periodo,
    propiedad:propiedad_id(nombre_referencial),
    tipo_servicio:tipo_servicio_id(nombre, unidad_medida),
    recibo_general:recibo_general_id(cuenta_servicio:cuenta_servicio_id(codigo, nombre))
  )
`;

export async function listDetalleCalculoConLecturas({ propiedadId, tipoServicioId, periodo }) {
  const { data, error } = await supabase
    .from('calculo_servicios_detalle')
    .select(SELECT_DETALLE_CUADRO)
    .eq('calculo_periodo.propiedad_id', propiedadId)
    .eq('calculo_periodo.tipo_servicio_id', tipoServicioId)
    .eq('calculo_periodo.periodo', periodo);
  if (error) throw error;
  return data;
}

// Mismo detalle "rico" pero filtrado por una cuota ya generada — usado
// desde Cobranzas y Pagos para descargar el cuadro de una cuota puntual.
export async function listDetalleCalculoPorCuota(cuotaId) {
  const { data, error } = await supabase
    .from('calculo_servicios_detalle')
    .select(SELECT_DETALLE_CUADRO)
    .eq('cuota_id', cuotaId);
  if (error) throw error;
  return data;
}

// Deshace el cálculo confirmado de UNA cuenta (borra calculo_servicios_periodo
// + su detalle) para poder corregir una lectura y recalcular. El servidor
// bloquea esto si ese detalle ya quedó ligado a una cuota generada.
export async function deshacerCalculoServicio(reciboGeneralId) {
  const { error } = await supabase.rpc('deshacer_calculo_servicio', { p_recibo_general_id: reciboGeneralId });
  if (error) throw error;
}

// Elimina una cuota de servicio ya generada y libera su detalle de cálculo
// (vuelve a quedar "pendiente de facturar"). El servidor bloquea esto si la
// cuota ya tiene pagos registrados.
export async function eliminarCuotaServicio(cuotaId) {
  const { error } = await supabase.rpc('eliminar_cuota_servicio', { p_cuota_id: cuotaId });
  if (error) throw error;
}

/* ============================ CONFIGURACIÓN DEL SISTEMA ======================= */
// Tabla singleton (siempre 1 fila, id fijo) con variables globales editables
// desde la pantalla de Configuración: precio por defecto de agua/luz,
// moneda, mora, etc.
export async function getConfiguracionSistema() {
  const { data, error } = await supabase.from('configuracion_sistema').select('*').eq('id', true).maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateConfiguracionSistema(payload) {
  // upsert en vez de update plano: si por lo que sea la fila única (id=true)
  // no existe todavía, la crea en vez de fallar con "0 rows" (PGRST116).
  const { data, error } = await supabase.from('configuracion_sistema').upsert({ id: true, ...payload }).select().single();
  if (error) throw error;
  return data;
}

/* ================================ OPORTUNIDADES ================================ */
export async function listOportunidades({ tipoOperacion = '', etapa = '', search = '' } = {}) {
  let query = supabase
    .from('oportunidades')
    .select(`
      id, tipo_operacion, etapa, fuente, notas, motivo_perdida, fecha_creacion, updated_at, seccion_id, persona_id,
      contrato_venta_id, contrato_alquiler_id,
      seccion:seccion_id ( id, nombre, propiedad_id, propiedades(nombre_referencial, distrito) ),
      persona:persona_id ( id, nombre, telefono, email )
    `)
    .order('updated_at', { ascending: false });
  if (tipoOperacion) query = query.eq('tipo_operacion', tipoOperacion);
  if (etapa) query = query.eq('etapa', etapa);
  const { data, error } = await query;
  if (error) throw error;
  if (search) {
    const s = search.toLowerCase();
    return data.filter((o) =>
      o.persona?.nombre?.toLowerCase().includes(s) ||
      o.seccion?.nombre?.toLowerCase().includes(s) ||
      o.seccion?.propiedades?.nombre_referencial?.toLowerCase().includes(s));
  }
  return data;
}

export async function getOportunidad(id) {
  const { data, error } = await supabase
    .from('oportunidades')
    .select(`*, seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial, distrito)), persona:persona_id(id, nombre)`)
    .eq('id', id).single();
  if (error) throw error;
  return data;
}

export async function createOportunidad(payload) {
  const { data, error } = await supabase.from('oportunidades').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function updateOportunidad(id, payload) {
  const { data, error } = await supabase.from('oportunidades').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function deleteOportunidad(id) {
  const { error } = await supabase.from('oportunidades').delete().eq('id', id);
  if (error) throw error;
}

/* ================================ MANTENIMIENTOS ================================ */
export async function listMantenimientos({ propiedadId = '' } = {}) {
  let query = supabase
    .from('mantenimientos')
    .select('*, propiedad:propiedad_id(nombre_referencial), seccion:seccion_id(nombre), proveedor:proveedor_id(nombre)')
    .order('fecha', { ascending: false });
  if (propiedadId) query = query.eq('propiedad_id', propiedadId);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function getMantenimiento(id) {
  const { data, error } = await supabase
    .from('mantenimientos')
    .select('*, propiedad:propiedad_id(nombre_referencial), seccion:seccion_id(nombre), proveedor:proveedor_id(nombre), mantenimientos_comprobantes(id, tipo_comprobante, url_storage, descripcion, monto, created_at)')
    .eq('id', id).single();
  if (error) throw error;
  return data;
}

export async function createMantenimiento(payload) {
  const { data, error } = await supabase.from('mantenimientos').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function updateMantenimiento(id, payload) {
  const { data, error } = await supabase.from('mantenimientos').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function deleteMantenimiento(id) {
  const { error } = await supabase.from('mantenimientos').delete().eq('id', id);
  if (error) throw error;
}

export async function addMantenimientoComprobante(mantenimientoId, payload) {
  const { data, error } = await supabase
    .from('mantenimientos_comprobantes')
    .insert({ mantenimiento_id: mantenimientoId, ...payload })
    .select().single();
  if (error) throw error;
  return data;
}

export async function removeMantenimientoComprobante(id) {
  const { error } = await supabase.from('mantenimientos_comprobantes').delete().eq('id', id);
  if (error) throw error;
}

/* ============================== TRIBUTOS MUNICIPALES ============================= */
export async function listTributos({ propiedadId = '', estadoPago = '' } = {}) {
  let query = supabase
    .from('tributos_municipales')
    .select('*, propiedad:propiedad_id(nombre_referencial), seccion:seccion_id(nombre, partida_registral, codigo_pu_hr)')
    .order('fecha_vencimiento', { ascending: true });
  if (propiedadId) query = query.eq('propiedad_id', propiedadId);
  if (estadoPago) query = query.eq('estado_pago', estadoPago);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function getTributo(id) {
  const { data, error } = await supabase
    .from('tributos_municipales')
    .select('*, propiedad:propiedad_id(nombre_referencial), seccion:seccion_id(nombre, partida_registral, codigo_pu_hr)')
    .eq('id', id).single();
  if (error) throw error;
  return data;
}

export async function createTributo(payload) {
  const { data, error } = await supabase.from('tributos_municipales').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function updateTributo(id, payload) {
  const { data, error } = await supabase.from('tributos_municipales').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

/* ================================== DOCUMENTOS ================================== */
/**
 * Recorre el bucket completo (2 niveles: carpeta/entidad/archivo, que es la
 * convención usada por uploadArchivo en todo el sistema) y devuelve una
 * lista plana de archivos con su categoría, para el explorador de
 * Documentos. No usa ninguna tabla — lee directo del Storage.
 */
export async function listAllArchivos() {
  const { data: topLevel, error: topError } = await supabase.storage.from(STORAGE_BUCKET).list('', { limit: 200 });
  if (topError) throw topError;
  const carpetas = (topLevel ?? []).filter((item) => item.id === null);

  const archivos = [];
  for (const carpeta of carpetas) {
    const { data: subLevel, error: subError } = await supabase.storage.from(STORAGE_BUCKET).list(carpeta.name, { limit: 500 });
    if (subError) { console.error(subError); continue; }
    const subcarpetas = (subLevel ?? []).filter((item) => item.id === null);
    for (const sub of subcarpetas) {
      const path = `${carpeta.name}/${sub.name}`;
      const { data: files, error: filesError } = await supabase.storage.from(STORAGE_BUCKET).list(path, { limit: 500 });
      if (filesError) { console.error(filesError); continue; }
      (files ?? []).filter((f) => f.id !== null).forEach((f) => {
        archivos.push({
          categoria: carpeta.name,
          entidadId: sub.name,
          nombre: f.name,
          path: `${path}/${f.name}`,
          tamano: f.metadata?.size ?? null,
          actualizado: f.updated_at ?? f.created_at ?? null,
        });
      });
    }
  }
  return archivos;
}

/* ============================ DASHBOARD / KPIs ============================== */
export async function getDashboardKpis() {
  const [propiedades, secciones, personas, contratos, cuotasPendientes] = await Promise.all([
    supabase.from('propiedades').select('id', { count: 'exact', head: true }),
    supabase.from('secciones').select('id, estado'),
    supabase.from('personas').select('id', { count: 'exact', head: true }),
    supabase.from('contratos_alquiler').select('id, estado'),
    supabase.from('cuotas').select('id, monto, mora_aplicada, estado, fecha_vencimiento').in('estado', ['pendiente', 'parcial', 'vencida']),
  ]);
  if (propiedades.error) throw propiedades.error;
  if (secciones.error) throw secciones.error;
  if (personas.error) throw personas.error;
  if (contratos.error) throw contratos.error;
  if (cuotasPendientes.error) throw cuotasPendientes.error;

  const montoPendiente = (cuotasPendientes.data ?? []).reduce((s, c) => s + Number(c.monto) + Number(c.mora_aplicada), 0);
  const cuotasVencidas = (cuotasPendientes.data ?? []).filter((c) => c.estado === 'vencida').length;

  const seccionesPorEstado = (secciones.data ?? []).reduce((acc, s) => {
    acc[s.estado] = (acc[s.estado] ?? 0) + 1;
    return acc;
  }, {});
  const contratosVigentes = (contratos.data ?? []).filter((c) => c.estado === 'vigente').length;
  const contratosPorVencer = (contratos.data ?? []).filter((c) => c.estado === 'por_vencer').length;

  return {
    // Las cuotas pendientes van crudas para que el dashboard pueda filtrarlas
    // por mes sin volver a consultar.
    cuotasPendientes: cuotasPendientes.data ?? [],
    totalPropiedades: propiedades.count ?? 0,
    totalSecciones: (secciones.data ?? []).length,
    seccionesPorEstado,
    totalPersonas: personas.count ?? 0,
    contratosVigentes,
    contratosPorVencer,
    montoPendiente,
    cuotasVencidas,
  };
}


/* ===================== CORRELATIVO DE CUOTAS (SQL 29) ======================== */
export async function previsualizarNroCobro(cuotaId) {
  const { data, error } = await supabase.rpc('previsualizar_nro_cobro', { p_cuota_id: cuotaId });
  if (error) throw error;
  return data;
}
export async function asignarNroCobro(cuotaId) {
  const { data, error } = await supabase.rpc('asignar_nro_cobro', { p_cuota_id: cuotaId });
  if (error) throw error;
  return data;
}
export async function registrarImpresionCuota(cuotaId) {
  const { data, error } = await supabase.rpc('registrar_impresion_cuota', { p_cuota_id: cuotaId });
  if (error) throw error;
  return data;
}
// Marca/desmarca el papel físico: campo = 'archivada_at' (guardado en cancelados) o 'papel_retirado_at' (anulada, ya sacado).
export async function marcarPapelCuota(cuotaId, campo, marcado = true) {
  if (!['archivada_at', 'papel_retirado_at'].includes(campo)) throw new Error('Campo no válido.');
  const { error } = await supabase.from('cuotas').update({ [campo]: marcado ? new Date().toISOString() : null }).eq('id', cuotaId);
  if (error) throw error;
}

// Todos los datos que necesita el PDF de una cuota (alquiler o servicio).
export async function getDatosCuotaDocumento(cuotaId) {
  const { data: cuota, error } = await supabase.from('cuotas').select('*, pagos(*)').eq('id', cuotaId).single();
  if (error) throw error;
  const selContrato = `id, monto_renta, moneda, dia_vencimiento, fecha_inicio, fecha_fin,
    inquilino:inquilino_id(nombre, tipo_documento, dni_ruc, telefono),
    seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial, direccion, distrito, propietario:propietario_id(nombre, tipo_documento, dni_ruc))),
    secciones_contrato:contratos_alquiler_secciones(seccion:seccion_id(nombre))`;
  let contrato = null, detalle = null;
  if (cuota.origen === 'prestamo') {
    // Se adapta al formato que espera el PDF de cuotas (inquilino = prestatario, propietario = prestamista).
    const { data: p } = await supabase.from('contratos_prestamo')
      .select('id, moneda, monto, n_cuotas, fecha_desembolso, prestatario:prestatario_id(nombre, tipo_documento, dni_ruc, telefono), prestamista:prestamista_id(nombre, tipo_documento, dni_ruc)')
      .eq('id', cuota.contrato_id).single();
    const { data: cron } = await supabase.from('prestamo_cronograma').select('nro, capital, interes, saldo_capital').eq('cuota_id', cuotaId).maybeSingle();
    const { data: ult } = await supabase.from('prestamo_cronograma').select('fecha_pago').eq('prestamo_id', cuota.contrato_id).order('nro', { ascending: false }).limit(1);
    contrato = { moneda: p?.moneda ?? 'PEN', inquilino: p?.prestatario ?? {}, fecha_inicio: p?.fecha_desembolso, fecha_fin: ult?.[0]?.fecha_pago ?? null };
    return {
      cuota, contrato, detalle: null, detalleRows: [], secciones: '', propiedad: null, propietario: p?.prestamista ?? null,
      prestamo: { ...p, ...(cron ?? {}) },
    };
  }
  if (cuota.origen === 'alquiler' || cuota.origen === 'mantenimiento' || cuota.origen === 'garantia') {
    ({ data: contrato } = await supabase.from('contratos_alquiler').select(selContrato).eq('id', cuota.contrato_id).single());
  } else if (cuota.origen === 'servicio') {
    ({ data: detalle } = await supabase.from('calculo_servicios_detalle')
      .select(`id, metodo, consumo, precio_unitario_aplicado, monto_calculado, n_personas, tarifa_por_persona, contrato_alquiler_id,
        seccion:seccion_id(nombre, propiedad_id, propiedades(nombre_referencial, direccion, distrito, propietario:propietario_id(nombre, tipo_documento, dni_ruc))),
        calculo_periodo:calculo_periodo_id(periodo, tipo_servicio:tipo_servicio_id(nombre, unidad_medida))`)
      .eq('id', cuota.calculo_servicio_detalle_id).single());
    if (detalle?.contrato_alquiler_id) {
      ({ data: contrato } = await supabase.from('contratos_alquiler').select(selContrato).eq('id', detalle.contrato_alquiler_id).single());
    }
  }
  const seccionBase = detalle?.seccion ?? contrato?.seccion ?? null;
  const nombres = [];
  const add = (n) => { if (n && !nombres.includes(n)) nombres.push(n); };
  add(seccionBase?.nombre);
  if (cuota.origen === 'alquiler') (contrato?.secciones_contrato ?? []).forEach((sc) => add(sc.seccion?.nombre));
  const prop = seccionBase?.propiedades ?? contrato?.seccion?.propiedades ?? null;
  // Servicio: todas las filas de cálculo (cuentas/medidores) que componen esta cuota.
  let detalleRows = [];
  if (cuota.origen === 'servicio') {
    try { detalleRows = await listDetalleCalculoPorCuota(cuotaId); } catch (e) { console.error(e); }
  }
  return { cuota, contrato, detalle, detalleRows, secciones: nombres.join(' + '), propiedad: prop, propietario: prop?.propietario ?? null };
}


/* ===== Series y colores por tipo de cuota (SQL 30, pantalla Configuración) ===== */
export async function listCobroTipos() {
  const { data, error } = await supabase.from('cobro_tipos').select('*');
  if (error) throw error;
  return data ?? [];
}
export async function saveCobroTipos(filas) {
  const { error } = await supabase.from('cobro_tipos').upsert(filas, { onConflict: 'tipo_clave' });
  if (error) throw error;
}


/* ============== MANTENIMIENTO COMO CARPETA (SQL 31) ============== */
export async function getCarpetaMantenimiento(id) {
  const [m, gastos, eventos, reparto] = await Promise.all([
    (async () => {
      const base = '*, propiedad:propiedad_id(id, nombre_referencial, direccion, distrito, propietario:propietario_id(id, nombre)), seccion:seccion_id(nombre), proveedor:proveedor_id(nombre)';
      const r = await supabase.from('mantenimientos').select(`${base}, equipo_ref:equipo_id(id, nombre, marca, modelo, nro_serie)`).eq('id', id).single();
      if (!r.error) return r;
      return supabase.from('mantenimientos').select(base).eq('id', id).single(); // SQL 32 pendiente
    })(),
    supabase.from('mantenimiento_gastos').select('*').eq('mantenimiento_id', id).order('fecha').order('created_at'),
    supabase.from('mantenimiento_eventos').select('*').eq('mantenimiento_id', id).order('fecha_hora'),
    supabase.from('mantenimiento_reparto').select('*, cuota:cuota_id(id, estado, monto, nro_cobro, fecha_vencimiento, pagos(monto, estado))').eq('mantenimiento_id', id).order('orden'),
  ]);
  if (m.error) throw m.error;
  if (gastos.error) throw gastos.error;
  if (eventos.error) throw eventos.error;
  const repartoData = reparto.error ? [] : (reparto.data ?? []); // cuota.nro_cobro requiere SQL 29
  return { ...m.data, gastos: gastos.data ?? [], eventos: eventos.data ?? [], reparto: repartoData };
}

export async function saveGastoMantenimiento(mantenimientoId, payload, id = '') {
  const q = id
    ? supabase.from('mantenimiento_gastos').update(payload).eq('id', id)
    : supabase.from('mantenimiento_gastos').insert({ mantenimiento_id: mantenimientoId, ...payload });
  const { error } = await q;
  if (error) throw error;
}
export async function deleteGastoMantenimiento(id) {
  const { error } = await supabase.from('mantenimiento_gastos').delete().eq('id', id);
  if (error) throw error;
}
export async function saveEventoMantenimiento(mantenimientoId, payload, id = '') {
  const q = id
    ? supabase.from('mantenimiento_eventos').update(payload).eq('id', id)
    : supabase.from('mantenimiento_eventos').insert({ mantenimiento_id: mantenimientoId, ...payload });
  const { error } = await q;
  if (error) throw error;
}
export async function deleteEventoMantenimiento(id) {
  const { error } = await supabase.from('mantenimiento_eventos').delete().eq('id', id);
  if (error) throw error;
}

// Participantes sugeridos para el reparto por m²: cada inquilino vigente de la
// propiedad (suma de las secciones de su contrato) + el propietario por las
// secciones sin contrato vigente (puedes ajustar el m² a mano).
export async function sugerirRepartoMantenimiento(propiedadId) {
  const [{ data: secciones, error: e1 }, { data: contratos, error: e2 }, { data: prop, error: e3 }] = await Promise.all([
    supabase.from('secciones').select('id, nombre, area_m2').eq('propiedad_id', propiedadId),
    supabase.from('contratos_alquiler')
      .select(`id, estado, inquilino:inquilino_id(id, nombre),
        seccion:seccion_id(id, nombre, area_m2, propiedad_id),
        secciones_contrato:contratos_alquiler_secciones(seccion:seccion_id(id, nombre, area_m2))`)
      .in('estado', ['vigente', 'por_vencer']),
    supabase.from('propiedades').select('propietario:propietario_id(id, nombre)').eq('id', propiedadId).single(),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  if (e3) throw e3;
  const ocupadas = new Set();
  const filas = [];
  const idsProp = new Set((secciones ?? []).map((x) => x.id));
  (contratos ?? []).forEach((c) => {
    const lista = [];
    const add = (sx) => { if (sx && idsProp.has(sx.id) && !lista.find((x) => x.id === sx.id)) lista.push(sx); };
    add(c.seccion);
    (c.secciones_contrato ?? []).forEach((sc) => add(sc.seccion));
    if (!lista.length) return;
    lista.forEach((x) => ocupadas.add(x.id));
    filas.push({
      tipo: 'inquilino', contrato_alquiler_id: c.id, persona_id: c.inquilino?.id ?? null, nombre: c.inquilino?.nombre ?? '—',
      detalle: lista.map((x) => x.nombre).join(' + '), base_m2: lista.reduce((t, x) => t + Number(x.area_m2 ?? 0), 0),
    });
  });
  const libres = (secciones ?? []).filter((x) => !ocupadas.has(x.id));
  filas.push({
    tipo: 'propietario', contrato_alquiler_id: null, persona_id: prop?.propietario?.id ?? null, nombre: prop?.propietario?.nombre ?? 'Propietario',
    detalle: libres.length ? libres.map((x) => x.nombre).join(' + ') : 'Sin áreas libres (ajusta el m²)', base_m2: libres.reduce((t, x) => t + Number(x.area_m2 ?? 0), 0),
  });
  return filas;
}

export async function guardarRepartoMantenimiento(mantenimientoId, filas) {
  const { data: actuales, error } = await supabase.from('mantenimiento_reparto').select('id, cuota_id').eq('mantenimiento_id', mantenimientoId);
  if (error) throw error;
  const conservar = new Set(filas.filter((f) => f.id).map((f) => f.id));
  const borrar = (actuales ?? []).filter((a) => !conservar.has(a.id) && !a.cuota_id).map((a) => a.id);
  if (borrar.length) {
    const { error: e2 } = await supabase.from('mantenimiento_reparto').delete().in('id', borrar);
    if (e2) throw e2;
  }
  for (const [i, f] of filas.entries()) {
    const row = { tipo: f.tipo, contrato_alquiler_id: f.contrato_alquiler_id ?? null, persona_id: f.persona_id ?? null, nombre: f.nombre, detalle: f.detalle ?? null,
      base_m2: f.base_m2, porcentaje: f.porcentaje, monto: f.monto, orden: i };
    const q = f.id
      ? supabase.from('mantenimiento_reparto').update(row).eq('id', f.id)
      : supabase.from('mantenimiento_reparto').insert({ mantenimiento_id: mantenimientoId, ...row });
    const { error: e3 } = await q;
    if (e3) throw e3;
  }
}

// Crea una cuota (origen 'mantenimiento') por cada inquilino con monto > 0 que aún no la tenga.
export async function generarCuotasMantenimiento(mantenimientoId, { fechaVencimiento, concepto }) {
  const { data: filas, error } = await supabase.from('mantenimiento_reparto').select('*').eq('mantenimiento_id', mantenimientoId);
  if (error) throw error;
  const pendientes = (filas ?? []).filter((f) => f.tipo === 'inquilino' && Number(f.monto) > 0 && !f.cuota_id && f.contrato_alquiler_id);
  let creadas = 0;
  for (const f of pendientes) {
    const { data: cuota, error: e1 } = await supabase.from('cuotas').insert({
      origen: 'mantenimiento', contrato_id: f.contrato_alquiler_id, concepto, monto: f.monto, fecha_vencimiento: fechaVencimiento, estado: 'pendiente',
    }).select('id').single();
    if (e1) throw e1;
    const { error: e2 } = await supabase.from('mantenimiento_reparto').update({ cuota_id: cuota.id }).eq('id', f.id);
    if (e2) throw e2;
    creadas += 1;
  }
  return { creadas, omitidas: (filas ?? []).filter((f) => f.tipo === 'inquilino' && f.cuota_id).length };
}


/* ===================== EQUIPOS POR EDIFICIO (SQL 32) ===================== */
export async function listEquipos({ propiedadId = '' } = {}) {
  let q = supabase.from('equipos_edificio').select('*, propiedad:propiedad_id(nombre_referencial), seccion:seccion_id(nombre)').order('nombre');
  if (propiedadId) q = q.eq('propiedad_id', propiedadId);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}
export async function saveEquipo(payload, id = '') {
  const q = id ? supabase.from('equipos_edificio').update(payload).eq('id', id) : supabase.from('equipos_edificio').insert(payload);
  const { data, error } = await q.select().single();
  if (error) throw error;
  return data;
}
export async function deleteEquipo(id) {
  const { error } = await supabase.from('equipos_edificio').delete().eq('id', id);
  if (error) throw error;
}


/* ===================== CONTRATOS DE PRÉSTAMO (SQL 33) ===================== */
const PRESTAMO_SEL = `id, prestamista_id, prestatario_id, aval_id, moneda, monto, n_cuotas, tasa_valor, tasa_tipo, tasa_mensual,
  fecha_desembolso, fecha_primera_cuota, dia_vencimiento, garantia, estado, notas, datos_contrato, created_at,
  prestamista:prestamista_id(id, nombre, tipo_documento, dni_ruc, telefono, email, direccion),
  prestatario:prestatario_id(id, nombre, tipo_documento, dni_ruc, telefono, email, direccion),
  aval:aval_id(id, nombre, tipo_documento, dni_ruc, telefono, direccion),
  cronograma:prestamo_cronograma(id, nro, fecha_pago, cuota, capital, interes, saldo_capital, cuota_id, cuota_ref:cuota_id(id, estado, monto, nro_cobro, pagos(monto, estado)))`;

function ordenarCronograma(p) {
  if (p?.cronograma) p.cronograma.sort((a, b) => a.nro - b.nro);
  return p;
}

export async function listPrestamos({ search = '' } = {}) {
  const { data, error } = await supabase.from('contratos_prestamo').select(PRESTAMO_SEL).order('fecha_desembolso', { ascending: false });
  if (error) throw error;
  let rows = (data ?? []).map(ordenarCronograma);
  if (search) {
    const s = search.toLowerCase();
    rows = rows.filter((p) => p.prestatario?.nombre?.toLowerCase().includes(s) || p.prestamista?.nombre?.toLowerCase().includes(s));
  }
  return rows;
}

export async function getPrestamo(id) {
  const { data, error } = await supabase.from('contratos_prestamo').select(PRESTAMO_SEL).eq('id', id).single();
  if (error) throw error;
  return ordenarCronograma(data);
}

// ¿Alguna cuota del cronograma ya tiene pagos o salió de "pendiente"? → el cronograma queda bloqueado.
export function cronogramaBloqueado(prestamo) {
  return (prestamo?.cronograma ?? []).some((f) => {
    const c = f.cuota_ref;
    if (!c) return false;
    const pagado = (c.pagos ?? []).some((p) => p.estado !== 'anulado' && Number(p.monto) > 0);
    return pagado || ['pagada', 'parcial'].includes(c.estado);
  });
}

async function insertarCronogramaYCuotas(prestamoId, filas, nCuotas) {
  for (const f of filas) {
    const { data: cuota, error: e1 } = await supabase.from('cuotas').insert({
      origen: 'prestamo', contrato_id: prestamoId, numero_cuota: f.nro,
      concepto: `Cuota ${f.nro}/${nCuotas} de préstamo`, monto: f.cuota, fecha_vencimiento: f.fecha_pago, estado: 'pendiente',
    }).select('id').single();
    if (e1) throw e1;
    const { error: e2 } = await supabase.from('prestamo_cronograma').insert({
      prestamo_id: prestamoId, nro: f.nro, fecha_pago: f.fecha_pago, cuota: f.cuota, capital: f.capital,
      interes: f.interes, saldo_capital: f.saldo_capital, cuota_id: cuota.id,
    });
    if (e2) throw e2;
  }
}

/**
 * Crea o actualiza un préstamo. `filas` = cronograma calculado (solo se usa al crear
 * o si `reemplazarCronograma`). Las cuotas viejas NUNCA se borran: se anulan.
 */
export async function savePrestamo(payload, filas, { id = '', reemplazarCronograma = false } = {}) {
  let prestamo;
  if (id) {
    const { data, error } = await supabase.from('contratos_prestamo').update(payload).eq('id', id).select().single();
    if (error) throw error;
    prestamo = data;
    if (reemplazarCronograma) {
      const { data: viejas, error: e0 } = await supabase.from('prestamo_cronograma').select('id, cuota_id').eq('prestamo_id', id);
      if (e0) throw e0;
      const cuotaIds = (viejas ?? []).map((v) => v.cuota_id).filter(Boolean);
      if (cuotaIds.length) {
        const { error: e1 } = await supabase.from('cuotas').update({ estado: 'anulada' }).in('id', cuotaIds);
        if (e1) throw e1;
      }
      const { error: e2 } = await supabase.from('prestamo_cronograma').delete().eq('prestamo_id', id);
      if (e2) throw e2;
      await insertarCronogramaYCuotas(id, filas, payload.n_cuotas);
    }
  } else {
    const { data, error } = await supabase.from('contratos_prestamo').insert(payload).select().single();
    if (error) throw error;
    prestamo = data;
    await insertarCronogramaYCuotas(prestamo.id, filas, payload.n_cuotas);
  }
  return prestamo;
}

export async function updatePrestamoDatos(id, datos_contrato) {
  const { error } = await supabase.from('contratos_prestamo').update({ datos_contrato }).eq('id', id);
  if (error) throw error;
}


/* ============ DOCUMENTOS REALES + PUBLICACIONES (SQL 34) ============ */
export const CATEGORIAS_DOC_DEFAULT = [
  { clave: 'contrato', etiqueta: 'Contratos', icono: '📄' },
  { clave: 'dni_inquilino', etiqueta: 'DNI de inquilinos', icono: '🪪' },
  { clave: 'dni_propietario', etiqueta: 'DNI de propietarios', icono: '🪪' },
  { clave: 'partida_registral', etiqueta: 'Partidas registrales', icono: '📜' },
  { clave: 'hr_pu', etiqueta: 'HR / PU', icono: '🏛️' },
  { clave: 'recibo_servicio', etiqueta: 'Recibos de servicios', icono: '🧾' },
  { clave: 'comprobante_pago', etiqueta: 'Vouchers y comprobantes de pago', icono: '💳' },
  { clave: 'inventario_entrega', etiqueta: 'Inventario de entrega', icono: '📋' },
  { clave: 'foto_inmueble', etiqueta: 'Fotos de inmuebles', icono: '📷' },
  { clave: 'comprobante_mantenimiento', etiqueta: 'Comprobantes de mantenimiento', icono: '🛠️' },
  { clave: 'tributo', etiqueta: 'Tributos municipales', icono: '🏦' },
  { clave: 'lectura_medidor', etiqueta: 'Medidores y lecturas', icono: '⚡' },
  { clave: 'otro', etiqueta: 'Otros', icono: '📁' },
];

export async function listCategoriasDocumento() {
  try {
    const { data, error } = await supabase.from('catalogos').select('valor, orden, metadata').eq('tipo', 'categoria_documento').eq('activo', true).order('orden');
    if (error || !data?.length) return CATEGORIAS_DOC_DEFAULT;
    return data.map((c) => ({ clave: c.valor, etiqueta: c.metadata?.etiqueta ?? c.valor, icono: c.metadata?.icono ?? '📁' }));
  } catch { return CATEGORIAS_DOC_DEFAULT; }
}

// Contadores por categoría en UNA consulta ligera (+ 2 conteos de fotos): la pantalla de carpetas carga al instante.
export async function resumenDocumentos() {
  const conteo = {};
  const [docs, fp, fs] = await Promise.all([
    supabase.from('propiedades_documentos').select('categoria'),
    supabase.from('propiedades_fotos').select('id', { count: 'exact', head: true }),
    supabase.from('secciones_fotos').select('id', { count: 'exact', head: true }),
  ]);
  if (docs.error) throw docs.error;
  (docs.data ?? []).forEach((d) => { const k = d.categoria || 'otro'; conteo[k] = (conteo[k] ?? 0) + 1; });
  conteo.foto_inmueble = (conteo.foto_inmueble ?? 0) + (fp.count ?? 0) + (fs.count ?? 0);
  return conteo;
}

const DOC_SEL = `id, tipo, url_storage, descripcion, categoria, nombre_archivo, mime, tamano_bytes, created_at, entidad_ref,
  propiedad_id, seccion_id, oportunidad_id, persona_id,
  propiedad:propiedad_id(nombre_referencial), seccion:seccion_id(nombre, propiedades(nombre_referencial)), persona:persona_id(nombre)`;

export async function listDocumentos({ categoria = '', personaId = '', oportunidadId = '', seccionId = '', propiedadId = '', search = '', limit = 50, offset = 0 } = {}) {
  let q = supabase.from('propiedades_documentos').select(DOC_SEL, { count: 'exact' }).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  if (categoria) q = q.eq('categoria', categoria);
  if (personaId) q = q.eq('persona_id', personaId);
  if (oportunidadId) q = q.eq('oportunidad_id', oportunidadId);
  if (seccionId) q = q.eq('seccion_id', seccionId);
  if (propiedadId) q = q.eq('propiedad_id', propiedadId);
  if (search) q = q.ilike('nombre_archivo', `%${search}%`);
  const { data, error, count } = await q;
  if (error) throw error;
  return { rows: data ?? [], total: count ?? 0 };
}

// "Fotos de inmuebles" = fotos ya cargadas en Inmuebles (propiedades_fotos + secciones_fotos), solo lectura.
export async function listFotosInmuebles({ search = '', limit = 50, offset = 0 } = {}) {
  const [p, s] = await Promise.all([
    supabase.from('propiedades_fotos').select('id, url_storage, descripcion, created_at, propiedad:propiedad_id(nombre_referencial)').order('created_at', { ascending: false }),
    supabase.from('secciones_fotos').select('id, url_storage, descripcion, created_at, seccion:seccion_id(nombre, propiedades(nombre_referencial))').order('created_at', { ascending: false }),
  ]);
  if (p.error) throw p.error;
  if (s.error) throw s.error;
  let todas = [
    ...(p.data ?? []).map((f) => ({ id: `p-${f.id}`, foto: true, url_storage: f.url_storage, nombre_archivo: f.descripcion || f.url_storage.split('/').pop(), mime: 'image/jpeg', created_at: f.created_at, propiedad: f.propiedad, seccion: null, persona: null })),
    ...(s.data ?? []).map((f) => ({ id: `s-${f.id}`, foto: true, url_storage: f.url_storage, nombre_archivo: f.descripcion || f.url_storage.split('/').pop(), mime: 'image/jpeg', created_at: f.created_at, propiedad: f.seccion?.propiedades ?? null, seccion: f.seccion, persona: null })),
  ];
  if (search) { const t = search.toLowerCase(); todas = todas.filter((f) => f.nombre_archivo.toLowerCase().includes(t)); }
  todas.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  return { rows: todas.slice(offset, offset + limit), total: todas.length };
}

export async function saveDocumentoArchivo(file, { categoria, propiedad_id = null, seccion_id = null, oportunidad_id = null, persona_id = null, descripcion = null }) {
  const path = await uploadArchivo(file, `documentos/${categoria || 'otro'}`);
  const { data, error } = await supabase.from('propiedades_documentos').insert({
    tipo: categoria || 'otro', url_storage: path, categoria: categoria || 'otro', nombre_archivo: file.name,
    mime: file.type || null, tamano_bytes: file.size, propiedad_id, seccion_id, oportunidad_id, persona_id, descripcion,
  }).select().single();
  if (error) { try { await removeArchivo(path); } catch { /* sin huérfanos */ } throw error; }
  return data;
}

export async function updateDocumento(id, payload) {
  const { data, error } = await supabase.from('propiedades_documentos').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function deleteDocumento(doc) {
  const { error } = await supabase.from('propiedades_documentos').delete().eq('id', doc.id);
  if (error) throw error;
  try { await removeArchivo(doc.url_storage); } catch (e) { console.error('Archivo no borrado del Storage:', e); }
}

export async function listPersonasLite() {
  const { data, error } = await supabase.from('personas').select('id, nombre, dni_ruc').order('nombre');
  if (error) throw error;
  return data ?? [];
}

/* ---- Publicaciones (alquiler) ---- */
export async function getContextoPublicacion(seccionId) {
  const { data, error } = await supabase.from('secciones')
    .select('id, nombre, tipo_seccion, area_m2, habitaciones, banos, cocheras, precio_alquiler_referencial, propiedad_id, propiedades(nombre_referencial, distrito, zona, n_pisos, anio_construccion, propietario:propietario_id(telefono))')
    .eq('id', seccionId).single();
  if (error) throw error;
  const { data: fotos, error: e2 } = await supabase.from('secciones_fotos').select('id, url_storage, descripcion, orden').eq('seccion_id', seccionId).order('orden', { ascending: true });
  if (e2) throw e2;
  return { seccion: data, fotos: fotos ?? [] };
}

export async function getPublicacion(oportunidadId) {
  const { data, error } = await supabase.from('publicaciones').select('*').eq('oportunidad_id', oportunidadId).order('created_at').limit(1);
  if (error) throw error;
  return data?.[0] ?? null;
}

export async function savePublicacion(payload, id = '') {
  const q = id ? supabase.from('publicaciones').update(payload).eq('id', id) : supabase.from('publicaciones').insert(payload);
  const { data, error } = await q.select().single();
  if (error) throw error;
  return data;
}


/* ===================== FOTOS DE SECCIONES (secciones_fotos) ===================== */
export async function listSeccionFotos(seccionId) {
  const { data, error } = await supabase.from('secciones_fotos').select('id, url_storage, descripcion, orden, created_at').eq('seccion_id', seccionId).order('orden', { ascending: true }).order('created_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function contarFotosSecciones(seccionIds) {
  if (!seccionIds.length) return {};
  const { data, error } = await supabase.from('secciones_fotos').select('seccion_id').in('seccion_id', seccionIds);
  if (error) throw error;
  const out = {};
  (data ?? []).forEach((f) => { out[f.seccion_id] = (out[f.seccion_id] ?? 0) + 1; });
  return out;
}

export async function addSeccionFoto(seccionId, urlStorage, descripcion = '', orden = 0) {
  const { data, error } = await supabase.from('secciones_fotos').insert({ seccion_id: seccionId, url_storage: urlStorage, descripcion, orden }).select().single();
  if (error) throw error;
  return data;
}

export async function removeSeccionFoto(foto) {
  const { error } = await supabase.from('secciones_fotos').delete().eq('id', foto.id);
  if (error) throw error;
  try { await removeArchivo(foto.url_storage); } catch (e) { console.error('Archivo no borrado del Storage:', e); }
}

// Reescribe el orden: la foto elegida pasa a ser la portada (orden 0) y el resto se renumera.
export async function setOrdenFotosSeccion(idsEnOrden) {
  for (let i = 0; i < idsEnOrden.length; i += 1) {
    const { error } = await supabase.from('secciones_fotos').update({ orden: i }).eq('id', idsEnOrden[i]);
    if (error) throw error;
  }
}
