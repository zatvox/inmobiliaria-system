// reportes-api.js — mismas consultas que los Reportes de la web (supabase-data.js), portadas a la app.
import { supabase } from './api';

const chk = ({ data, error }) => { if (error) throw error; return data; };
const rango = (periodo) => {
  const [y, m] = periodo.split('-').map(Number);
  const sig = new Date(y, m, 1);
  return { desde: `${periodo}-01`, hasta: `${sig.getFullYear()}-${String(sig.getMonth() + 1).padStart(2, '0')}-01` };
};
const PAGOS = 'pagos(id, monto, fecha_pago, medio_pago, n_operacion, estado)';

// Calcula importe, pagos válidos y saldo de una cuota (igual que la web).
function armar(c, extra) {
  const pagos = (c.pagos ?? []).filter((p) => p.estado !== 'anulado').sort((a, b) => (a.fecha_pago ?? '').localeCompare(b.fecha_pago ?? ''));
  const totalPagado = pagos.reduce((s, p) => s + Number(p.monto), 0);
  const importeTotal = Number(c.monto) + Number(c.mora_aplicada || 0);
  return {
    id: c.id, concepto: c.concepto, monto: Number(c.monto), importeTotal, totalPagado, saldo: importeTotal - totalPagado,
    estado: c.estado, fechaVencimiento: c.fecha_vencimiento,
    pagos: pagos.map((p) => ({ monto: Number(p.monto), fechaPago: p.fecha_pago, medioPago: p.medio_pago, nOperacion: p.n_operacion })),
    ...extra,
  };
}

export async function getConfigReportes() {
  try {
    const c = chk(await supabase.from('configuracion_sistema').select('color_acento_reportes, color_lineas_tabla').eq('id', true).maybeSingle());
    return { acento: c?.color_acento_reportes || '#1B3A5C', lineas: c?.color_lineas_tabla || '#D1D5DB' };
  } catch { return { acento: '#1B3A5C', lineas: '#D1D5DB' }; }
}

// "Por pagar": recibos generales (luz, agua, wifi, celular…) pendientes de pago. Mismo formato de fila que las cuotas.
export async function filasPorPagar({ propiedadId = '', soloVencidos = false, hoy = new Date().toISOString().slice(0, 10) } = {}) {
  let q = supabase.from('recibos_generales_servicio')
    .select('id, propiedad_id, periodo, monto_total_recibo, fecha_vencimiento_recibo, estado_pago, nro_suministro, fecha_inicio_consumo, fecha_fin_consumo, propiedad:propiedad_id(nombre_referencial), tipo_servicio:tipo_servicio_id(nombre), cuenta_servicio:cuenta_servicio_id(codigo, nombre)')
    .neq('estado_pago', 'pagado').order('fecha_vencimiento_recibo', { ascending: true, nullsFirst: false });
  if (propiedadId) q = q.eq('propiedad_id', propiedadId);
  let r = await q;
  if (r.error && /fecha_inicio_consumo|fecha_fin_consumo|nro_suministro/i.test(r.error.message ?? '')) { // sin SQL 36/37 aún
    let q2 = supabase.from('recibos_generales_servicio')
      .select('id, propiedad_id, periodo, monto_total_recibo, fecha_vencimiento_recibo, estado_pago, propiedad:propiedad_id(nombre_referencial), tipo_servicio:tipo_servicio_id(nombre), cuenta_servicio:cuenta_servicio_id(codigo, nombre)')
      .neq('estado_pago', 'pagado').order('fecha_vencimiento_recibo', { ascending: true, nullsFirst: false });
    if (propiedadId) q2 = q2.eq('propiedad_id', propiedadId);
    r = await q2;
  }
  const dmy = (v) => (v ? v.slice(0, 10).split('-').reverse().join('/') : '');
  return chk(r).filter((x) => !soloVencidos || (x.fecha_vencimiento_recibo && x.fecha_vencimiento_recibo < hoy)).map((x) => armar(
    { id: x.id, concepto: x.periodo, monto: x.monto_total_recibo, mora_aplicada: 0, fecha_vencimiento: x.fecha_vencimiento_recibo, estado: x.estado_pago, pagos: [] },
    {
      propiedadId: x.propiedad_id, propiedadNombre: x.propiedad?.nombre_referencial ?? '—',
      inquilinoNombre: [x.cuenta_servicio?.nombre || x.cuenta_servicio?.codigo, x.nro_suministro ? `Sum. ${x.nro_suministro}` : ''].filter(Boolean).join(' · ') || '—',
      seccionNombre: x.fecha_inicio_consumo ? `${dmy(x.fecha_inicio_consumo)}${x.fecha_fin_consumo ? ' – ' + dmy(x.fecha_fin_consumo) : ''}` : x.periodo,
      tipoServicioNombre: x.tipo_servicio?.nombre ?? '—', origen: 'recibo',
    },
  ));
}

export const listInquilinos = async () => {
  const d = chk(await supabase.from('personas').select('id, nombre, personas_roles!inner(rol)').eq('personas_roles.rol', 'inquilino').order('nombre'));
  return d;
};

export async function filasServicios({ periodo, tipoServicioId = '', soloPendientes = true }) {
  const cuotas = chk(await supabase.from('cuotas').select(`id, calculo_servicio_detalle_id, concepto, monto, mora_aplicada, fecha_vencimiento, estado, ${PAGOS}`).eq('origen', 'servicio').neq('estado', 'anulada').order('fecha_vencimiento'));
  const ids = cuotas.map((c) => c.calculo_servicio_detalle_id).filter(Boolean);
  if (!ids.length) return [];
  const detalles = [];
  for (let i = 0; i < ids.length; i += 150) {
    detalles.push(...chk(await supabase.from('calculo_servicios_detalle')
      .select('id, seccion:seccion_id(nombre, propiedad_id, propiedades(nombre_referencial)), contrato_alquiler:contrato_alquiler_id(inquilino:inquilino_id(nombre)), calculo_periodo:calculo_periodo_id!inner(periodo, tipo_servicio_id, propiedad_id, tipo_servicio:tipo_servicio_id(nombre))')
      .in('id', ids.slice(i, i + 150)).eq('calculo_periodo.periodo', periodo)));
  }
  const mapa = new Map(detalles.filter((d) => !tipoServicioId || d.calculo_periodo?.tipo_servicio_id === tipoServicioId).map((d) => [d.id, d]));
  return cuotas.filter((c) => mapa.has(c.calculo_servicio_detalle_id)).map((c) => {
    const d = mapa.get(c.calculo_servicio_detalle_id);
    return armar(c, { propiedadId: d.seccion?.propiedad_id ?? d.calculo_periodo?.propiedad_id ?? null, propiedadNombre: d.seccion?.propiedades?.nombre_referencial ?? '—', seccionNombre: d.seccion?.nombre ?? '—', inquilinoNombre: d.contrato_alquiler?.inquilino?.nombre ?? '—', tipoServicioNombre: d.calculo_periodo?.tipo_servicio?.nombre ?? '—' });
  }).filter((r) => !soloPendientes || r.saldo > 0.009);
}

const SEC = 'seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial)), secciones_contrato:contratos_alquiler_secciones(seccion:seccion_id(id, nombre, propiedad_id, propiedades(nombre_referencial)))';
const seccionesDe = (ct) => (ct?.secciones_contrato?.length ? ct.secciones_contrato.map((x) => x.seccion).filter(Boolean) : (ct?.seccion ? [ct.seccion] : []));

export async function filasAlquiler({ periodo, propiedadId = '', soloPendientes = true }) {
  const { desde, hasta } = rango(periodo);
  const cuotas = chk(await supabase.from('cuotas').select(`id, contrato_id, concepto, monto, mora_aplicada, fecha_vencimiento, estado, ${PAGOS}`).eq('origen', 'alquiler').gte('fecha_vencimiento', desde).lt('fecha_vencimiento', hasta).neq('estado', 'anulada').order('fecha_vencimiento'));
  const ids = [...new Set(cuotas.map((c) => c.contrato_id).filter(Boolean))];
  if (!ids.length) return [];
  const contratos = chk(await supabase.from('contratos_alquiler').select(`id, inquilino:inquilino_id(nombre), ${SEC}`).in('id', ids));
  const mapa = new Map(contratos.map((c) => [c.id, c]));
  return cuotas.map((c) => {
    const ct = mapa.get(c.contrato_id); const secs = seccionesDe(ct);
    const importe0 = Number(c.monto) + Number(c.mora_aplicada || 0) <= 0.009;
    const f = armar(c, { propiedadId: secs[0]?.propiedad_id ?? null, propiedadNombre: secs[0]?.propiedades?.nombre_referencial ?? '—', seccionNombre: secs.length ? secs.map((s) => s.nombre).join(' + ') : '—', inquilinoNombre: ct?.inquilino?.nombre ?? '—', tipoServicioNombre: 'Alquiler', origen: 'alquiler' });
    return importe0 ? { ...f, saldo: 0 } : f;
  }).filter((f) => !propiedadId || f.propiedadId === propiedadId).filter((r) => !soloPendientes || r.saldo > 0.009);
}

export async function filasInquilino({ inquilinoId, soloConDeuda = true }) {
  const contratos = chk(await supabase.from('contratos_alquiler').select(`id, inquilino:inquilino_id(nombre), ${SEC}`).eq('inquilino_id', inquilinoId));
  if (!contratos.length) return [];
  const mapa = new Map(contratos.map((c) => [c.id, c])); const ids = contratos.map((c) => c.id);
  const [alq, det] = await Promise.all([
    supabase.from('cuotas').select(`id, contrato_id, concepto, monto, mora_aplicada, fecha_vencimiento, estado, ${PAGOS}`).eq('origen', 'alquiler').in('contrato_id', ids).neq('estado', 'anulada').order('fecha_vencimiento').then(chk),
    supabase.from('calculo_servicios_detalle').select('id, seccion:seccion_id(nombre, propiedad_id, propiedades(nombre_referencial)), calculo_periodo:calculo_periodo_id(periodo, tipo_servicio:tipo_servicio_id(nombre))').in('contrato_alquiler_id', ids).then(chk),
  ]);
  const mapD = new Map(det.map((d) => [d.id, d]));
  const serv = det.length ? chk(await supabase.from('cuotas').select(`id, calculo_servicio_detalle_id, concepto, monto, mora_aplicada, fecha_vencimiento, estado, ${PAGOS}`).eq('origen', 'servicio').in('calculo_servicio_detalle_id', det.map((d) => d.id)).neq('estado', 'anulada').order('fecha_vencimiento')) : [];
  const nombre = contratos[0]?.inquilino?.nombre ?? '—';
  const filas = [
    ...alq.map((c) => { const secs = seccionesDe(mapa.get(c.contrato_id)); return armar(c, { origen: 'alquiler', inquilinoNombre: nombre, propiedadNombre: secs[0]?.propiedades?.nombre_referencial ?? '—', seccionNombre: secs.map((s) => s.nombre).join(' + ') || '—', tipoServicioNombre: 'Alquiler' }); }),
    ...serv.map((c) => { const d = mapD.get(c.calculo_servicio_detalle_id); return armar(c, { origen: 'servicio', inquilinoNombre: nombre, propiedadNombre: d?.seccion?.propiedades?.nombre_referencial ?? '—', seccionNombre: d?.seccion?.nombre ?? '—', tipoServicioNombre: d?.calculo_periodo?.tipo_servicio?.nombre ?? '—' }); }),
  ].sort((a, b) => (a.fechaVencimiento ?? '').localeCompare(b.fechaVencimiento ?? ''));
  return filas.filter((r) => !soloConDeuda || r.saldo > 0.009);
}

/* ---------------------------- cuadros de consumo ---------------------------- */
const SELECT_DETALLE = `id, seccion_id, metodo, consumo, precio_unitario_aplicado, n_personas, tarifa_por_persona, monto_calculado, cuota_id,
  seccion:seccion_id(nombre, propiedades(nombre_referencial)),
  lectura:lectura_id(periodo, fecha_lectura, fecha_lectura_anterior, lectura_anterior, lectura_actual, medidor:medidor_id(codigo_medidor, es_compartido)),
  contrato_alquiler:contrato_alquiler_id(inquilino:inquilino_id(nombre)),
  calculo_periodo:calculo_periodo_id!inner(propiedad_id, tipo_servicio_id, periodo, propiedad:propiedad_id(nombre_referencial), tipo_servicio:tipo_servicio_id(nombre, unidad_medida), recibo_general:recibo_general_id(cuenta_servicio:cuenta_servicio_id(codigo, nombre)))`;

// Mismo agrupamiento que cuadro-consumo.js: un cuadro por cuota (o por sección si aún no hay cuota).
export async function cuadrosConsumo({ periodo, propiedadId = '', tipoServicioId = '' }) {
  let q = supabase.from('calculo_servicios_detalle').select(SELECT_DETALLE).eq('calculo_periodo.periodo', periodo);
  if (propiedadId) q = q.eq('calculo_periodo.propiedad_id', propiedadId);
  if (tipoServicioId) q = q.eq('calculo_periodo.tipo_servicio_id', tipoServicioId);
  const rows = chk(await q);
  const grupos = new Map();
  for (const d of rows) {
    const key = d.cuota_id ?? d.seccion_id;
    if (!grupos.has(key)) grupos.set(key, { key, seccionNombres: new Set(), propiedadNombre: d.seccion?.propiedades?.nombre_referencial ?? d.calculo_periodo?.propiedad?.nombre_referencial ?? '—', inquilinoNombre: d.contrato_alquiler?.inquilino?.nombre ?? null, tipoServicioNombre: d.calculo_periodo?.tipo_servicio?.nombre ?? 'Servicio', unidadMedida: d.calculo_periodo?.tipo_servicio?.unidad_medida ?? '', periodo: d.calculo_periodo?.periodo ?? '', filas: [], total: 0 });
    const g = grupos.get(key);
    if (d.seccion?.nombre) g.seccionNombres.add(d.seccion.nombre);
    if (!g.inquilinoNombre && d.contrato_alquiler?.inquilino?.nombre) g.inquilinoNombre = d.contrato_alquiler.inquilino.nombre;
    const cuenta = d.calculo_periodo?.recibo_general?.cuenta_servicio; const med = d.lectura?.medidor;
    g.filas.push({ codigo: med?.codigo_medidor || cuenta?.codigo || '—', seccionNombre: d.seccion?.nombre ?? '—', metodo: d.metodo, fechaAnt: d.lectura?.fecha_lectura_anterior ?? null, fecha: d.lectura?.fecha_lectura ?? null, lecAnt: d.lectura?.lectura_anterior ?? null, lecAct: d.lectura?.lectura_actual ?? null, consumo: d.consumo, nPersonas: d.n_personas, precio: d.precio_unitario_aplicado, tarifaPersona: d.tarifa_por_persona, subtotal: Number(d.monto_calculado ?? 0) });
    g.total += Number(d.monto_calculado ?? 0);
  }
  return [...grupos.values()].map((g) => ({ ...g, seccionNombre: [...g.seccionNombres].join(', ') || '—' }))
    .sort((a, b) => (a.propiedadNombre + (a.inquilinoNombre ?? '')).localeCompare(b.propiedadNombre + (b.inquilinoNombre ?? '')));
}
