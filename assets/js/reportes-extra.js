/**
 * reportes-extra.js — Pestañas nuevas de Reportes:
 *  · Préstamos           → consolidado de préstamos (capital, interés, cobrado, saldo, próxima cuota).
 *  · Gráficos            → ingresos vs egresos por mes (año o todo lo ingresado), con filtros de inmueble y comparación:
 *                          Todo · Alquiler vs Tributos · Servicios vs Recibos generales.
 *  · Alquiler vs Tributos → por inmueble: renta cobrada vs predial/arbitrios, con detalle mensual y de tributos.
 * Los datos se cargan una vez (Gráficos y Tributos comparten la misma carga) y los filtros recalculan en pantalla.
 */
import { supabase } from './supabase-client.js';
import { qs, el, formatCurrency, formatDate, showToast, setLoading } from './utils.js';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const nombreMes = (ym) => `${MESES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;
const dmy = (v) => (v ? formatDate(v, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');
const C = { in: '#059669', inClaro: '#A7F3D0', out: '#DC2626', outClaro: '#FECACA', neto: '#1D4ED8', gris: '#9CA3AF' };
const PALETA = ['#1D4ED8', '#D97706', '#059669', '#7C3AED', '#DC2626', '#0E7490', '#BE185D', '#65A30D', '#475569'];

let ctx = { bindDescarga: null, getColorAcento: null };
let datos = null;            // dataset compartido (Gráficos + Tributos)
let cargandoDatos = null;
let chartLib = null;
const charts = {};

/* ================================ utilidades ================================ */
async function paginar(fn) {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await fn().range(i, i + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}
function cargarChart() {
  if (window.Chart) return Promise.resolve(window.Chart);
  if (chartLib) return chartLib;
  chartLib = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js';
    s.onload = () => resolve(window.Chart);
    s.onerror = () => reject(new Error('No se pudo cargar la librería de gráficos. Revisa tu conexión a internet.'));
    document.head.append(s);
  });
  return chartLib;
}
function dibujar(id, config) {
  charts[id]?.destroy();
  const canvas = qs(`#${id}`);
  if (!canvas) return;
  charts[id] = new window.Chart(canvas, config);
}
const selectEl = (id, opciones, valor) => { const s = el('select', { id }, opciones.map(([v, t]) => el('option', { value: v }, t))); if (valor !== undefined) s.value = valor; return s; };
const campo = (label, input) => el('label', { class: 'rx-flt' }, [el('span', {}, label), input]);

function inyectarEstilos() {
  if (qs('#rx-estilos')) return;
  document.head.append(Object.assign(document.createElement('style'), { id: 'rx-estilos', textContent: `
    .rx-barra{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-bottom:16px}
    .rx-flt{display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:700;color:var(--gray-500);text-transform:uppercase;letter-spacing:.04em}
    .rx-flt select,.rx-flt input{font:inherit;font-size:14px;font-weight:500;text-transform:none;letter-spacing:0;color:#111827;padding:8px 12px;border:1px solid var(--gray-300);border-radius:10px;background:#fff;min-width:170px}
    .rx-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-bottom:16px}
    .rx-kpi{position:relative;background:#fff;border:1px solid var(--gray-200);border-radius:14px;padding:14px 16px 14px 20px;overflow:hidden;box-shadow:0 1px 2px rgba(0,0,0,.04)}
    .rx-kpi::before{content:"";position:absolute;left:0;top:0;bottom:0;width:6px;background:var(--k,#1D4ED8)}
    .rx-kpi .t{font-size:12px;font-weight:700;color:var(--gray-500);text-transform:uppercase;letter-spacing:.04em}
    .rx-kpi .v{font-size:24px;font-weight:800;margin:2px 0;color:#111827}
    .rx-kpi .s{font-size:12.5px;color:var(--gray-500)}
    .rx-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:16px;margin-bottom:16px}
    .rx-card{background:#fff;border:1px solid var(--gray-200);border-radius:14px;padding:16px;box-shadow:0 1px 2px rgba(0,0,0,.04)}
    .rx-card h4{margin:0 0 2px;font-size:15px}.rx-card .sub{font-size:12.5px;color:var(--gray-500);margin-bottom:10px}
    .rx-card .cv{position:relative;height:280px}.rx-card.ancho{grid-column:1/-1}.rx-card.ancho .cv{height:320px}
    .rx-card .png{float:right;font-size:12px;background:none;border:1px solid var(--gray-300);border-radius:8px;padding:3px 9px;cursor:pointer;color:var(--gray-600)}
    .rx-pos{color:#047857;font-weight:700}.rx-neg{color:#B91C1C;font-weight:700}
    .rx-pill{display:inline-block;border-radius:20px;padding:2px 10px;font-size:12px;font-weight:700}
    .rx-pill.ok{background:#DCFCE7;color:#15803D}.rx-pill.bad{background:#FEE2E2;color:#B91C1C}.rx-pill.mute{background:#E5E7EB;color:#374151}.rx-pill.warn{background:#FEF3C7;color:#B45309}
    .rx-nota{font-size:12.5px;color:var(--gray-500);margin:4px 2px 14px}
    .rx-sub td{background:#F9FAFB;color:var(--gray-600);font-size:13px}
  ` }));
}

/* ============================ carga de datos compartida ============================ */
async function cargarDatos(forzar = false) {
  if (datos && !forzar) return datos;
  if (cargandoDatos && !forzar) return cargandoDatos;
  cargandoDatos = (async () => {
    const [props, cuotas, contratos, detalles, recibos, tributos] = await Promise.all([
      supabase.from('propiedades').select('id, nombre_referencial').order('nombre_referencial').then(({ data, error }) => { if (error) throw error; return data; }),
      paginar(() => supabase.from('cuotas').select('id, origen, contrato_id, calculo_servicio_detalle_id, monto, mora_aplicada, fecha_vencimiento, estado, pagos(monto, estado)').in('origen', ['alquiler', 'servicio', 'prestamo']).neq('estado', 'anulada').order('id')),
      paginar(() => supabase.from('contratos_alquiler').select('id, seccion:seccion_id(propiedad_id)').order('id')),
      paginar(() => supabase.from('calculo_servicios_detalle').select('id, calculo:calculo_periodo_id(propiedad_id, tipo_servicio:tipo_servicio_id(nombre))').order('id')),
      paginar(() => supabase.from('recibos_generales_servicio').select('id, propiedad_id, periodo, monto_total_recibo, estado_pago, monto_pagado, fecha_pago, fecha_vencimiento_recibo, tipo_servicio:tipo_servicio_id(nombre, prorrateable_por_consumo)').order('id')),
      paginar(() => supabase.from('tributos_municipales').select('id, propiedad_id, tipo, periodo, monto, fecha_vencimiento, estado_pago, fecha_pago, notas, seccion:seccion_id(nombre, codigo_pu_hr)').order('id')),
    ]);
    const nombreProp = new Map(props.map((p) => [p.id, p.nombre_referencial]));
    const propDeContrato = new Map(contratos.map((c) => [c.id, c.seccion?.propiedad_id ?? null]));
    const detMap = new Map(detalles.map((d) => [d.id, d.calculo]));
    const reg = [];
    cuotas.forEach((c) => {
      const importe = Number(c.monto) + Number(c.mora_aplicada || 0);
      const pagado = Math.min(importe, (c.pagos ?? []).filter((p) => p.estado !== 'anulado').reduce((s, p) => s + Number(p.monto), 0));
      const mes = (c.fecha_vencimiento ?? '').slice(0, 7); if (!mes) return;
      if (c.origen === 'alquiler') reg.push({ dir: 'in', grupo: 'alquiler', cat: 'Alquiler', propId: propDeContrato.get(c.contrato_id) ?? null, mes, importe, pagado });
      else if (c.origen === 'servicio') { const d = detMap.get(c.calculo_servicio_detalle_id); reg.push({ dir: 'in', grupo: 'servicio', cat: d?.tipo_servicio?.nombre ?? 'Servicios', propId: d?.propiedad_id ?? null, mes, importe, pagado }); }
      else reg.push({ dir: 'in', grupo: 'prestamo', cat: 'Préstamos', propId: null, mes, importe, pagado });
    });
    recibos.forEach((r) => {
      const interno = r.tipo_servicio?.prorrateable_por_consumo === false;
      const importe = Number(r.monto_total_recibo) || 0;
      reg.push({ dir: 'out', grupo: interno ? 'interno' : 'recibo', cat: r.tipo_servicio?.nombre ?? 'Recibos', propId: r.propiedad_id, mes: (r.periodo ?? '').slice(0, 7), importe, pagado: r.estado_pago === 'pagado' ? Math.min(importe, Number(r.monto_pagado ?? importe)) : 0 });
    });
    const trib = tributos.map((t) => {
      // periodo: 'YYYY' (anual) · 'YYYY-Tn' (trimestre) · 'YYYY-MM'. El mes del gráfico = vencimiento, o inicio del periodo.
      const p = String(t.periodo ?? ''); const y = p.slice(0, 4);
      const tr = /-T(\d)/i.exec(p); const mm = /^\d{4}-(\d{2})$/.exec(p);
      const mesPeriodo = mm ? `${y}-${mm[1]}` : tr ? `${y}-${String((Number(tr[1]) - 1) * 3 + 1).padStart(2, '0')}` : `${y}-01`;
      const mes = (t.fecha_vencimiento ?? '').slice(0, 7) || mesPeriodo;
      const importe = Number(t.monto) || 0;
      const o = { id: t.id, propId: t.propiedad_id, tipo: t.tipo, periodo: p, seccion: t.seccion?.nombre ?? '', pu: t.seccion?.codigo_pu_hr ?? '', venc: t.fecha_vencimiento, estado: t.estado_pago, fechaPago: t.fecha_pago, mes, importe, pagado: t.estado_pago === 'pagado' ? importe : 0 };
      reg.push({ dir: 'out', grupo: 'tributo', cat: `Tributos · ${t.tipo ?? ''}`.trim(), propId: t.propiedad_id, mes, importe, pagado: o.pagado });
      return o;
    });
    const mesActual = hoyISO().slice(0, 7);
    reg.forEach((x) => { x.futuro = x.mes > mesActual; });
    const meses = [...new Set(reg.map((x) => x.mes).filter(Boolean))].sort();
    datos = { props, nombreProp, reg: reg.filter((x) => x.mes), trib, anios: [...new Set(meses.map((m) => m.slice(0, 4)))].sort() };
    return datos;
  })();
  try { return await cargandoDatos; } finally { cargandoDatos = null; }
}

/* ============================ ALQUILERES VIGENTES ============================ */
// Mismo formato del reporte "Control y gestión de inquilinos": una fila por contrato vigente,
// ordenado por inmueble (y ubicación) y pintado de un color por inmueble, con total general.
const COLORES_INMUEBLE = ['#FDE2D2', '#DCEBFA', '#FFF3C4', '#E3F2DB', '#EBDDF5', '#D6F0EE', '#FADADD', '#E8E8E8'];
const natural = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true, sensitivity: 'base' });

export async function initVigentes() {
  const panel = qs('#panel-vigentes-body'); if (!panel) return;
  const barra = el('div', { class: 'rx-barra no-print' });
  const resultado = el('div', { id: 'reporte-vigentes-resultado' });
  const dl = qs('#btn-imprimir-reporte-vigentes');
  panel.append(barra, resultado);
  const filtros = { propiedad: '' };
  let contratos = []; let totalInmuebles = 0;

  const cargar = async () => {
    resultado.innerHTML = '<div class="skeleton" style="height:120px;"></div>';
    try {
      const [cRes, pRes] = await Promise.all([
        supabase.from('contratos_alquiler')
          .select('id, estado, monto_renta, moneda, dia_vencimiento, fecha_inicio, fecha_fin, inquilino:inquilino_id(nombre), seccion:seccion_id(nombre, propiedad:propiedad_id(id, nombre_referencial, distrito)), secciones_contrato:contratos_alquiler_secciones(seccion:seccion_id(nombre))')
          .in('estado', ['vigente', 'por_vencer']),
        supabase.from('secciones').select('id', { count: 'exact', head: true }),
      ]);
      if (cRes.error) throw cRes.error;
      totalInmuebles = pRes.count ?? 0;
      contratos = (cRes.data ?? []).map((c) => {
        const nombres = [...new Set([c.seccion?.nombre, ...(c.secciones_contrato ?? []).map((s) => s.seccion?.nombre)].filter(Boolean))].sort(natural);
        return { ...c, prop: c.seccion?.propiedad ?? null, ubicacion: nombres.join(' y ') || '—', ubicOrden: nombres[0] ?? '', nUnidades: nombres.length || 1 };
      }).sort((a, b) => natural(a.prop?.nombre_referencial ?? '~', b.prop?.nombre_referencial ?? '~') || natural(a.ubicOrden, b.ubicOrden));
      pintar();
    } catch (err) { console.error(err); resultado.innerHTML = '<div class="card"><p class="subtitle">No se pudieron cargar los contratos.</p></div>'; }
  };

  const pintar = () => {
    barra.innerHTML = '';
    const props = [...new Map(contratos.filter((c) => c.prop).map((c) => [c.prop.id, c.prop.nombre_referencial])).entries()].sort((a, b) => natural(a[1], b[1]));
    const s = selectEl('rxv-prop', [['', 'Todos los inmuebles'], ...props], filtros.propiedad);
    s.addEventListener('change', () => { filtros.propiedad = s.value; pintar(); });
    barra.append(campo('Inmueble', s));
    const vista = contratos.filter((c) => !filtros.propiedad || c.prop?.id === filtros.propiedad);
    resultado.innerHTML = '';
    if (dl) dl.style.display = vista.length ? 'inline-flex' : 'none';
    if (!vista.length) { resultado.append(el('div', { class: 'card' }, [el('div', { class: 'empty-state' }, [el('div', { class: 'icon' }, '📋'), el('p', {}, 'No hay contratos de alquiler vigentes.')])])); return; }

    const colorDe = new Map(props.map(([id], i) => [id, COLORES_INMUEBLE[i % COLORES_INMUEBLE.length]]));
    const monedas = [...new Set(vista.map((c) => c.moneda || 'PEN'))];
    const fm = (n, m) => (m === 'USD' ? `US$ ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : formatCurrency(n));
    const totalPor = (m) => vista.filter((c) => (c.moneda || 'PEN') === m).reduce((s, c) => s + Number(c.monto_renta || 0), 0);
    const nInmuebles = vista.reduce((s, c) => s + c.nUnidades, 0); // unidades alquiladas (secciones), como en tu reporte
    const td = (t2, st = '') => el('td', { style: `padding:6px 10px; ${st}` }, t2);
    const filas = vista.map((c) => el('tr', { style: `background:${colorDe.get(c.prop?.id) ?? '#fff'};` }, [
      td(c.inquilino?.nombre ?? '—', 'font-weight:600;'),
      td(c.prop?.nombre_referencial ?? '—'),
      td(c.ubicacion),
      td(fm(c.monto_renta, c.moneda || 'PEN'), 'text-align:right; white-space:nowrap;'),
      td(c.dia_vencimiento ? String(c.dia_vencimiento) : '—', 'text-align:center; font-weight:800;'), // día exacto de cobro (no un día antes)
      td(dmy(c.fecha_inicio), 'text-align:center; white-space:nowrap;'),
      td(c.fecha_fin ? dmy(c.fecha_fin) : 'Indefinido', 'text-align:center; white-space:nowrap;'),
      td(c.estado === 'por_vencer' ? 'Por vencer' : 'Vigente', 'text-align:center;'),
    ]));
    filas.push(el('tr', { class: 'reporte-total-row', style: 'font-weight:800; background:#fff; border-top:2px solid #1B3A5C;' }, [
      td('Total General', 'font-weight:800;'), td(''), td(''),
      td(monedas.map((m) => fm(totalPor(m), m)).join(' · '), 'text-align:right; white-space:nowrap; font-weight:800;'), td(''), td(''), td(''), td(''),
    ]));
    const th = (t2, st = '') => el('th', { style: `background:#2E75B6; color:#fff; padding:8px 10px; text-align:left; ${st}` }, t2);
    resultado.append(el('div', { class: 'card reporte-imprimible', 'data-orient': 'landscape' }, [
      el('div', { style: 'display:flex; justify-content:space-between; gap:20px; flex-wrap:wrap; margin-bottom:14px;' }, [
        el('div', {}, [
          el('div', { style: 'font-size:20px; font-weight:800; color:#1B3A5C;' }, 'CONTROL Y GESTIÓN DE INQUILINOS'),
          el('div', { style: 'margin-top:6px;' }, [el('strong', {}, 'Total Contratos: '), `${vista.length}`]),
          el('div', { style: 'color:var(--gray-500);' }, `Inmuebles registrados: ${totalInmuebles} (unidades)`),
        ]),
        el('div', { style: 'text-align:right;' }, [
          el('div', {}, [el('strong', {}, 'Renta Mensual Total: '), monedas.map((m) => fm(totalPor(m), m)).join(' · ')]),
          el('div', { style: 'color:var(--gray-500);' }, `Moneda: ${monedas.map((m) => (m === 'USD' ? 'Dólares (US$)' : 'Soles (S/)')).join(' · ')}`),
        ]),
        el('div', { style: 'text-align:right;' }, [
          el('div', {}, [el('strong', {}, 'FECHA: '), dmy(hoyISO())]),
          el('div', { style: 'color:var(--gray-500);' }, `${nInmuebles} inmueble${nInmuebles === 1 ? '' : 's'} activo${nInmuebles === 1 ? '' : 's'}`),
        ]),
      ]),
      el('div', { class: 'table-wrap' }, [el('table', { class: 'data-table reporte-tabla', style: 'border-collapse:collapse; width:100%;' }, [
        el('thead', {}, [el('tr', {}, [th('Inquilino'), th('Inmueble'), th('Ubicación'), th('Renta Mensual', 'text-align:right;'), th('Día de cobro', 'text-align:center;'), th('Inicio Vigencia', 'text-align:center;'), th('Fin Vigencia', 'text-align:center;'), th('Estado', 'text-align:center;')])]),
        el('tbody', {}, filas),
      ])]),
    ]));
  };

  ctx.bindDescarga?.('#btn-imprimir-reporte-vigentes', '#reporte-vigentes-resultado .reporte-imprimible', () => `control-inquilinos-${hoyISO()}`);
  await cargar();
}

/* ================================== PRÉSTAMOS ================================== */
export async function initPrestamos() {
  const panel = qs('#panel-prestamos-body'); if (!panel) return;
  const filtros = { estado: 'vigente', prestamista: '', q: '', deuda: '' };
  const barra = el('div', { class: 'rx-barra no-print' });
  const resultado = el('div', { id: 'reporte-prestamos-resultado' });
  const dl = qs('#btn-imprimir-reporte-prestamos');
  panel.append(barra, resultado);
  let lista = [];

  const cargar = async () => {
    resultado.innerHTML = '<div class="skeleton" style="height:120px;"></div>';
    try {
      const { data, error } = await supabase.from('contratos_prestamo')
        .select('id, monto, moneda, n_cuotas, tasa_valor, tasa_tipo, fecha_desembolso, estado, prestamista:prestamista_id(id, nombre), prestatario:prestatario_id(id, nombre), cronograma:prestamo_cronograma(nro, fecha_pago, cuota, capital, interes, saldo_capital, cuota_ref:cuota_id(estado, pagos(monto, estado)))')
        .order('fecha_desembolso', { ascending: false });
      if (error) throw error;
      const hoy = hoyISO();
      lista = data.map((p) => {
        const cr = [...(p.cronograma ?? [])].sort((a, b) => a.nro - b.nro).map((c) => {
          const cobrado = Math.min(Number(c.cuota), (c.cuota_ref?.pagos ?? []).filter((x) => x.estado !== 'anulado').reduce((s, x) => s + Number(x.monto), 0));
          const frac = Number(c.cuota) > 0 ? cobrado / Number(c.cuota) : 0;
          return { ...c, cobrado, frac, pagada: cobrado >= Number(c.cuota) - 0.01, vencida: c.fecha_pago < hoy && cobrado < Number(c.cuota) - 0.01 };
        });
        const suma = (f) => r2(cr.reduce((s, c) => s + f(c), 0));
        const prox = cr.find((c) => !c.pagada);
        const totalCuotas = suma((c) => Number(c.cuota));
        const cobrado = suma((c) => c.cobrado);
        return {
          ...p, cr, nPagadas: cr.filter((c) => c.pagada).length, totalCuotas, cobrado,
          capitalCobrado: suma((c) => Number(c.capital) * c.frac), interesCobrado: suma((c) => Number(c.interes) * c.frac),
          interesTotal: suma((c) => Number(c.interes)), porCobrar: r2(totalCuotas - cobrado),
          vencido: suma((c) => (c.vencida ? Number(c.cuota) - c.cobrado : 0)), nVencidas: cr.filter((c) => c.vencida).length, prox,
        };
      });
      pintar();
    } catch (err) { console.error(err); resultado.innerHTML = '<div class="card"><p class="subtitle">No se pudieron cargar los préstamos.</p></div>'; }
  };

  const pintar = () => {
    barra.innerHTML = '';
    const prestamistas = [...new Map(lista.map((p) => [p.prestamista?.id, p.prestamista?.nombre ?? '—'])).entries()];
    const sel = (k, label, ops) => { const s = selectEl(`rxp-${k}`, ops, filtros[k]); s.addEventListener('change', () => { filtros[k] = s.value; pintar(); }); return campo(label, s); };
    const q = el('input', { type: 'search', placeholder: 'Buscar prestatario…', value: filtros.q });
    let t; q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { filtros.q = q.value; pintar(); const n = qs('#panel-prestamos-body input[type=search]'); n?.focus(); n?.setSelectionRange(n.value.length, n.value.length); }, 250); });
    barra.append(
      sel('estado', 'Estado', [['', 'Todos'], ['vigente', 'Vigentes'], ['vencido', 'Vencidos'], ['cancelado', 'Cancelados']]),
      sel('prestamista', 'Prestamista', [['', 'Todos'], ...prestamistas]),
      sel('deuda', 'Situación', [['', 'Todas'], ['vencido', 'Con cuotas vencidas'], ['alDia', 'Al día']]),
      campo('Buscar', q),
    );
    const vista = lista.filter((p) => (!filtros.estado || p.estado === filtros.estado) && (!filtros.prestamista || p.prestamista?.id === filtros.prestamista)
      && (!filtros.deuda || (filtros.deuda === 'vencido' ? p.nVencidas > 0 : p.nVencidas === 0))
      && (!filtros.q || (p.prestatario?.nombre ?? '').toLowerCase().includes(filtros.q.toLowerCase())));
    resultado.innerHTML = '';
    if (dl) dl.style.display = vista.length ? 'inline-flex' : 'none';
    if (!vista.length) { resultado.append(el('div', { class: 'card' }, [el('div', { class: 'empty-state' }, [el('div', { class: 'icon' }, '💵'), el('p', {}, 'No hay préstamos con esos filtros.')])])); return; }

    const monedas = [...new Set(vista.map((p) => p.moneda))];
    const kpi = (t2, v, s2, color) => el('div', { class: 'rx-kpi', style: `--k:${color}` }, [el('div', { class: 't' }, t2), el('div', { class: 'v' }, v), el('div', { class: 's' }, s2)]);
    const fm = (n, mon) => (mon === 'USD' ? `US$ ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : formatCurrency(n));
    const sumaMon = (k) => monedas.map((m) => fm(vista.filter((p) => p.moneda === m).reduce((s, p) => s + p[k], 0), m)).join(' · ');
    const montoMon = monedas.map((m) => fm(vista.filter((p) => p.moneda === m).reduce((s, p) => s + Number(p.monto), 0), m)).join(' · ');
    resultado.append(el('div', { class: 'rx-kpis no-print' }, [
      kpi('Prestado (capital)', montoMon, `${vista.length} préstamo(s)`, '#1D4ED8'),
      kpi('Cobrado', sumaMon('cobrado'), `capital ${sumaMon('capitalCobrado')} · interés ${sumaMon('interesCobrado')}`, '#059669'),
      kpi('Por cobrar', sumaMon('porCobrar'), `intereses totales ${sumaMon('interesTotal')}`, '#D97706'),
      kpi('Vencido', sumaMon('vencido'), `${vista.reduce((s, p) => s + p.nVencidas, 0)} cuota(s) atrasadas`, '#DC2626'),
    ]));

    const porPrestamista = new Map();
    vista.forEach((p) => { const k = p.prestamista?.nombre ?? '—'; porPrestamista.set(k, [...(porPrestamista.get(k) ?? []), p]); });
    const color = '#1B3A5C';
    const filas = [];
    [...porPrestamista.entries()].sort((a, b) => a[0].localeCompare(b[0])).forEach(([nombre, ps]) => {
      filas.push(el('tr', { style: `border-left:4px solid ${color}; background:rgba(27,58,92,.06)` }, [el('td', { colspan: '10', style: `font-weight:800; color:${color}; padding-top:12px;` }, `${nombre} — ${ps.length} préstamo${ps.length === 1 ? '' : 's'}`)]));
      ps.forEach((p) => {
        const estado = p.nVencidas ? el('span', { class: 'rx-pill bad' }, `${p.nVencidas} vencida(s)`) : p.estado === 'cancelado' || p.porCobrar <= 0.01 ? el('span', { class: 'rx-pill ok' }, 'Cancelado') : el('span', { class: 'rx-pill mute' }, 'Al día');
        filas.push(el('tr', { style: 'border-left:4px solid rgba(27,58,92,.35)' }, [
          el('td', {}, el('div', {}, [el('strong', {}, p.prestatario?.nombre ?? '—'), el('div', { style: 'font-size:12px;color:var(--gray-500);' }, `Desembolso ${dmy(p.fecha_desembolso)} · ${Number(p.tasa_valor)}% ${p.tasa_tipo}`)])),
          el('td', { style: 'text-align:right;' }, fm(p.monto, p.moneda)),
          el('td', { style: 'text-align:center;' }, `${p.nPagadas}/${p.n_cuotas}`),
          el('td', { style: 'text-align:right;' }, fm(p.capitalCobrado, p.moneda)),
          el('td', { style: 'text-align:right;' }, fm(p.interesCobrado, p.moneda)),
          el('td', { style: 'text-align:right; font-weight:700;' }, fm(p.cobrado, p.moneda)),
          el('td', { style: `text-align:right; font-weight:700; ${p.porCobrar > 0.01 ? 'color:var(--color-danger);' : 'color:var(--color-success);'}` }, fm(p.porCobrar, p.moneda)),
          el('td', { style: 'text-align:right;' }, fm(r2(Number(p.monto) - p.capitalCobrado), p.moneda)),
          el('td', {}, p.prox ? `${dmy(p.prox.fecha_pago)} · ${fm(Number(p.prox.cuota) - p.prox.cobrado, p.moneda)}` : '—'),
          el('td', {}, [estado]),
        ]));
      });
    });
    monedas.forEach((m) => {
      const l = vista.filter((p) => p.moneda === m); const s = (k) => l.reduce((a, p) => a + p[k], 0);
      filas.push(el('tr', { class: 'reporte-total-row' }, [
        el('td', {}, `TOTAL ${m === 'USD' ? 'US$' : 'S/'} (${l.length})`), el('td', { style: 'text-align:right;' }, fm(l.reduce((a, p) => a + Number(p.monto), 0), m)), el('td', {}, ''),
        el('td', { style: 'text-align:right;' }, fm(s('capitalCobrado'), m)), el('td', { style: 'text-align:right;' }, fm(s('interesCobrado'), m)), el('td', { style: 'text-align:right;' }, fm(s('cobrado'), m)),
        el('td', { style: 'text-align:right;' }, fm(s('porCobrar'), m)), el('td', { style: 'text-align:right;' }, fm(l.reduce((a, p) => a + Number(p.monto), 0) - s('capitalCobrado'), m)), el('td', {}, ''), el('td', {}, ''),
      ]));
    });
    const th = (t2, right) => el('th', { style: right ? 'text-align:right;' : '' }, t2);
    const alcance = [filtros.estado ? { vigente: 'Vigentes', vencido: 'Vencidos', cancelado: 'Cancelados' }[filtros.estado] : 'Todos los estados', filtros.deuda === 'vencido' ? 'con cuotas vencidas' : filtros.deuda === 'alDia' ? 'al día' : ''].filter(Boolean).join(' · ');
    resultado.append(el('div', { class: 'card reporte-imprimible' }, [
      el('div', { style: 'margin-bottom:14px;' }, [
        el('div', { style: 'font-size:20px; font-weight:800;' }, 'CONSOLIDADO DE PRÉSTAMOS'),
        el('div', { style: 'color:var(--gray-500); margin-top:4px;' }, [el('strong', { style: 'color:var(--gray-800);' }, filtros.prestamista ? (prestamistas.find((x) => x[0] === filtros.prestamista)?.[1] ?? '') : 'Todos los prestamistas'), ` · ${alcance}`]),
        el('div', { style: 'color:#000; font-size:12px;' }, `Generado: ${dmy(hoyISO())}`),
      ]),
      el('div', { class: 'table-wrap' }, [el('table', { class: 'data-table reporte-tabla' }, [
        el('thead', {}, [el('tr', {}, [th('Prestatario'), th('Capital', 1), th('Cuotas'), th('Capital cobrado', 1), th('Interés cobrado', 1), th('Total cobrado', 1), th('Por cobrar', 1), th('Saldo capital', 1), th('Próxima cuota'), th('Estado')])]),
        el('tbody', {}, filas),
      ])]),
    ]));
  };

  ctx.bindDescarga?.('#btn-imprimir-reporte-prestamos', '#reporte-prestamos-resultado .reporte-imprimible', () => `consolidado-prestamos-${hoyISO()}`);
  await cargar();
}

/* =================================== GRÁFICOS =================================== */
const COMPARACIONES = {
  todo: { label: 'Todo: ingresos vs egresos', in: ['alquiler', 'servicio', 'prestamo'], out: ['recibo', 'interno', 'tributo'], tIn: 'Ingresos (lo que cobras)', tOut: 'Egresos (lo que pagas)' },
  alq: { label: 'Alquiler vs Tributos', in: ['alquiler'], out: ['tributo'], tIn: 'Alquiler', tOut: 'Tributos municipales' },
  serv: { label: 'Servicios vs Recibos generales', in: ['servicio'], out: ['recibo'], tIn: 'Servicios cobrados a inquilinos', tOut: 'Recibos generales (luz/agua)' },
};

export async function initGraficos() {
  const panel = qs('#panel-graficos-body'); if (!panel) return;
  inyectarEstilos();
  const f = { anio: '', propiedad: '', comp: 'todo', estadoTrib: '', servicio: '' };
  const barra = el('div', { class: 'rx-barra no-print' });
  const cuerpo = el('div', {});
  panel.append(barra, cuerpo);
  cuerpo.innerHTML = '<div class="skeleton" style="height:160px;"></div>';
  let d;
  try { [d] = await Promise.all([cargarDatos(), cargarChart()]); } catch (err) { console.error(err); cuerpo.innerHTML = `<div class="card"><p class="subtitle">${err.message || 'No se pudieron cargar los datos.'}</p></div>`; return; }
  f.anio = d.anios.includes(String(new Date().getFullYear())) ? String(new Date().getFullYear()) : (d.anios.at(-1) ?? 'todo');
  ctx.bindDescarga?.('#btn-imprimir-reporte-graficos', '#reporte-graficos-resultado .reporte-imprimible', () => `resumen-mensual-${f.comp}-${f.anio}`);

  const pintarBarra = () => {
    barra.innerHTML = '';
    const mk = (k, label, ops) => { const s = selectEl(`rxg-${k}`, ops, f[k]); s.addEventListener('change', () => { f[k] = s.value; if (k === 'comp') { f.servicio = ''; f.estadoTrib = ''; } render(); }); return campo(label, s); };
    barra.append(
      mk('anio', 'Periodo', [...d.anios.slice().reverse().map((a) => [a, `Año ${a}`]), ['todo', 'Todo lo ingresado']]),
      mk('propiedad', 'Inmueble', [['', 'Todos los inmuebles'], ...d.props.map((p) => [p.id, p.nombre_referencial])]),
      mk('comp', 'Comparación', Object.entries(COMPARACIONES).map(([k, v]) => [k, v.label])),
      ...(f.comp === 'serv' ? [mk('servicio', 'Tipo de servicio', [['', 'Todos (Luz y Agua)'], ...[...new Set(d.reg.filter((x) => x.grupo === 'servicio' || x.grupo === 'recibo').map((x) => x.cat))].sort().map((c) => [c, c])])] : []),
      ...(f.comp === 'alq' ? [mk('estadoTrib', 'Tributos', [['', 'Todos'], ['pendiente', 'Pendientes'], ['pagado', 'Pagados']])] : []),
      el('button', { type: 'button', class: 'btn btn-tertiary btn-sm', onclick: async (e) => { setLoading(e.currentTarget, true, 'Actualizando…'); try { await cargarDatos(true); render(); } catch (err) { showToast('No se pudo actualizar.', 'error'); } finally { setLoading(e.currentTarget, false); } } }, '🔄 Actualizar datos'),
    );
  };

  const render = () => {
    pintarBarra();
    const comp = COMPARACIONES[f.comp];
    const sel = d.reg.filter((x) => (f.anio === 'todo' || x.mes.startsWith(f.anio)) && (!f.propiedad || x.propId === f.propiedad));
    const porTipo = (x) => f.comp !== 'serv' || !f.servicio || x.cat === f.servicio;
    const ins = sel.filter((x) => comp.in.includes(x.grupo) && porTipo(x)); const outs = sel.filter((x) => comp.out.includes(x.grupo) && porTipo(x));
    if (!ins.length && !outs.length) { cuerpo.innerHTML = ''; cuerpo.append(el('div', { class: 'card' }, [el('div', { class: 'empty-state' }, [el('div', { class: 'icon' }, '📈'), el('p', {}, 'No hay datos para estos filtros.')])])); return; }
    // Eje de meses
    const todosMeses = sel.map((x) => x.mes).sort();
    let meses;
    if (f.anio !== 'todo') meses = Array.from({ length: 12 }, (_, i) => `${f.anio}-${String(i + 1).padStart(2, '0')}`);
    else { meses = []; let [y, m] = todosMeses[0].split('-').map(Number); const [ye, me] = todosMeses.at(-1).split('-').map(Number); while (y < ye || (y === ye && m <= me)) { meses.push(`${y}-${String(m).padStart(2, '0')}`); m += 1; if (m > 12) { m = 1; y += 1; } } }
    const porMes = (arr, k) => meses.map((m) => r2(arr.filter((x) => x.mes === m).reduce((s, x) => s + x[k], 0)));
    const inImp = porMes(ins, 'importe'), inPag = porMes(ins, 'pagado'), outImp = porMes(outs, 'importe'), outPag = porMes(outs, 'pagado');
    const inPend = inImp.map((v, i) => r2(v - inPag[i])), outPend = outImp.map((v, i) => r2(v - outPag[i]));
    const S = (a) => r2(a.reduce((x, y) => x + y, 0));
    const tIn = S(inImp), tInPag = S(inPag), tOut = S(outImp), tOutPag = S(outPag);
    const kpi = (t, v, s, color) => el('div', { class: 'rx-kpi', style: `--k:${color}` }, [el('div', { class: 't' }, t), el('div', { class: 'v' }, v), el('div', { class: 's' }, s)]);
    const netoReal = r2(tInPag - tOutPag);
    const pendVenc = (arr) => S(arr.filter((x) => !x.futuro).map((x) => x.importe - x.pagado));
    const inVenc = pendVenc(ins), outVenc = pendVenc(outs);

    cuerpo.innerHTML = '';
    cuerpo.append(el('div', { class: 'rx-kpis' }, [
      kpi(comp.tIn, formatCurrency(tIn), `cobrado ${formatCurrency(tInPag)} · vencido ${formatCurrency(inVenc)} · por vencer ${formatCurrency(r2(tIn - tInPag - inVenc))}`, C.in),
      kpi(comp.tOut, formatCurrency(tOut), `pagado ${formatCurrency(tOutPag)} · vencido ${formatCurrency(outVenc)} · por vencer ${formatCurrency(r2(tOut - tOutPag - outVenc))}`, C.out),
      kpi('Neto real (cobrado − pagado)', formatCurrency(netoReal), netoReal >= 0 ? 'a tu favor' : 'estás pagando más de lo que cobras', netoReal >= 0 ? C.in : C.out),
      kpi('Cobertura', tOut > 0 ? `${Math.round((tIn / tOut) * 100)}%` : '—', 'ingresos ÷ egresos del periodo', C.neto),
    ]));
    const png = (id, nombre) => el('button', { type: 'button', class: 'png no-print', onclick: () => { const a = document.createElement('a'); a.href = charts[id].toBase64Image('image/png', 1); a.download = `${nombre}.png`; a.click(); } }, '⬇ PNG');
    const card = (id, titulo, sub, extra = '') => el('div', { class: `rx-card ${extra}` }, [png(id, id), el('h4', {}, titulo), el('div', { class: 'sub' }, sub), el('div', { class: 'cv' }, [el('canvas', { id })])]);
    cuerpo.append(
      el('div', { class: 'rx-grid' }, [card('gx-meses', 'Por mes: cobrado y por cobrar vs pagado y por pagar', 'Barras apiladas: lo fuerte = ya movido, lo claro = pendiente', 'ancho')]),
      el('div', { class: 'rx-grid' }, [
        card('gx-neto', 'Neto acumulado', 'Cobrado − pagado, mes a mes'),
        card('gx-inmueble', 'Por inmueble', 'Importe de ingresos vs egresos'),
        card('gx-in', 'Composición de ingresos', 'Por categoría'),
        card('gx-out', 'Composición de egresos', 'Por categoría'),
      ]),
    );
    const etq = meses.map(nombreMes);
    const opt = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${formatCurrency(c.parsed.y ?? c.parsed.x ?? c.parsed)}` } } } };
    dibujar('gx-meses', { type: 'bar', data: { labels: etq, datasets: [
      { label: 'Cobrado', data: inPag, backgroundColor: C.in, stack: 'in', borderRadius: 4 }, { label: 'Por cobrar', data: inPend, backgroundColor: C.inClaro, stack: 'in', borderRadius: 4 },
      { label: 'Pagado', data: outPag, backgroundColor: C.out, stack: 'out', borderRadius: 4 }, { label: 'Por pagar', data: outPend, backgroundColor: C.outClaro, stack: 'out', borderRadius: 4 },
    ] }, options: { ...opt, scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { callback: (v) => `S/ ${v}` } } } } });
    let acum = 0; const neto = inPag.map((v, i) => { acum = r2(acum + v - outPag[i]); return acum; });
    dibujar('gx-neto', { type: 'line', data: { labels: etq, datasets: [{ label: 'Neto acumulado', data: neto, borderColor: C.neto, backgroundColor: 'rgba(29,78,216,.12)', fill: true, tension: 0.3, pointRadius: 3 }] }, options: { ...opt, plugins: { ...opt.plugins, legend: { display: false } }, scales: { y: { ticks: { callback: (v) => `S/ ${v}` } } } } });
    const props = d.props.filter((p) => !f.propiedad || p.id === f.propiedad);
    const sinProp = [...ins, ...outs].some((x) => !x.propId);
    const porProp = [...props.map((p) => [p.id, p.nombre_referencial]), ...(sinProp ? [[null, 'Sin inmueble']] : [])];
    dibujar('gx-inmueble', { type: 'bar', data: { labels: porProp.map((p) => p[1]), datasets: [
      { label: 'Ingresos', data: porProp.map(([id]) => S(ins.filter((x) => (x.propId ?? null) === id).map((x) => x.importe))), backgroundColor: C.in, borderRadius: 4 },
      { label: 'Egresos', data: porProp.map(([id]) => S(outs.filter((x) => (x.propId ?? null) === id).map((x) => x.importe))), backgroundColor: C.out, borderRadius: 4 },
    ] }, options: { ...opt, indexAxis: 'y', scales: { x: { ticks: { callback: (v) => `S/ ${v}` } } } } });
    const torta = (arr, id) => { const m = new Map(); arr.forEach((x) => m.set(x.cat, r2((m.get(x.cat) ?? 0) + x.importe))); const e = [...m.entries()].sort((a, b) => b[1] - a[1]);
      dibujar(id, { type: 'doughnut', data: { labels: e.map((x) => x[0]), datasets: [{ data: e.map((x) => x[1]), backgroundColor: PALETA, borderWidth: 2, borderColor: '#fff' }] }, options: { responsive: true, maintainAspectRatio: false, cutout: '58%', plugins: { legend: { position: 'right' }, tooltip: { callbacks: { label: (c) => `${c.label}: ${formatCurrency(c.parsed)}` } } } } }); };
    torta(ins, 'gx-in'); torta(outs, 'gx-out');

    // Tabla resumen mensual (descargable)
    const filas = meses.map((m, i) => ({ m, i })).filter(({ i }) => inImp[i] || outImp[i]).map(({ m, i }) => {
      const n = r2(inPag[i] - outPag[i]);
      return el('tr', {}, [el('td', {}, nombreMes(m)), el('td', { style: 'text-align:right;' }, formatCurrency(inImp[i])), el('td', { style: 'text-align:right;' }, formatCurrency(inPag[i])), el('td', { style: 'text-align:right;' }, formatCurrency(outImp[i])), el('td', { style: 'text-align:right;' }, formatCurrency(outPag[i])), el('td', { style: 'text-align:right;', class: n >= 0 ? 'rx-pos' : 'rx-neg' }, formatCurrency(n))]);
    });
    filas.push(el('tr', { class: 'reporte-total-row' }, [el('td', {}, 'TOTAL'), el('td', { style: 'text-align:right;' }, formatCurrency(tIn)), el('td', { style: 'text-align:right;' }, formatCurrency(tInPag)), el('td', { style: 'text-align:right;' }, formatCurrency(tOut)), el('td', { style: 'text-align:right;' }, formatCurrency(tOutPag)), el('td', { style: 'text-align:right;' }, formatCurrency(netoReal))]));
    const th = (t, r) => el('th', { style: r ? 'text-align:right;' : '' }, t);
    cuerpo.append(el('div', { id: 'reporte-graficos-resultado' }, [el('div', { class: 'card reporte-imprimible' }, [
      el('div', { style: 'margin-bottom:10px;' }, [el('div', { style: 'font-size:18px; font-weight:800;' }, 'Resumen mensual'), el('div', { style: 'color:var(--gray-500);' }, `${comp.label} · ${f.anio === 'todo' ? 'Todo lo ingresado' : `Año ${f.anio}`} · ${f.propiedad ? d.nombreProp.get(f.propiedad) : 'Todos los inmuebles'}`)]),
      el('div', { class: 'table-wrap' }, [el('table', { class: 'data-table reporte-tabla' }, [el('thead', {}, [el('tr', {}, [th('Mes'), th(`${comp.tIn.split(' (')[0]} (importe)`, 1), th('Cobrado', 1), th(`${comp.tOut.split(' (')[0]} (importe)`, 1), th('Pagado', 1), th('Neto real', 1)])]), el('tbody', {}, filas)])]),
    ])]));
    if (f.comp === 'alq') cuerpo.append(seccionAlqTrib(d, f));
    cuerpo.append(el('div', { class: 'rx-nota' }, 'Los meses se cuentan por vencimiento de la cuota o periodo del recibo. Tributos: por fecha de vencimiento (o inicio del periodo si no tiene). Los préstamos solo entran en "Todo".'));
    const dlg = qs('#btn-imprimir-reporte-graficos'); if (dlg) dlg.style.display = 'inline-flex';
  };
  render();
}

/* ===== Detalle por inmueble (solo cuando la comparación es "Alquiler vs Tributos") ===== */
function seccionAlqTrib(d, f) {
  const enAnio = (mes) => f.anio === 'todo' || mes.startsWith(f.anio);
  const alq = d.reg.filter((x) => x.grupo === 'alquiler' && enAnio(x.mes));
  const trib = d.trib.filter((t) => enAnio(t.mes) && (!f.estadoTrib || t.estado === f.estadoTrib));
  const props = d.props.filter((p) => !f.propiedad || p.id === f.propiedad);
  const S = (a2, k) => r2(a2.reduce((s, x) => s + x[k], 0));
  const filasProp = props.map((p) => {
    const a2 = alq.filter((x) => x.propId === p.id); const t = trib.filter((x) => x.propId === p.id);
    const aImp = S(a2, 'importe'), aCob = S(a2, 'pagado'), tImp = S(t, 'importe'), tPag = S(t, 'pagado');
    return { p, aImp, aCob, tImp, tPag, tPend: r2(tImp - tPag), neto: r2(aCob - tPag), pct: aCob > 0 ? Math.round((tImp / aCob) * 100) : null };
  }).filter((x) => x.aImp || x.tImp);
  const T = (k) => r2(filasProp.reduce((s, x) => s + x[k], 0));
  const th = (t, r) => el('th', { style: r ? 'text-align:right;' : '' }, t);
  const td = (v, st = '') => el('td', { style: `text-align:right; ${st}` }, v);
  const filas = filasProp.map((x) => el('tr', {}, [el('td', {}, el('strong', {}, x.p.nombre_referencial)), td(formatCurrency(x.aImp)), td(formatCurrency(x.aCob), 'font-weight:700;'), td(formatCurrency(x.tImp)), td(formatCurrency(x.tPag)), td(formatCurrency(x.tPend), x.tPend > 0.01 ? 'color:var(--color-danger);font-weight:700;' : ''), td(formatCurrency(x.neto), 'font-weight:700;'), td(x.pct === null ? '—' : `${x.pct}%`)]));
  filas.push(el('tr', { class: 'reporte-total-row' }, [el('td', {}, 'TOTAL'), td(formatCurrency(T('aImp'))), td(formatCurrency(T('aCob'))), td(formatCurrency(T('tImp'))), td(formatCurrency(T('tPag'))), td(formatCurrency(T('tPend'))), td(formatCurrency(T('neto'))), td(T('aCob') > 0 ? `${Math.round((T('tImp') / T('aCob')) * 100)}%` : '—')]));
  const detalle = trib.filter((t) => !f.propiedad || t.propId === f.propiedad).sort((a2, b2) => (a2.propId === b2.propId ? (a2.venc ?? a2.mes).localeCompare(b2.venc ?? b2.mes) : (d.nombreProp.get(a2.propId) ?? '').localeCompare(d.nombreProp.get(b2.propId) ?? '')));
  const filasDet = detalle.map((t) => el('tr', {}, [el('td', {}, d.nombreProp.get(t.propId) ?? '—'), el('td', {}, `${t.tipo ?? ''}${t.seccion ? ` · ${t.seccion}` : ''}${t.pu ? ` (${t.pu})` : ''}`), el('td', {}, t.periodo), el('td', {}, dmy(t.venc)), td(formatCurrency(t.importe), 'font-weight:700;'), el('td', {}, [el('span', { class: `rx-pill ${t.estado === 'pagado' ? 'ok' : (t.venc && t.venc < hoyISO() ? 'bad' : 'warn')}` }, t.estado === 'pagado' ? `Pagado ${dmy(t.fechaPago)}` : (t.venc && t.venc < hoyISO() ? 'Vencido' : 'Pendiente'))])]));
  return el('div', {}, [
    el('div', { class: 'card', style: 'margin-bottom:16px;' }, [
      el('div', { style: 'font-size:16px; font-weight:800; margin-bottom:8px;' }, 'Por inmueble: alquiler vs tributos'),
      filasProp.length ? el('div', { class: 'table-wrap' }, [el('table', { class: 'data-table reporte-tabla' }, [el('thead', {}, [el('tr', {}, [th('Inmueble'), th('Alquiler facturado', 1), th('Alquiler cobrado', 1), th('Tributos', 1), th('Tributos pagados', 1), th('Tributos pendientes', 1), th('Neto', 1), th('Tributos / alquiler', 1)])]), el('tbody', {}, filas)])]) : el('p', { class: 'subtitle' }, 'Sin datos para estos filtros.'),
    ]),
    el('div', { class: 'card', style: 'margin-bottom:16px;' }, [
      el('div', { style: 'font-size:16px; font-weight:800; margin-bottom:8px;' }, `Detalle de tributos (${detalle.length})`),
      detalle.length ? el('div', { class: 'table-wrap' }, [el('table', { class: 'data-table' }, [el('thead', {}, [el('tr', {}, [th('Inmueble'), th('Tributo / sección'), th('Periodo'), th('Vence'), th('Monto', 1), th('Estado')])]), el('tbody', {}, filasDet)])]) : el('p', { class: 'subtitle' }, 'Aún no hay tributos registrados. Se registran en Gastos y Mantenimiento → Tributos municipales.'),
    ]),
  ]);
}

/* ================================ arranque ================================ */
export function initReportesExtra({ bindDescarga, getColorAcento }) {
  ctx = { bindDescarga, getColorAcento };
  inyectarEstilos();
  // Carga perezosa: cada pestaña se arma la primera vez que se abre.
  const hechos = new Set();
  const iniciar = { prestamos: initPrestamos, graficos: initGraficos, vigentes: initVigentes };
  document.querySelectorAll('.tab-btn[data-tab]').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.tab;
    if (iniciar[t] && !hechos.has(t)) { hechos.add(t); iniciar[t]().catch((err) => { console.error(err); showToast('No se pudo cargar esta pestaña.', 'error'); }); }
  }));
}
