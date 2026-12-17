/**
 * control-recibos.js — Pestaña "Control de recibos" de Servicios.
 *  1) Calendario de vencimientos + gestión de pagos de TODOS los recibos generales
 *     (luz, agua y servicios internos: wifi, telefonía…). Lo primordial.
 *  2) Diferencia por cuenta y periodo: monto del recibo vs lo facturado y cobrado a inquilinos.
 *  3) Servicios internos (no se cobran): plan/contrato opcional y "generar recibos esperados del mes".
 * Lo opcional (plan, recibos esperados) nunca bloquea lo primordial: si el SQL 35 no está
 * corrido, el calendario y los pagos siguen funcionando.
 */
import { supabase } from './supabase-client.js';
import {
  listRecibosGenerales, updateReciboGeneral, createReciboGeneral,
  listCuentasServicio, updateCuentaServicio, listTiposServicio, uploadArchivo, getSignedUrl } from './supabase-data.js';
import { qs, el, formatCurrency, formatDate, showToast, setLoading } from './utils.js';

const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const periodoHoy = () => hoyISO().slice(0, 7);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let recibos = [];
let cuentas = [];
let tipos = [];
let facturado = new Map(); // clave -> { facturado, cobrado }
let periodoSel = periodoHoy();
let periodoCob = periodoHoy();   // la cobertura tiene su propio mes: vive en otra pestaña
let enlazado = false;
let enlazadoCob = false;
// Filtros de las dos tablas (se conservan al cambiar de mes o repintar).
// `venc.mes` arranca en el mes actual: el calendario responde "qué me vence
// este mes". Al limpiar los filtros queda vacío y entonces sí se ven todos los
// meses, que es como se revisa el arrastre de vencidos.
const filtros = { venc: { mes: periodoHoy(), estado: '', servicio: '', propiedad: '', q: '' }, cob: { propiedad: '', servicio: '', cobertura: '', q: '' } };

// Barra de filtros: campos = [{ k, label, tipo:'select'|'text'|'month', opciones?:[[valor, texto]] }]
function barraFiltros(grupo, campos) {
  const f = filtros[grupo];
  const repintar = grupo === 'cob' ? pintarCobertura : pintar;   // cada tabla vive en su propia pestaña
  const barra = el('div', { class: 'ctrl-filtros' });
  campos.forEach((c) => {
    const id = `flt-${grupo}-${c.k}`;
    let input;
    if (c.tipo === 'text') {
      input = el('input', { type: 'search', id, placeholder: c.label, value: f[c.k] });
      let t; input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { f[c.k] = input.value; repintar(id); }, 250); });
    } else if (c.tipo === 'month') {
      input = el('input', { type: 'month', id, value: f[c.k], style: 'max-width:150px;' });
      input.addEventListener('change', () => { f[c.k] = input.value; repintar(); });
    } else {
      input = el('select', { id }, c.opciones.map(([v, txt]) => el('option', { value: v }, txt)));
      input.value = f[c.k];
      input.addEventListener('change', () => { f[c.k] = input.value; repintar(); });
    }
    barra.append(el('label', { class: 'ctrl-flt' }, [el('span', {}, c.label), input]));
  });
  const n = Object.values(f).filter(Boolean).length;
  if (n) barra.append(el('button', { type: 'button', class: 'btn btn-tertiary btn-sm', onclick: () => { Object.keys(f).forEach((k) => { f[k] = ''; }); repintar(); } }, `✕ Limpiar filtros (${n})`));
  return barra;
}
const opcionesPropiedad = () => [['', 'Todos los inmuebles'], ...[...new Map(recibos.map((r) => [r.propiedad_id, r.propiedad?.nombre_referencial ?? '—'])).entries()].sort((a, b) => a[1].localeCompare(b[1]))];
const opcionesServicio = (soloCobrables) => [['', 'Todos los servicios'], ...[...new Map(recibos.filter((r) => !soloCobrables || !esInterno(r.tipo_servicio_id)).map((r) => [r.tipo_servicio_id, r.tipo_servicio?.nombre ?? '—'])).entries()].sort((a, b) => a[1].localeCompare(b[1]))];

function diasPara(fecha) {
  if (!fecha) return null;
  const [y, m, d] = fecha.split('-').map(Number);
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, m - 1, d) - hoy) / 86400000);
}
const esInterno = (tipoId) => tipos.find((t) => t.id === tipoId)?.prorrateable_por_consumo === false;
const claveRecibo = (r) => `${r.propiedad_id}|${r.tipo_servicio_id}|${r.periodo}|${r.cuenta_servicio_id ?? ''}`;

/* ---------------------------- Carga de datos ---------------------------- */
async function cargarFacturado() {
  facturado = new Map();
  const { data, error } = await supabase
    .from('calculo_servicios_detalle')
    .select('monto_calculado, cuota:cuota_id(monto, estado, pagos(monto, estado)), calculo:calculo_periodo_id(propiedad_id, tipo_servicio_id, periodo), lectura:lectura_id(medidor:medidor_id(cuenta_servicio_id)), seccion:seccion_id(nombre), contrato_alquiler:contrato_alquiler_id(inquilino:inquilino_id(nombre))');
  if (error) throw error;
  // recibos por (prop,tipo,periodo) para asignar las filas sin cuenta (tarifa fija) cuando hay un único recibo
  const porGrupo = new Map();
  recibos.forEach((r) => { const k = `${r.propiedad_id}|${r.tipo_servicio_id}|${r.periodo}`; porGrupo.set(k, [...(porGrupo.get(k) ?? []), r]); });
  (data ?? []).forEach((d) => {
    const c = d.calculo; if (!c) return;
    const grupo = `${c.propiedad_id}|${c.tipo_servicio_id}|${c.periodo}`;
    let cuenta = d.lectura?.medidor?.cuenta_servicio_id ?? '';
    if (!cuenta) { const lista = porGrupo.get(grupo) ?? []; if (lista.length === 1) cuenta = lista[0].cuenta_servicio_id ?? ''; }
    const key = `${grupo}|${cuenta}`;
    const acc = facturado.get(key) ?? { facturado: 0, cobrado: 0, filas: [] };
    if (d.cuota?.estado !== 'anulada') {
      const cobradoFila = (d.cuota?.pagos ?? []).filter((p) => p.estado !== 'anulado').reduce((s, p) => s + Number(p.monto), 0);
      acc.facturado += Number(d.monto_calculado) || 0;
      acc.cobrado += cobradoFila;
      acc.filas.push({ inquilino: d.contrato_alquiler?.inquilino?.nombre ?? '—', seccion: d.seccion?.nombre ?? '—', importe: Number(d.monto_calculado) || 0, cobrado: cobradoFila });
    }
    facturado.set(key, acc);
  });
}

async function cargar() {
  [recibos, cuentas, tipos] = await Promise.all([listRecibosGenerales(), listCuentasServicio(), listTiposServicio()]);
  try { await cargarFacturado(); } catch (err) { console.error(err); facturado = new Map(); }
}

/* ------------------------------ Render principal ------------------------------ */
export async function renderControl() {
  const cont = qs('#control-contenido');
  if (!cont) return;
  if (!enlazado) {
    enlazado = true;
    const inp = qs('#control-periodo');
    inp.value = periodoSel;
    inp.addEventListener('change', () => { periodoSel = inp.value || periodoHoy(); pintar(); });
    qs('#btn-generar-esperados')?.addEventListener('click', generarEsperados);
  }
  cont.innerHTML = '<div class="skeleton" style="height:80px;"></div>';
  try { await cargar(); pintar(); } catch (err) { console.error(err); cont.innerHTML = '<p class="subtitle">No se pudo cargar el control de recibos.</p>'; }
}

function chipVenc(r) {
  if (r.estado_pago === 'pagado') return '<span class="badge badge-pagada">Pagado</span>';
  const d = diasPara(r.fecha_vencimiento_recibo);
  if (d === null) return '<span class="badge badge-pendiente">Sin fecha</span>';
  if (d < 0) return `<span class="badge badge-vencida">Vencido hace ${-d} d</span>`;
  if (d === 0) return '<span class="badge badge-vencida">Vence hoy</span>';
  if (d <= 7) return `<span class="badge badge-parcial">Vence en ${d} d</span>`;
  return `<span class="badge badge-pendiente">En ${d} d</span>`;
}

function nombreCuenta(r) {
  const c = r.cuenta_servicio;
  return c ? ` · ${c.nombre || c.codigo}` : '';
}

function pintar(focoId) {
  const cont = qs('#control-contenido');
  cont.innerHTML = '';
  const pend = recibos.filter((r) => r.estado_pago !== 'pagado');
  const vencidos = pend.filter((r) => (diasPara(r.fecha_vencimiento_recibo) ?? 1) < 0);
  const proximos = pend.filter((r) => { const d = diasPara(r.fecha_vencimiento_recibo); return d !== null && d >= 0 && d <= 7; });
  const sum = (a) => a.reduce((s, r) => s + Number(r.monto_total_recibo || 0), 0);

  cont.append(el('div', { class: 'ctrl-cards' }, [
    tarjeta('Vencidos', vencidos.length, formatCurrency(sum(vencidos)), 'danger'),
    tarjeta('Vencen en 7 días', proximos.length, formatCurrency(sum(proximos)), 'warn'),
    tarjeta('Pendientes de pago', pend.length, formatCurrency(sum(pend)), ''),
  ]));

  /* 1) Calendario de vencimientos */
  cont.append(el('h3', { class: 'ctrl-h' }, '📅 Calendario de vencimientos y pagos'));
  const fv = filtros.venc;
  cont.append(barraFiltros('venc', [
    { k: 'mes', label: 'Mes de vencimiento', tipo: 'month' },
    { k: 'estado', label: 'Estado', tipo: 'select', opciones: [['', 'Pendientes (todos)'], ['vencidos', 'Vencidos'], ['7d', 'Vencen en 7 días'], ['30d', 'Vencen en 30 días'], ['sinfecha', 'Sin fecha'], ['pagados', 'Ya pagados']] },
    { k: 'propiedad', label: 'Inmueble', tipo: 'select', opciones: opcionesPropiedad() },
    { k: 'servicio', label: 'Servicio', tipo: 'select', opciones: opcionesServicio(false) },
    { k: 'q', label: 'Buscar cuenta, servicio…', tipo: 'text' },
  ]));
  const base = fv.estado === 'pagados' ? recibos.filter((r) => r.estado_pago === 'pagado') : pend;
  const enRango = (r) => {
    const d = diasPara(r.fecha_vencimiento_recibo);
    if (fv.estado === 'vencidos') return d !== null && d < 0;
    if (fv.estado === '7d') return d !== null && d >= 0 && d <= 7;
    if (fv.estado === '30d') return d !== null && d >= 0 && d <= 30;
    if (fv.estado === 'sinfecha') return d === null;
    return true;
  };
  const qv = fv.q.trim().toLowerCase();
  const delMesVenc = (r) => !fv.mes || String(r.fecha_vencimiento_recibo ?? '').slice(0, 7) === fv.mes;
  const filasPend = base.filter((r) => enRango(r) && delMesVenc(r) && (!fv.propiedad || r.propiedad_id === fv.propiedad) && (!fv.servicio || r.tipo_servicio_id === fv.servicio)
    && (!qv || `${r.tipo_servicio?.nombre} ${r.propiedad?.nombre_referencial} ${r.cuenta_servicio?.nombre ?? ''} ${r.cuenta_servicio?.codigo ?? ''} ${r.nro_suministro ?? ''} ${r.periodo}`.toLowerCase().includes(qv)))
    .sort((a, b) => (a.fecha_vencimiento_recibo ?? '9999').localeCompare(b.fecha_vencimiento_recibo ?? '9999'));
  const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const rango = (r) => (r.fecha_inicio_consumo && r.fecha_fin_consumo ? `${dm(r.fecha_inicio_consumo)} → ${dm(r.fecha_fin_consumo)}` : r.periodo);
  cont.append(tabla(['Vence', 'Servicio', 'Propiedad', 'Consumo', 'N° recibo', 'Suministro', 'Monto', 'Estado', ''],
    filasPend.map((r) => [
      formatDate(r.fecha_vencimiento_recibo),
      `${esc(r.tipo_servicio?.nombre)}${esc(nombreCuenta(r))}${esInterno(r.tipo_servicio_id) ? ' <span class="ctrl-tag">interno</span>' : ''}`,
      esc(r.propiedad?.nombre_referencial), rango(r), esc(r.nro_recibo || '—'), esc(r.nro_suministro || '—'), formatCurrency(r.monto_total_recibo), chipVenc(r),
      botonPagar(r),
    ]), Object.values(fv).some(Boolean) ? 'Ningún recibo coincide con los filtros. Limpia los filtros para ver todos los meses.' : 'No hay recibos pendientes. 🎉'));
  if (filasPend.length) {
    const tot = r2(filasPend.reduce((a, r) => a + Number(r.monto_total_recibo || 0), 0));
    cont.append(el('div', { class: 'ctrl-resumen' }, `${filasPend.length} recibo(s) · total ${formatCurrency(tot)}`));
  }

  /* 3) Servicios internos */
  cont.append(el('h3', { class: 'ctrl-h' }, '🏢 Servicios internos (no se cobran a inquilinos)'));
  const internas = cuentas.filter((c) => esInterno(c.tipo_servicio_id) && c.activo !== false);
  const filasInt = internas.map((c) => {
    const rp = recibos.find((r) => r.cuenta_servicio_id === c.id && r.periodo === periodoSel);
    return [esc(c.tipo_servicio?.nombre), esc(c.propiedad?.nombre_referencial), esc(c.nombre || c.codigo),
      esc([c.proveedor, c.plan].filter(Boolean).join(' · ') || '—'),
      c.monto_esperado != null ? formatCurrency(c.monto_esperado) : '—',
      c.dia_vencimiento ? `día ${c.dia_vencimiento}` : '—',
      rp ? chipVenc(rp) : '<span class="badge badge-pendiente">Sin recibo</span>',
      botonPlan(c)];
  });
  cont.append(tabla(['Servicio', 'Propiedad', 'Cuenta', 'Proveedor / plan', 'Monto esperado', 'Vence', `Recibo ${periodoSel}`, ''], filasInt,
    'No hay servicios internos. Crea la cuenta en la pestaña "Cuentas de servicio" (servicio Internet / WiFi, Telefonía…).'));
  if (focoId) { const inp = document.getElementById(focoId); if (inp) { inp.focus(); const n = inp.value.length; try { inp.setSelectionRange(n, n); } catch { /* search no admite selección */ } } }
}

function tarjeta(titulo, n, monto, tono) {
  return el('div', { class: `ctrl-card ${tono}` }, [el('div', { class: 'ctrl-n' }, String(n)), el('div', { class: 'ctrl-t' }, titulo), el('div', { class: 'ctrl-m' }, monto)]);
}

// Las celdas son HTML; los botones se insertan como marcadores y se enlazan tras construir la tabla.
const regBotones = new Map();
let seq = 0;
function botonPagar(r) {
  if (r.estado_pago === 'pagado') return '';
  const id = `b${(seq += 1)}`; regBotones.set(id, () => abrirPago(r));
  return `<button class="btn btn-primary btn-sm" type="button" data-ctrl="${id}" data-admin-only>💳 Registrar pago</button>`;
}
function botonPlan(c) {
  const id = `b${(seq += 1)}`; regBotones.set(id, () => abrirPlan(c));
  return `<button class="btn btn-tertiary btn-sm" type="button" data-ctrl="${id}" data-admin-only>✏️ Plan</button>`;
}

function tabla(cols, filas, vacio) {
  const wrap = el('div', { class: 'table-wrap' });
  if (!filas.length) { wrap.append(el('div', { class: 'empty-state' }, [el('p', {}, vacio)])); return wrap; }
  wrap.innerHTML = `<table class="data-table"><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${
    filas.map((f) => `<tr>${f.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  wrap.querySelectorAll('[data-ctrl]').forEach((b) => b.addEventListener('click', () => regBotones.get(b.dataset.ctrl)?.()));
  return wrap;
}

/* ------------------------------ Modales dinámicos ------------------------------ */
function modal(titulo, cuerpo, onGuardar, etiqueta = 'Guardar') {
  const cerrar = () => overlay.remove();
  const btn = el('button', { class: 'btn btn-primary', type: 'button' }, etiqueta);
  btn.addEventListener('click', async () => {
    setLoading(btn, true);
    try { await onGuardar(); cerrar(); } catch (err) { console.error(err); showToast(err.message?.includes('column') ? 'Falta ejecutar el SQL 35 en Supabase.' : 'No se pudo guardar.', 'error', 6000); } finally { setLoading(btn, false); }
  });
  const overlay = el('div', { class: 'modal-overlay open', 'aria-hidden': 'false' }, [
    el('div', { class: 'modal', style: 'max-width:520px; width:96vw;' }, [
      el('div', { class: 'modal-header' }, [el('h3', {}, titulo), el('button', { class: 'modal-close', type: 'button', onclick: cerrar }, '×')]),
      el('div', { class: 'modal-body' }, cuerpo),
      el('div', { class: 'modal-footer' }, [el('button', { class: 'btn btn-tertiary', type: 'button', onclick: cerrar }, 'Cancelar'), btn]),
    ]),
  ]);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) cerrar(); });
  document.body.append(overlay);
}
const campo = (label, input) => el('div', { class: 'form-field', style: 'margin-bottom:10px;' }, [el('label', {}, label), input]);

function abrirPago(r) {
  const fecha = el('input', { type: 'date', value: hoyISO() });
  const monto = el('input', { type: 'number', step: '0.01', value: String(r.monto_total_recibo ?? '') });
  const medio = el('select', {}, ['Transferencia', 'Efectivo', 'Yape / Plin', 'Débito automático', 'Tarjeta', 'Otro'].map((m) => el('option', { value: m }, m)));
  const nop = el('input', { type: 'text', placeholder: 'N° de operación (opcional)' });
  // Sin `accept`: el voucher llega como foto, captura, PDF del banco o Excel del proveedor.
  const archivo = el('input', { type: 'file' });
  const aviso = el('div', { class: 'subtitle', style: 'margin-top:4px; font-size:12px;' }, '');
  archivo.addEventListener('change', () => {
    const a = archivo.files?.[0];
    aviso.textContent = a ? `${a.name} · ${(a.size / 1024 / 1024).toFixed(1)} MB` : '';
    if (a && a.size > MAX_ADJUNTO_MB * 1024 * 1024) { aviso.textContent = `${a.name} pesa más de ${MAX_ADJUNTO_MB} MB. Elige uno más liviano.`; }
  });
  const yaTiene = r.comprobante_url
    ? el('p', { class: 'subtitle', style: 'margin-bottom:8px; font-size:12px;' }, ['Ya tiene un comprobante adjunto. ', enlaceComprobante(r.comprobante_url), ' Si subes otro, lo reemplaza.'])
    : null;

  modal(`💳 Pago · ${r.tipo_servicio?.nombre ?? ''} ${r.periodo}`, [
    el('p', { class: 'subtitle', style: 'margin-bottom:10px;' }, `${r.propiedad?.nombre_referencial ?? ''}${nombreCuenta(r)} · Recibo ${formatCurrency(r.monto_total_recibo)}`),
    campo('Fecha de pago', fecha), campo('Monto pagado', monto), campo('Medio de pago', medio), campo('N° operación', nop),
    ...(yaTiene ? [yaTiene] : []),
    campo('Comprobante (foto, PDF, cualquier archivo)', el('div', {}, [archivo, aviso])),
  ], async () => {
    if (!fecha.value) throw new Error('Falta la fecha');
    const adj = archivo.files?.[0] ?? null;
    if (adj && adj.size > MAX_ADJUNTO_MB * 1024 * 1024) throw new Error(`El archivo supera los ${MAX_ADJUNTO_MB} MB.`);

    // El adjunto se sube antes de tocar la BD: si falla la subida, el recibo no
    // queda marcado como pagado apuntando a un archivo que no existe.
    let comprobante = r.comprobante_url ?? null;
    if (adj) comprobante = await uploadArchivo(adj, `recibos/${r.id}`);

    const base = { estado_pago: 'pagado', fecha_pago: fecha.value };
    const completo = { ...base, monto_pagado: Number(monto.value) || null, medio_pago: medio.value, n_operacion: nop.value.trim() || null, comprobante_url: comprobante };
    try { await updateReciboGeneral(r.id, completo); } catch (err) {
      // Si falta correr el SQL 35 o el 45, igual se marca como pagado (lo primordial no se bloquea).
      console.warn('Guardado reducido; ¿faltan los SQL 35/45?', err);
      await updateReciboGeneral(r.id, base);
      if (adj) showToast('El pago se guardó, pero el comprobante no: falta correr el SQL 45.', 'warning', 7000);
    }
    showToast('Pago registrado.', 'success');
    await renderControl();
  }, 'Marcar pagado');
}

const MAX_ADJUNTO_MB = 15;

// El bucket es privado: el enlace se firma al momento de hacer clic, así no se
// generan decenas de URLs firmadas cada vez que se repinta la tabla.
function enlaceComprobante(path) {
  const a = el('a', { href: '#', style: 'text-decoration:underline;' }, 'Ver');
  a.addEventListener('click', async (e) => {
    e.preventDefault();
    try { const url = await getSignedUrl(path); if (url) window.open(url, '_blank', 'noopener'); }
    catch (err) { console.error(err); showToast('No se pudo abrir el comprobante.', 'error'); }
  });
  return a;
}

function abrirPlan(c) {
  const f = {
    proveedor: el('input', { type: 'text', value: c.proveedor ?? '', placeholder: 'Claro, Movistar…' }),
    plan: el('input', { type: 'text', value: c.plan ?? '', placeholder: 'Fibra 300 Mbps' }),
    titular: el('input', { type: 'text', value: c.titular ?? '' }),
    nro_cliente: el('input', { type: 'text', value: c.nro_cliente ?? '', placeholder: 'Línea / suministro / contrato' }),
    monto_esperado: el('input', { type: 'number', step: '0.01', value: c.monto_esperado ?? '' }),
    dia_vencimiento: el('input', { type: 'number', min: '1', max: '31', value: c.dia_vencimiento ?? '' }),
    fecha_renovacion: el('input', { type: 'date', value: c.fecha_renovacion ?? '' }),
  };
  modal(`✏️ Plan · ${c.nombre || c.codigo}`, [
    campo('Proveedor', f.proveedor), campo('Plan', f.plan), campo('Titular', f.titular), campo('N° cliente / línea', f.nro_cliente),
    campo('Monto mensual esperado', f.monto_esperado), campo('Día de vencimiento (1-31)', f.dia_vencimiento), campo('Renovación del contrato', f.fecha_renovacion),
  ], async () => {
    await updateCuentaServicio(c.id, {
      proveedor: f.proveedor.value.trim() || null, plan: f.plan.value.trim() || null, titular: f.titular.value.trim() || null,
      nro_cliente: f.nro_cliente.value.trim() || null, monto_esperado: f.monto_esperado.value === '' ? null : Number(f.monto_esperado.value),
      dia_vencimiento: f.dia_vencimiento.value === '' ? null : Number(f.dia_vencimiento.value),
      fecha_renovacion: f.fecha_renovacion.value || null,
    });
    showToast('Plan guardado.', 'success');
    await renderControl();
  });
}

/* ---------------- Generar recibos esperados del mes (opcional) ---------------- */
async function generarEsperados() {
  const internas = cuentas.filter((c) => esInterno(c.tipo_servicio_id) && c.activo !== false && c.monto_esperado != null);
  const faltan = internas.filter((c) => !recibos.some((r) => r.cuenta_servicio_id === c.id && r.periodo === periodoSel));
  if (!faltan.length) { showToast('No hay recibos esperados por generar (¿cuentas internas con monto esperado?).', 'info', 5000); return; }
  const [y, m] = periodoSel.split('-').map(Number);
  const ultimo = new Date(y, m, 0).getDate();
  try {
    for (const c of faltan) {
      const dia = Math.min(c.dia_vencimiento || ultimo, ultimo);
      await createReciboGeneral({
        propiedad_id: c.propiedad_id, tipo_servicio_id: c.tipo_servicio_id, cuenta_servicio_id: c.id, periodo: periodoSel,
        monto_total_recibo: c.monto_esperado, fecha_vencimiento_recibo: `${periodoSel}-${String(dia).padStart(2, '0')}`,
        notas: 'Recibo esperado (generado del plan)',
      });
    }
    showToast(`${faltan.length} recibo(s) esperado(s) generado(s).`, 'success');
    await renderControl();
  } catch (err) { console.error(err); showToast('No se pudieron generar los recibos esperados.', 'error'); }
}

/* ============================= Pestaña "Cobertura" =============================
 * Vive en su propia pestaña porque responde otra pregunta que el calendario:
 * no "qué debo pagar" sino "lo que le cobré a los inquilinos alcanza para el
 * recibo, o estoy poniendo plata de mi bolsillo".
 * ============================================================================ */
export async function renderCobertura() {
  const cont = qs('#cobertura-contenido');
  if (!cont) return;
  if (!enlazadoCob) {
    enlazadoCob = true;
    const inp = qs('#cobertura-periodo');
    if (inp) { inp.value = periodoCob; inp.addEventListener('change', () => { periodoCob = inp.value || periodoHoy(); pintarCobertura(); }); }
  }
  cont.innerHTML = '<div class="skeleton" style="height:80px;"></div>';
  try { await cargar(); pintarCobertura(); } catch (err) { console.error(err); cont.innerHTML = '<p class="subtitle">No se pudo cargar la cobertura.</p>'; }
}

function pintarCobertura(focoId) {
  const cont = qs('#cobertura-contenido');
  if (!cont) return;
  cont.innerHTML = '';
  /* 2) Cobertura: ¿lo cobrado a inquilinos cubre el recibo? (totales + detalle por inquilino) */
  
  const fc = filtros.cob;
  cont.append(barraFiltros('cob', [
    { k: 'propiedad', label: 'Inmueble', tipo: 'select', opciones: opcionesPropiedad() },
    { k: 'servicio', label: 'Servicio', tipo: 'select', opciones: opcionesServicio(true) },
    { k: 'cobertura', label: 'Resultado', tipo: 'select', opciones: [['', 'Todos'], ['falta', 'Falta cubrir (lo asumes tú)'], ['exacto', 'Cubre exacto'], ['sobra', 'Cobrado de más'], ['sincalc', 'Aún sin calcular']] },
    { k: 'q', label: 'Buscar inquilino, sección…', tipo: 'text' },
  ]));
  const fDe = (r) => facturado.get(claveRecibo(r)) ?? { facturado: 0, cobrado: 0, filas: [] };
  const qc = fc.q.trim().toLowerCase();
  const delMes = recibos.filter((r) => r.periodo === periodoCob && !esInterno(r.tipo_servicio_id)).filter((r) => {
    if (fc.propiedad && r.propiedad_id !== fc.propiedad) return false;
    if (fc.servicio && r.tipo_servicio_id !== fc.servicio) return false;
    const f = fDe(r); const dif = r2(Number(r.monto_total_recibo) - f.facturado);
    if (fc.cobertura === 'sincalc' && f.filas.length) return false;
    if (fc.cobertura === 'falta' && !(f.filas.length && dif > 0.01)) return false;
    if (fc.cobertura === 'sobra' && !(f.filas.length && dif < -0.01)) return false;
    if (fc.cobertura === 'exacto' && !(f.filas.length && Math.abs(dif) <= 0.01)) return false;
    if (qc && !`${r.propiedad?.nombre_referencial} ${r.tipo_servicio?.nombre} ${nombreCuenta(r)} ${f.filas.map((x) => `${x.inquilino} ${x.seccion}`).join(' ')}`.toLowerCase().includes(qc)) return false;
    return true;
  });
  const totRec = r2(delMes.reduce((s, r) => s + Number(r.monto_total_recibo || 0), 0));
  const totFac = r2(delMes.reduce((s, r) => s + fDe(r).facturado, 0));
  const totCob = r2(delMes.reduce((s, r) => s + fDe(r).cobrado, 0));
  const totDif = r2(totRec - totFac);
  if (delMes.length) {
    cont.append(el('div', { class: 'ctrl-cards' }, [
      tarjeta('Pagas en recibos', delMes.length, formatCurrency(totRec), ''),
      tarjeta('Facturado a inquilinos', '', formatCurrency(totFac), totFac >= totRec - 0.01 ? '' : 'warn'),
      tarjeta(totDif > 0.01 ? 'Falta cubrir (lo asumes tú)' : (totDif < -0.01 ? 'Cobrado de más' : 'Cubre exacto'), totRec > 0 ? `${Math.round((totFac / totRec) * 100)}%` : '—', formatCurrency(Math.abs(totDif)), totDif > 0.01 ? 'danger' : ''),
      tarjeta('Ya cobrado', '', formatCurrency(totCob), ''),
    ]));
  }
  const filasCob = [];
  delMes.forEach((r) => {
    const f = fDe(r);
    const dif = r2(Number(r.monto_total_recibo) - f.facturado);
    const clase = dif > 0.01 ? 'ctrl-neg' : (dif < -0.01 ? 'ctrl-pos' : '');
    filasCob.push([`<b>${esc(r.propiedad?.nombre_referencial)}</b>`, `<b>${esc(r.tipo_servicio?.nombre)}${esc(nombreCuenta(r))}</b>`,
      `<b>${formatCurrency(r.monto_total_recibo)}</b>`, f.filas.length ? `<b>${formatCurrency(f.facturado)}</b>` : '—',
      `<span class="${clase}" title="Recibo − facturado. Positivo: lo asume el propietario; negativo: se cobró de más"><b>${f.filas.length ? formatCurrency(dif) : '—'}</b></span>`,
      formatCurrency(f.cobrado), formatCurrency(r2(f.facturado - f.cobrado)), chipVenc(r)]);
    f.filas.sort((a, b) => a.inquilino.localeCompare(b.inquilino)).forEach((x) => {
      filasCob.push([`<span style="color:var(--gray-500);">&nbsp;&nbsp;↳ ${esc(x.inquilino)}</span>`, `<span style="color:var(--gray-500);">${esc(x.seccion)}</span>`, '', `<span style="color:var(--gray-600);">${formatCurrency(x.importe)}</span>`, '', `<span style="color:var(--gray-600);">${formatCurrency(x.cobrado)}</span>`, `<span style="color:var(--gray-600);">${formatCurrency(r2(x.importe - x.cobrado))}</span>`, '']);
    });
  });
  cont.append(tabla(['Propiedad / inquilino', 'Servicio / sección', 'Recibo', 'Facturado a inquilinos', 'Diferencia', 'Cobrado', 'Por cobrar', 'Pago del recibo'],
    filasCob, Object.values(fc).some(Boolean) ? 'Ningún recibo coincide con los filtros.' : 'No hay recibos de luz/agua registrados en este periodo.'));
  if (focoId) { const inp = document.getElementById(focoId); if (inp) { inp.focus(); const n = inp.value.length; try { inp.setSelectionRange(n, n); } catch { /* search no admite selección */ } } }
}
