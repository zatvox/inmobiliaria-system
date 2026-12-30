/**
 * servicios.js — Módulo Cálculo de Servicios (Fase 3): medidores, lecturas
 * mensuales, recibos generales y el "runner" de cálculo que genera las
 * cuotas de cobranza por servicio (RPC calcular_periodo_servicio en el
 * servidor — toda la lógica de dinero vive ahí, no en el navegador).
 */
import { initShell } from './main.js';
import {
  listPropiedades, listSeccionesPorPropiedad, listTiposServicio,
  listMedidores, createMedidor, updateMedidor, deleteMedidor, guardarRepartoMedidor,
  listLecturas, getUltimaLectura, createLectura, updateLectura, deleteLectura,
  listRecibosGenerales, createReciboGeneral, updateReciboGeneral, deleteReciboGeneral,
  listCuentasServicio, createCuentaServicio, updateCuentaServicio, deleteCuentaServicio, listContratosAlquiler,
  listCalculosPeriodo, calcularPeriodoServicio, generarCobranzasServicio,
  listDetalleCalculoPorPeriodo, listDetalleCalculoConLecturas, uploadArchivo, getSignedUrl,
  deshacerCalculoServicio, getConfiguracionSistema, listContratosVigentesConServiciosFijos,
} from './supabase-data.js';
import { qs, qsa, el, formatCurrency, formatDate, formatNumber, badgeHtml, showToast, openModal, closeModal, validateForm, setLoading, confirmAction } from './utils.js';
import { renderControl, renderCobertura } from './control-recibos.js';
import { agruparDetalleParaCuadro, buildCuadroConsumoEl, descargarCuadroComoImagen, getColorLineasTabla } from './cuadro-consumo.js';

let activeTab = 'medidores';
let propiedadesCache = [];
let tiposServicioCache = [];
let cuentasCache = [];
let configuracionCache = null;
let vistaRecibos = 'cuadro'; // 'lista' | 'cuadro'
let reciboVentanaFin = ''; // último mes (YYYY-MM) visible en el cuadro de recibos
let vistaLecturas = 'cuadro'; // 'lista' | 'cuadro' — por defecto cuadro (más rápido de leer)
let lecturaPropiedadPreseleccionada = false;

// La primera vez que se entra a "Lecturas del mes" se preselecciona el
// inmueble de Santa Rosa de Lima (el que más se revisa a diario) para no
// obligar a elegirlo cada vez — pero solo una vez por sesión y solo si el
// usuario no había elegido ya otra cosa, para no pisarle la selección.
function preseleccionarPropiedadLecturas() {
  if (lecturaPropiedadPreseleccionada) return;
  lecturaPropiedadPreseleccionada = true;
  const sel = qs('#filtro-lectura-propiedad');
  if (!sel || sel.value) return;
  const propDefault = propiedadesCache.find((p) => (p.nombre_referencial || '').toLowerCase().includes('santa rosa de lima'));
  if (propDefault) sel.value = propDefault.id;
}

// 'YYYY-MM' → mes anterior ('2026-01' → '2025-12').
function periodoAnterior(periodo) {
  const [y, m] = periodo.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function periodoActual() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Se pide una sola vez por sesión — si falla (ej. tabla recién creada y
// todavía sin permisos), no bloquea el cálculo: simplemente no hay
// fallback de precio y el campo queda en 0 para que el usuario lo llene.
async function getConfiguracionCacheada() {
  if (configuracionCache) return configuracionCache;
  try {
    configuracionCache = await getConfiguracionSistema();
  } catch (err) {
    console.error(err);
    configuracionCache = {};
  }
  return configuracionCache;
}

async function main() {
  const profile = await initShell('servicios');
  if (!profile) return;

  [propiedadesCache, tiposServicioCache] = await Promise.all([listPropiedades(), listTiposServicio()]);
  fillPropiedadSelects();
  fillTipoServicioSelects();
  fillServicioSelect('#filtro-lectura-servicio');
  fillServicioSelect('#filtro-medidor-servicio');
  fillServicioSelect('#filtro-recibo-servicio');
  fillServicioSelect('#filtro-cuenta-servicio');

  bindTabs();
  bindMedidores();
  bindLecturas();
  bindRecibos();
  bindCuentas();
  bindCalculo();

  // "Medidores" es la pestaña activa por defecto — sus pestañas de
  // propiedad no pasan por bindTabs() hasta que el usuario cambia de tab,
  // así que se pintan una vez aquí al cargar la página.
  renderPropiedadTabs('#medidor-propiedad-tabs', '#filtro-medidor-propiedad', renderMedidores);
  await renderMedidores();
}

const SELECTS_OBLIGATORIOS = new Set(['me-propiedad', 're-propiedad', 'ca-propiedad', 'cu-propiedad']);
function fillPropiedadSelects() {
  qsa('.select-propiedad').forEach((sel) => {
    sel.innerHTML = `<option value="">${SELECTS_OBLIGATORIOS.has(sel.id) ? 'Selecciona…' : 'Todas las propiedades'}</option>`;
    propiedadesCache.forEach((p) => sel.append(el('option', { value: p.id }, p.nombre_referencial)));
  });
}
function fillTipoServicioSelects() {
  qsa('.select-tipo-servicio').forEach((sel) => {
    sel.innerHTML = '<option value="">Selecciona…</option>';
    tiposServicioCache.forEach((t) => sel.append(el('option', { value: t.id }, t.nombre)));
  });
}

function bindTabs() {
  qsa('.tab-btn[data-tab]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      activeTab = btn.dataset.tab;
      qsa('.tab-btn[data-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      qsa('.tab-panel').forEach((p) => { p.style.display = p.id === `panel-${activeTab}` ? 'block' : 'none'; });
      if (activeTab === 'medidores') { renderPropiedadTabs('#medidor-propiedad-tabs', '#filtro-medidor-propiedad', renderMedidores); await renderMedidores(); }
      if (activeTab === 'lecturas') {
        preseleccionarPropiedadLecturas();
        renderPropiedadTabs('#lectura-propiedad-tabs', '#filtro-lectura-propiedad', async () => { await fillMedidorSelect(); await fillInquilinoSelect(); await renderLecturas(); });
        await fillMedidorSelect();
        await fillInquilinoSelect();
        await renderLecturas();
      }
      if (activeTab === 'recibos') { renderPropiedadTabs('#recibo-propiedad-tabs', '#filtro-recibo-propiedad', renderRecibos); await renderRecibos(); }
      if (activeTab === 'cuentas') { renderPropiedadTabs('#cuenta-propiedad-tabs', '#filtro-cuenta-propiedad', renderCuentas); await renderCuentas(); }
      if (activeTab === 'control') await renderControl();
      if (activeTab === 'cobertura') await renderCobertura();
    });
  });
}

/* ================================ MEDIDORES ================================== */
async function renderMedidores() {
  const tbody = qs('#medidores-tbody');
  const tipoServicioId = qs('#filtro-medidor-servicio')?.value ?? '';
  try {
    const [medidoresTodos, contratos] = await Promise.all([
      listMedidores({ propiedadId: qs('#filtro-medidor-propiedad').value }),
      listContratosAlquiler({}),
    ]);
    const medidores = tipoServicioId ? medidoresTodos.filter((m) => m.tipo_servicio_id === tipoServicioId) : medidoresTodos;
    // Mapa sección → inquilino actual: el contrato vigente/por_vencer más
    // reciente de esa sección, recorriendo TODAS las secciones del contrato
    // (ver contratos_alquiler_secciones) — no solo su seccion_id "principal".
    const inquilinoPorSeccion = buildInquilinoPorSeccion(contratos);

    tbody.innerHTML = '';
    if (!medidores.length) {
      tbody.append(el('tr', {}, [el('td', { colspan: '7' }, [el('div', { class: 'empty-state' }, [el('div', { class: 'icon' }, '📟'), el('p', {}, 'Sin medidores registrados.')])])]));
      return;
    }
    medidores.forEach((m) => {
      let inquilino = '—';
      if (m.es_compartido) {
        const nombres = (m.medidores_reparto ?? []).map((r) => inquilinoPorSeccion.get(r.seccion_id)).filter(Boolean);
        inquilino = nombres.length ? [...new Set(nombres)].join(' / ') : '—';
      } else if (!m.es_general && m.seccion_id) {
        inquilino = inquilinoPorSeccion.get(m.seccion_id) ?? '—';
      }
      tbody.append(el('tr', {}, [
        el('td', {}, m.propiedad?.nombre_referencial ?? '—'),
        el('td', {}, m.es_general
          ? el('span', { class: 'badge badge-neutral' }, 'General')
          : m.es_compartido
            ? el('span', { class: 'badge badge-neutral', title: (m.medidores_reparto ?? []).map((r) => `${r.seccion?.nombre} (${r.porcentaje}%)`).join(', ') }, `Compartido (${(m.medidores_reparto ?? []).length} secciones)`)
            : (m.seccion?.nombre ?? '—')),
        el('td', {}, m.tipo_servicio?.nombre ?? '—'),
        el('td', {}, m.codigo_medidor || '—'),
        el('td', {}, inquilino),
        el('td', {}, m.activo ? el('span', { class: 'badge badge-disponible' }, 'Activo') : el('span', { class: 'badge badge-inactivo' }, 'Inactivo')),
        el('td', { class: 'actions' }, [
          el('button', { class: 'btn btn-tertiary btn-sm', 'data-admin-only': '', onclick: () => openMedidorModal(m) }, 'Editar'),
          el('button', { class: 'btn btn-tertiary btn-sm', 'data-admin-only': '', onclick: () => eliminarMedidor(m) }, 'Eliminar'),
        ]),
      ]));
    });
  } catch (err) {
    console.error(err);
    showToast('No se pudieron cargar los medidores.', 'error');
  }
}

async function eliminarMedidor(medidor) {
  if (!confirmAction(`¿Eliminar el medidor "${medidor.codigo_medidor || medidor.seccion?.nombre || 'sin código'}"? Esta acción no se puede deshacer.`)) return;
  try {
    await deleteMedidor(medidor.id);
    showToast('Medidor eliminado.', 'success');
    await renderMedidores();
  } catch (err) {
    console.error(err);
    showToast('No se pudo eliminar. Verifica que no tenga lecturas o cálculos de servicio asociados.', 'error');
  }
}

function bindMedidores() {
  qs('#filtro-medidor-propiedad')?.addEventListener('change', renderMedidores);
  qs('#filtro-medidor-servicio')?.addEventListener('change', renderMedidores);
  qs('#btn-nuevo-medidor')?.addEventListener('click', () => openMedidorModal());
  qs('#me-es-general')?.addEventListener('change', toggleMedidorDueno);
  qs('#me-es-compartido')?.addEventListener('change', toggleMedidorDueno);
  qs('#me-propiedad')?.addEventListener('change', refreshCuentasMedidor);
  qs('#me-tipo-servicio')?.addEventListener('change', refreshCuentasMedidor);
  qs('#btn-agregar-reparto')?.addEventListener('click', () => agregarFilaReparto());

  const form = qs('#form-medidor');
  form.addEventListener('submit', async (evt) => {
    evt.preventDefault();
    if (!validateForm(form)) return;
    const esGeneral = qs('#me-es-general').checked;
    const esCompartido = qs('#me-es-compartido').checked;
    const payload = {
      propiedad_id: qs('#me-propiedad').value || null,
      seccion_id: (esGeneral || esCompartido) ? null : (qs('#me-seccion').value || null),
      tipo_servicio_id: qs('#me-tipo-servicio').value,
      es_general: esGeneral,
      es_compartido: esCompartido,
      codigo_medidor: qs('#me-codigo').value || null,
      cuenta_servicio_id: qs('#me-cuenta').value || null,
      fecha_instalacion: qs('#me-fecha-instalacion').value || null,
      notas: qs('#me-notas').value || null,
      activo: qs('#me-activo').checked,
    };
    if (!esGeneral && !esCompartido && !payload.seccion_id) { showToast('Selecciona una sección, o marca "medidor general" / "medidor compartido".', 'error'); return; }
    if (esGeneral && !payload.propiedad_id) { showToast('Un medidor general necesita una propiedad.', 'error'); return; }

    let repartos = [];
    if (esCompartido) {
      if (!payload.propiedad_id) { showToast('Un medidor compartido necesita una propiedad.', 'error'); return; }
      repartos = leerFilasReparto();
      if (repartos.length < 2) { showToast('Un medidor compartido necesita al menos 2 secciones en el reparto.', 'error'); return; }
      if (repartos.some((r) => !r.seccion_id)) { showToast('Elige una sección en cada fila del reparto.', 'error'); return; }
      const seccionesRepetidas = new Set(repartos.map((r) => r.seccion_id)).size !== repartos.length;
      if (seccionesRepetidas) { showToast('No repitas la misma sección en el reparto.', 'error'); return; }
      const total = repartos.reduce((acc, r) => acc + r.porcentaje, 0);
      if (Math.abs(total - 100) > 0.01) { showToast(`El reparto debe sumar 100% (ahora suma ${formatNumber(total, 1)}%).`, 'error'); return; }
    }

    const btn = qs('#btn-guardar-medidor');
    setLoading(btn, true);
    try {
      const editingId = form.dataset.editingId;
      const medidor = editingId ? await updateMedidor(editingId, payload) : await createMedidor(payload);
      await guardarRepartoMedidor(medidor.id, esCompartido ? repartos : []);
      showToast('Medidor guardado.', 'success');
      closeModal('modal-medidor');
      await renderMedidores();
    } catch (err) {
      console.error(err);
      showToast('No se pudo guardar el medidor.', 'error');
    } finally {
      setLoading(btn, false);
    }
  });
}

function toggleMedidorDueno() {
  const esGeneral = qs('#me-es-general').checked;
  const esCompartido = qs('#me-es-compartido').checked;
  qs('#me-propiedad-field').style.display = 'block';
  qs('#me-seccion-field').style.display = (!esGeneral && !esCompartido) ? 'block' : 'none';
  qs('#me-reparto-field').style.display = esCompartido ? 'block' : 'none';
  qs('#me-es-general').disabled = esCompartido;
  qs('#me-es-compartido').disabled = esGeneral;
}

async function openMedidorModal(medidor = null) {
  const form = qs('#form-medidor');
  form.reset();
  form.dataset.editingId = medidor?.id ?? '';
  qs('#modal-medidor-title').textContent = medidor ? 'Editar medidor' : 'Nuevo medidor';
  qs('#me-propiedad').value = medidor?.propiedad_id ?? '';
  qs('#me-es-general').checked = medidor?.es_general ?? false;
  qs('#me-es-compartido').checked = medidor?.es_compartido ?? false;
  qs('#me-activo').checked = medidor ? medidor.activo !== false : true;
  qs('#me-tipo-servicio').value = medidor?.tipo_servicio_id ?? '';
  qs('#me-reparto-list').innerHTML = '';
  toggleMedidorDueno();
  await Promise.all([refreshSeccionesMedidor(), refreshCuentasMedidor()]);
  if (medidor) {
    qs('#me-seccion').value = medidor.seccion_id ?? '';
    qs('#me-codigo').value = medidor.codigo_medidor ?? '';
    qs('#me-cuenta').value = medidor.cuenta_servicio_id ?? '';
    qs('#me-fecha-instalacion').value = medidor.fecha_instalacion ?? '';
    qs('#me-notas').value = medidor.notas ?? '';
    (medidor.medidores_reparto ?? []).forEach((r) => agregarFilaReparto(r.seccion_id, r.porcentaje));
  }
  if (!qs('#me-reparto-list').children.length && qs('#me-es-compartido').checked) {
    agregarFilaReparto();
    agregarFilaReparto();
  }
  openModal('modal-medidor');
}

async function refreshSeccionesMedidor() {
  const propiedadId = qs('#me-propiedad').value;
  seccionesMedidorCache = propiedadId ? await listSeccionesPorPropiedad(propiedadId) : [];
  const seccionSelect = qs('#me-seccion');
  seccionSelect.innerHTML = '<option value="">Selecciona…</option>';
  seccionesMedidorCache.forEach((s) => seccionSelect.append(el('option', { value: s.id }, s.nombre)));
  // refresca también las secciones disponibles en las filas de reparto ya dibujadas
  qsa('.reparto-seccion').forEach((sel) => {
    const actual = sel.value;
    sel.innerHTML = '<option value="">Selecciona sección…</option>';
    seccionesMedidorCache.forEach((s) => sel.append(el('option', { value: s.id }, s.nombre)));
    sel.value = actual;
  });
}

/* ---------- Reparto de medidores compartidos ---------- */
let seccionesMedidorCache = [];

function actualizarTotalReparto() {
  const total = qsa('.reparto-porcentaje').reduce((acc, inp) => acc + (Number(inp.value) || 0), 0);
  const totalEl = qs('#me-reparto-total');
  if (!totalEl) return;
  const ok = Math.abs(total - 100) <= 0.01;
  totalEl.textContent = `Total: ${formatNumber(total, 1)}%${ok ? ' ✓' : ' — debe sumar 100%'}`;
  totalEl.style.color = ok ? 'var(--color-success)' : 'var(--color-danger)';
}

function leerFilasReparto() {
  return qsa('#me-reparto-list > div').map((row) => ({
    seccion_id: row.querySelector('.reparto-seccion').value,
    porcentaje: Number(row.querySelector('.reparto-porcentaje').value) || 0,
  }));
}

function agregarFilaReparto(seccionId = '', porcentaje = '') {
  const seccionSelect = el('select', { class: 'reparto-seccion', style: 'flex:1;' },
    [el('option', { value: '' }, 'Selecciona sección…'), ...seccionesMedidorCache.map((s) => el('option', { value: s.id }, s.nombre))]);
  seccionSelect.value = seccionId;
  const porcentajeInput = el('input', { type: 'number', class: 'reparto-porcentaje', min: '0.01', max: '100', step: '0.01', style: 'width:100px;', value: porcentaje === '' ? '' : String(porcentaje), placeholder: '%' });
  porcentajeInput.addEventListener('input', actualizarTotalReparto);
  const row = el('div', { style: 'display:flex; gap:8px; align-items:center;' }, [
    seccionSelect,
    porcentajeInput,
    el('button', { type: 'button', class: 'btn btn-tertiary btn-sm', onclick: () => { row.remove(); actualizarTotalReparto(); } }, '✕'),
  ]);
  qs('#me-reparto-list').append(row);
  actualizarTotalReparto();
}

async function refreshCuentasMedidor() {
  const propiedadId = qs('#me-propiedad')?.value;
  const tipoServicioId = qs('#me-tipo-servicio')?.value;
  const sel = qs('#me-cuenta');
  if (!sel) return;
  const currentValue = sel.value;
  sel.innerHTML = '<option value="">Sin cuenta específica</option>';
  if (!propiedadId || !tipoServicioId) return;
  const cuentas = await listCuentasServicio({ propiedadId, tipoServicioId });
  cuentas.forEach((c) => sel.append(el('option', { value: c.id }, `${c.codigo}${c.nombre ? ' · ' + c.nombre : ''}`)));
  if (cuentas.some((c) => c.id === currentValue)) sel.value = currentValue;
}

document.addEventListener('DOMContentLoaded', () => {
  qs('#me-propiedad')?.addEventListener('change', refreshSeccionesMedidor);
});

/* ================================= LECTURAS =================================== */
// El color por tipo de servicio es lo único del Excel de lecturas que de
// verdad ayuda a escanear la tabla rápido (agua vs luz) — se replica aquí
// como borde de color en cada fila, sin copiar el resto del formato de
// esa hoja (fechas desordenadas, columnas que crecen sin control, etc.).
function colorServicio(nombreServicio) {
  const n = (nombreServicio || '').toLowerCase();
  if (n.includes('agua')) return '#3B82F6';
  if (n.includes('luz')) return '#F59E0B';
  return 'var(--gray-400)';
}

// Pastillas de propiedad para saltar rápido de un edificio a otro sin abrir
// un <select> — el filtro real sigue siendo el <select> oculto
// #filtro-lectura-propiedad (así todo el resto del código que ya lee su
// .value no cambia); esto solo agrega una forma más rápida de fijarlo.
// Genérico: pinta pestañas ("pills") de propiedad que sincronizan un
// <select> oculto — el filtro real sigue siendo ese <select> (así todo el
// resto del código que ya lee su .value no cambia); esto solo agrega una
// forma más rápida de saltar de un inmueble a otro. Reutilizado en
// Medidores, Lecturas, Recibos generales y Cuentas de servicio.
function renderPropiedadTabs(contenedorId, selectId, onChange) {
  const cont = qs(contenedorId);
  const sel = qs(selectId);
  if (!cont || !sel) return;
  cont.innerHTML = '';
  const opciones = [{ id: '', nombre_referencial: 'Todas' }, ...propiedadesCache];
  opciones.forEach((p) => {
    const activo = sel.value === p.id;
    const btn = el('button', {
      type: 'button',
      class: 'btn btn-sm',
      style: `border-radius:999px; ${activo ? 'background:var(--color-primary); color:#fff; border-color:var(--color-primary);' : 'background:#fff; color:var(--gray-500); border:1px solid var(--gray-300);'}`,
      onclick: async () => {
        sel.value = p.id;
        renderPropiedadTabs(contenedorId, selectId, onChange);
        await onChange();
      },
    }, p.nombre_referencial);
    cont.append(btn);
  });
}

// Punto de entrada único: decide qué vista mostrar (lista o cuadro) y
// delega. Todo el código existente que ya llamaba a renderLecturas() sigue
// funcionando igual sin tocarlo.
async function renderLecturas() {
  const vistaListaEl = qs('#lecturas-vista-lista');
  const vistaCuadroEl = qs('#lecturas-vista-cuadro');
  const btnToggle = qs('#btn-ver-cuadro');
  if (vistaLecturas === 'cuadro') {
    if (vistaListaEl) vistaListaEl.style.display = 'none';
    if (vistaCuadroEl) vistaCuadroEl.style.display = 'block';
    if (btnToggle) btnToggle.textContent = '☰ Ver como lista';
    await renderLecturasCuadro();
  } else {
    if (vistaListaEl) vistaListaEl.style.display = 'block';
    if (vistaCuadroEl) vistaCuadroEl.style.display = 'none';
    if (btnToggle) btnToggle.textContent = '▦ Ver como cuadro';
    await renderLecturasLista();
  }
}

async function renderLecturasLista() {
  const tbody = qs('#lecturas-tbody');
  const propiedadId = qs('#filtro-lectura-propiedad').value;
  const periodo = qs('#filtro-lectura-periodo').value;
  const tipoServicioId = qs('#filtro-lectura-servicio')?.value ?? '';
  const filtroInquilino = qs('#filtro-lectura-inquilino')?.value ?? '';
  try {
    const [lecturasTodas, contratos] = await Promise.all([
      listLecturas({ propiedadId, medidorId: qs('#filtro-lectura-medidor').value, periodo, tipoServicioId }),
      listContratosAlquiler({}),
    ]);
    // Igual que en Medidores: un contrato puede cubrir varias secciones, hay
    // que recorrer todas (contratos_alquiler_secciones), no solo la principal.
    const inquilinoPorSeccion = buildInquilinoPorSeccion(contratos);
    const lecturas = filtroInquilino
      ? lecturasTodas.filter((l) => l.medidor && medidorCoincideInquilino(l.medidor, inquilinoPorSeccion, filtroInquilino))
      : lecturasTodas;

    await renderLecturasPendientes(propiedadId, periodo, lecturasTodas, tipoServicioId);

    tbody.innerHTML = '';
    if (!lecturas.length) {
      tbody.append(el('tr', {}, [el('td', { colspan: '10' }, [el('div', { class: 'empty-state' }, [el('div', { class: 'icon' }, '📊'), el('p', {}, 'Sin lecturas registradas.')])])]));
      return;
    }
    lecturas.forEach((l) => {
      const inquilino = l.medidor?.es_general ? 'Medidor general' : (inquilinoDeMedidor(l.medidor ?? {}, inquilinoPorSeccion) ?? '—');
      tbody.append(el('tr', { style: `border-left:4px solid ${colorServicio(l.medidor?.tipo_servicio?.nombre)};` }, [
        el('td', {}, `${l.medidor?.propiedad?.nombre_referencial ?? ''} ${l.medidor?.seccion?.nombre ? '· ' + l.medidor.seccion.nombre : '(general)'}`),
        el('td', {}, l.medidor?.codigo_medidor || '—'),
        el('td', {}, inquilino),
        el('td', {}, l.medidor?.tipo_servicio?.nombre ?? '—'),
        el('td', {}, l.fecha_lectura_anterior ? formatDate(l.fecha_lectura_anterior) : '—'),
        el('td', {}, formatNumber(l.lectura_anterior ?? 0, 3)),
        el('td', {}, formatDate(l.fecha_lectura)),
        el('td', {}, formatNumber(l.lectura_actual, 3)),
        el('td', {}, Number(l.consumo_calculado) < 0
          ? el('span', { class: 'badge badge-vencida', title: 'Consumo negativo: revisa la "lectura anterior" de este registro.' }, `⚠ ${formatNumber(l.consumo_calculado, 3)} ${l.medidor?.tipo_servicio?.unidad_medida ?? ''}`)
          : `${formatNumber(l.consumo_calculado, 3)} ${l.medidor?.tipo_servicio?.unidad_medida ?? ''}`),
        el('td', { class: 'actions' }, [
          l.foto_url ? el('a', { class: 'btn btn-tertiary btn-sm', href: '#', onclick: async (evt) => { evt.preventDefault(); window.open(await getSignedUrl(l.foto_url), '_blank'); } }, '📷') : null,
          el('button', { class: 'btn btn-tertiary btn-sm', 'data-admin-only': '', onclick: () => openLecturaModal(l) }, 'Editar'),
          el('button', { class: 'btn btn-tertiary btn-sm', 'data-admin-only': '', onclick: () => eliminarLectura(l) }, 'Eliminar'),
        ]),
      ]));
    });
  } catch (err) {
    console.error(err);
    showToast('No se pudieron cargar las lecturas.', 'error');
  }
}

// Banner de medidores sin lectura en el periodo filtrado — necesita
// propiedad Y periodo elegidos para tener sentido (si no, "periodo actual"
// sería ambiguo). Es la alerta automática que el Excel no tiene: ahí uno
// depende de notar a ojo una celda vacía.
async function renderLecturasPendientes(propiedadId, periodo, lecturas, tipoServicioId = '') {
  const cont = qs('#lecturas-pendientes');
  if (!cont) return;
  if (!propiedadId || !periodo) { cont.style.display = 'none'; cont.innerHTML = ''; return; }
  try {
    let medidores = await listMedidores({ propiedadId, soloActivos: true });
    if (tipoServicioId) medidores = medidores.filter((m) => m.tipo_servicio_id === tipoServicioId);
    const medidoresConLectura = new Set(lecturas.map((l) => l.medidor_id));
    const pendientes = medidores.filter((m) => !m.es_general && !medidoresConLectura.has(m.id));
    if (!pendientes.length) { cont.style.display = 'none'; cont.innerHTML = ''; return; }
    cont.style.display = 'block';
    cont.innerHTML = '';
    cont.append(el('div', { style: 'background:#FEF3C7; border:1px solid #FBBF24; border-radius:8px; padding:10px 14px; margin-bottom:8px; font-size:13px;' }, [
      el('strong', {}, `⚠ ${pendientes.length} medidor(es) sin lectura en ${periodo}: `),
      pendientes.map((m) => medidorLabel(m)).join(' · '),
    ]));
  } catch (err) {
    console.error(err);
  }
}

// Vista de cuadro (matriz fechas × medidores), inspirada en el Excel de
// lecturas que ya usan, pero acotada SIEMPRE a una sola propiedad — así no
// crece sin control como la hoja original al agregar más inmuebles, y las
// fechas quedan ordenadas de verdad (no dependen de que se haya tecleado en
// orden). El color de encabezado por tipo de servicio es lo que sí se copia
// del Excel porque ahí funciona.
// Filas de fecha agregadas a mano en el cuadro (propiedadId -> Set de fechas ISO).
const fechasExtraPorPropiedad = new Map();
let celdaSeleccionada = null; // `${medidorId}|${fecha}` de la celda activa

function seleccionarCelda(td, enfocar = true) {
  td.closest('table')?.querySelectorAll('td.celda-lectura.sel').forEach((c) => c.classList.remove('sel'));
  td.classList.add('sel');
  celdaSeleccionada = td.dataset.key;
  if (enfocar) td.closest('[tabindex]')?.focus({ preventScroll: true });
  td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// Navegación estilo Excel: flechas mueven, Enter/F2 abren el modal.
function manejarTeclasCuadro(evt) {
  const actual = evt.currentTarget.querySelector('td.celda-lectura.sel');
  if (!actual) return;
  if (['Enter', 'F2'].includes(evt.key)) { evt.preventDefault(); actual._abrir?.(); return; }
  const mover = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[evt.key];
  if (!mover) return;
  evt.preventDefault();
  const fila = actual.parentElement;
  const tbody = fila.parentElement;
  const r = [...tbody.rows].indexOf(fila) + mover[0];
  const c = actual.cellIndex + mover[1];
  const destino = tbody.rows[r]?.cells[c];
  if (destino?.classList.contains('celda-lectura')) seleccionarCelda(destino);
}

async function renderLecturasCuadro() {
  const cont = qs('#lecturas-vista-cuadro');
  if (!cont) return;
  const propiedadId = qs('#filtro-lectura-propiedad').value;
  if (!propiedadId) {
    cont.innerHTML = '';
    cont.append(el('p', { style: 'color:var(--gray-500); padding:16px;' }, 'Selecciona una propiedad arriba para ver el cuadro de lecturas (una tabla por propiedad, para que no crezca sin control).'));
    return;
  }
  cont.innerHTML = '<div class="skeleton" style="height:120px;"></div>';
  const tipoServicioId = qs('#filtro-lectura-servicio')?.value ?? '';
  const filtroInquilino = qs('#filtro-lectura-inquilino')?.value ?? '';
  try {
    const [medidoresTodos, lecturas, contratos] = await Promise.all([
      listMedidores({ propiedadId }),
      listLecturas({ propiedadId, tipoServicioId }),
      listContratosAlquiler({}),
    ]);
    const inquilinoPorSeccion = buildInquilinoPorSeccion(contratos);
    // Los medidores desactivados solo se ven si tienen lecturas registradas (historial).
    let medidores = (tipoServicioId ? medidoresTodos.filter((m) => m.tipo_servicio_id === tipoServicioId) : medidoresTodos)
      .filter((m) => m.activo !== false || lecturas.some((l) => l.medidor_id === m.id));
    if (filtroInquilino) medidores = medidores.filter((m) => medidorCoincideInquilino(m, inquilinoPorSeccion, filtroInquilino));
    if (!medidores.length) {
      cont.innerHTML = '';
      cont.append(el('p', { style: 'color:var(--gray-500); padding:16px;' }, filtroInquilino
        ? 'Ningún medidor de esta propiedad corresponde a ese inquilino.'
        : 'Esta propiedad todavía no tiene medidores registrados.'));
      return;
    }
    const medidoresOrdenados = [...medidores].sort((a, b) => (a.seccion?.nombre ?? '').localeCompare(b.seccion?.nombre ?? '') || (a.codigo_medidor ?? '').localeCompare(b.codigo_medidor ?? ''));
    const lecturaPorCelda = new Map(); // `${medidor_id}|${fecha_lectura}` -> lectura completa
    const fechasSet = new Set();
    lecturas.forEach((l) => {
      fechasSet.add(l.fecha_lectura);
      lecturaPorCelda.set(`${l.medidor_id}|${l.fecha_lectura}`, l);
    });
    // Filas "manuales": fechas agregadas por el usuario (al estilo Excel) que
    // todavía no tienen ninguna lectura; viven en memoria hasta guardar una.
    const extras = fechasExtraPorPropiedad.get(propiedadId) ?? new Set();
    [...extras].forEach((f) => { if (fechasSet.has(f)) extras.delete(f); });
    const fechasOrdenadas = [...new Set([...fechasSet, ...extras])].sort(); // ISO ordena bien como texto

    cont.innerHTML = '';
    // Barra superior: agregar una fila con fecha específica + ayuda de uso.
    const inputFecha = el('input', { type: 'date', style: 'max-width:170px;', title: 'Fecha de la nueva fila' });
    const agregarFila = () => {
      const f = inputFecha.value;
      if (!f) { showToast('Elige la fecha de la nueva fila.', 'error'); return; }
      if (fechasOrdenadas.includes(f)) { showToast('Esa fecha ya existe en el cuadro.', 'info'); return; }
      if (!fechasExtraPorPropiedad.has(propiedadId)) fechasExtraPorPropiedad.set(propiedadId, new Set());
      fechasExtraPorPropiedad.get(propiedadId).add(f);
      celdaSeleccionada = null;
      renderLecturasCuadro();
    };
    cont.append(el('div', { class: 'grid-bar' }, [
      el('div', { class: 'grid-bar-add' }, [
        el('span', { class: 'grid-bar-label' }, '＋ Nueva fila'),
        inputFecha,
        el('button', { type: 'button', class: 'btn btn-secondary btn-sm', 'data-admin-only': '', onclick: agregarFila }, 'Agregar fecha'),
      ]),
      el('div', { class: 'grid-bar-hint' }, 'Clic = seleccionar celda · Enter o doble clic = registrar/editar lectura · Flechas = moverse'),
    ]));
    if (!fechasOrdenadas.length) {
      cont.append(el('p', { style: 'color:var(--gray-500); padding:16px;' }, 'Esta propiedad todavía no tiene lecturas. Agrega una fecha para empezar.'));
      return;
    }
    // Cabecera de 3 líneas por medidor: sección/medidor arriba, inquilino
    // actual al medio, código técnico abajo en gris.
    const thead = el('thead', {}, [el('tr', {}, [
      el('th', { style: 'position:sticky; left:0; background:var(--gray-100); z-index:2;' }, 'Fecha'),
      ...medidoresOrdenados.map((m) => {
        const inquilino = m.es_general ? 'Medidor general' : inquilinoDeMedidor(m, inquilinoPorSeccion);
        return el('th', {
          style: `background:${colorServicio(m.tipo_servicio?.nombre)}22; border-bottom:3px solid ${colorServicio(m.tipo_servicio?.nombre)}; text-align:right; white-space:nowrap; vertical-align:bottom;`,
          title: [m.tipo_servicio?.nombre, inquilino].filter(Boolean).join(' · '),
        }, [
          el('div', { style: 'font-weight:700; font-size:12px; color:var(--gray-800);' }, m.seccion?.nombre ? m.seccion.nombre : (m.es_general ? '(general)' : '(compartido)')),
          inquilino ? el('div', { style: 'font-weight:600; font-size:11px; color:var(--color-primary); max-width:150px; overflow:hidden; text-overflow:ellipsis; margin-top:1px;' }, inquilino) : null,
          el('div', { style: 'font-weight:400; font-size:10px; color:var(--gray-500); margin-top:2px;' }, m.codigo_medidor || '—'),
        ]);
      }),
    ])]);
    const tbody = el('tbody', {}, fechasOrdenadas.map((fecha) => {
      const esExtra = extras.has(fecha);
      const celdaFecha = el('td', { 'data-sort': fecha, style: 'position:sticky; left:0; background:#fff; font-weight:600; white-space:nowrap; z-index:1;' }, [
        formatDate(fecha),
        esExtra ? el('span', { class: 'grid-chip-nueva' }, 'nueva') : null,
        esExtra ? el('button', { type: 'button', class: 'grid-quitar', title: 'Quitar esta fila', onclick: () => { extras.delete(fecha); renderLecturasCuadro(); } }, '×') : null,
      ]);
      return el('tr', { class: esExtra ? 'fila-nueva' : '' }, [
        celdaFecha,
        ...medidoresOrdenados.map((m) => {
          const key = `${m.id}|${fecha}`;
          const lec = lecturaPorCelda.get(key);
          const td = el('td', { class: 'celda-lectura', style: 'text-align:right;' }, lec ? formatNumber(lec.lectura_actual, 3) : '');
          td.dataset.key = key;
          td._abrir = () => (lec ? openLecturaModal(lec) : openLecturaModal(null, { medidor: m, fecha }));
          td.addEventListener('click', () => seleccionarCelda(td));
          td.addEventListener('dblclick', () => td._abrir());
          return td;
        }),
      ]);
    }));
    const tabla = el('table', { class: 'data-table grid-excel', style: 'font-size:12px;' }, [thead, tbody]);
    cont.append(tabla);
    cont.tabIndex = 0;
    cont.onkeydown = manejarTeclasCuadro;
    // Restaurar la selección tras un re-render (p.ej. después de guardar).
    if (celdaSeleccionada) {
      const prev = [...tabla.querySelectorAll('td.celda-lectura')].find((c) => c.dataset.key === celdaSeleccionada);
      if (prev) seleccionarCelda(prev, false); else celdaSeleccionada = null;
    }
  } catch (err) {
    console.error(err);
    cont.innerHTML = '';
    showToast('No se pudo armar el cuadro de lecturas.', 'error');
  }
}

async function eliminarLectura(lectura) {
  if (!confirmAction(`¿Eliminar la lectura del ${formatDate(lectura.fecha_lectura)}? Esta acción no se puede deshacer.`)) return;
  try {
    await deleteLectura(lectura.id);
    showToast('Lectura eliminada.', 'success');
    await renderLecturas();
  } catch (err) {
    console.error(err);
    showToast('No se pudo eliminar. Verifica que no esté usada en un cálculo de servicio ya confirmado.', 'error');
  }
}

// inquilinoPorSeccion es opcional: cuando se pasa (ej. desde el modal de
// Registrar lectura), antepone el inquilino actual por contrato al label —
// así se puede buscar/reconocer el medidor correcto sin adivinar solo por
// código o sección (un contrato puede cubrir varias secciones, ver
// contratos_alquiler_secciones).
function medidorLabel(m, { conPropiedad = false, inquilinoPorSeccion = null, incluirServicio = true } = {}) {
  const parts = [];
  if (conPropiedad) parts.push(m.propiedad?.nombre_referencial ?? '');
  parts.push(m.seccion?.nombre ? m.seccion.nombre : '(general)');
  if (incluirServicio) parts.push(m.tipo_servicio?.nombre ?? '');
  let label = parts.filter(Boolean).join(' · ');
  if (m.codigo_medidor) label += (incluirServicio ? ' · Cód. ' : ' - Cód. ') + m.codigo_medidor;
  if (inquilinoPorSeccion) {
    const inquilino = m.es_general ? 'Medidor general' : (inquilinoDeMedidor(m, inquilinoPorSeccion) ?? '—');
    label = `${inquilino} — ${label}`;
  }
  return label;
}

// Nombre(s) del inquilino asociado a un medidor, o null si es un medidor
// general o si su sección no tiene contrato vigente/por_vencer. En
// medidores compartidos devuelve los nombres únicos separados por ' / ' —
// usado tanto para mostrar (cabecera del cuadro, lista) como para filtrar
// por inquilino (se compara nombre por nombre contra el string dividido).
function inquilinoDeMedidor(m, inquilinoPorSeccion) {
  if (m.es_general) return null;
  if (m.es_compartido) {
    const nombres = (m.medidores_reparto ?? []).map((r) => inquilinoPorSeccion.get(r.seccion_id)).filter(Boolean);
    return nombres.length ? [...new Set(nombres)].join(' / ') : null;
  }
  if (m.seccion_id) return inquilinoPorSeccion.get(m.seccion_id) ?? null;
  return null;
}

function medidorCoincideInquilino(m, inquilinoPorSeccion, filtroInquilino) {
  if (!filtroInquilino) return true;
  const nombre = inquilinoDeMedidor(m, inquilinoPorSeccion);
  if (!nombre) return false;
  return nombre.split(' / ').includes(filtroInquilino);
}

// Construye el mapa sección → inquilino actual (contrato vigente/por_vencer
// más reciente) recorriendo TODAS las secciones de cada contrato — no solo
// su seccion_id "principal" — para cubrir contratos multi-sección/adenda.
// Mismo patrón usado en renderMedidores y renderLecturasLista.
function buildInquilinoPorSeccion(contratos) {
  const inquilinoPorSeccion = new Map();
  contratos
    .filter((c) => c.estado === 'vigente' || c.estado === 'por_vencer')
    .forEach((c) => {
      const idsSecciones = c.secciones_contrato?.length ? c.secciones_contrato.map((sc) => sc.seccion_id) : [c.seccion_id];
      idsSecciones.forEach((seccionId) => {
        if (!inquilinoPorSeccion.has(seccionId)) inquilinoPorSeccion.set(seccionId, c.inquilino?.nombre ?? '—');
      });
    });
  return inquilinoPorSeccion;
}

function fillServicioSelect(selector = '#filtro-lectura-servicio') {
  const sel = qs(selector);
  if (!sel) return;
  const currentValue = sel.value;
  sel.innerHTML = '<option value="">Todos los servicios</option>';
  tiposServicioCache.forEach((t) => sel.append(el('option', { value: t.id }, t.nombre)));
  if (tiposServicioCache.some((t) => t.id === currentValue)) sel.value = currentValue;
}

async function fillMedidorSelect() {
  const propiedadId = qs('#filtro-lectura-propiedad')?.value ?? '';
  const tipoServicioId = qs('#filtro-lectura-servicio')?.value ?? '';
  let medidores = await listMedidores({ propiedadId, soloActivos: true });
  if (tipoServicioId) medidores = medidores.filter((m) => m.tipo_servicio_id === tipoServicioId);
  const select = qs('#filtro-lectura-medidor');
  if (!select) return;
  const currentValue = select.value;
  select.innerHTML = '<option value="">Todos los medidores</option>';
  medidores.forEach((m) => select.append(el('option', { value: m.id }, medidorLabel(m, { conPropiedad: !propiedadId }))));
  if (medidores.some((m) => m.id === currentValue)) select.value = currentValue;
}

// Lista de inquilinos con medidor en la propiedad filtrada, para el select
// "Todos los inquilinos" de Lecturas del mes. Se recalcula cada vez que
// cambia la propiedad (mismo patrón que fillMedidorSelect).
async function fillInquilinoSelect() {
  const propiedadId = qs('#filtro-lectura-propiedad')?.value ?? '';
  const select = qs('#filtro-lectura-inquilino');
  if (!select) return;
  const currentValue = select.value;
  try {
    const [medidores, contratos] = await Promise.all([
      listMedidores({ propiedadId, soloActivos: true }),
      listContratosAlquiler({}),
    ]);
    const inquilinoPorSeccion = buildInquilinoPorSeccion(contratos);
    const nombres = new Set();
    medidores.forEach((m) => {
      const nombre = inquilinoDeMedidor(m, inquilinoPorSeccion);
      if (nombre) nombre.split(' / ').forEach((n) => nombres.add(n));
    });
    const ordenados = [...nombres].sort((a, b) => a.localeCompare(b));
    select.innerHTML = '<option value="">Todos los inquilinos</option>';
    ordenados.forEach((n) => select.append(el('option', { value: n }, n)));
    if (ordenados.includes(currentValue)) select.value = currentValue;
  } catch (err) {
    console.error(err);
  }
}

async function fillLecturaMedidorSelect() {
  const propiedadId = qs('#le-propiedad')?.value ?? '';
  const tipoServicioId = qs('#le-servicio')?.value ?? '';
  const sel = qs('#le-medidor');
  if (!sel) return;
  const currentValue = sel.value;
  try {
    const [medidoresTodos, contratos] = await Promise.all([
      listMedidores({ propiedadId }),
      listContratosAlquiler({}),
    ]);
    const inquilinoPorSeccion = buildInquilinoPorSeccion(contratos);
    const medidores = (tipoServicioId
      ? medidoresTodos.filter((m) => m.tipo_servicio_id === tipoServicioId)
      : medidoresTodos).filter((m) => m.activo !== false || m.id === currentValue);
    sel.innerHTML = '<option value="">Selecciona…</option>';
    medidores.forEach((m) => {
      const opt = el('option', { value: m.id }, medidorLabel(m, { conPropiedad: !propiedadId, inquilinoPorSeccion, incluirServicio: false }));
      opt.dataset.unidad = m.tipo_servicio?.unidad_medida ?? '';
      opt.dataset.servicio = m.tipo_servicio?.nombre ?? '';
      opt.dataset.color = colorServicio(m.tipo_servicio?.nombre);
      sel.append(opt);
    });
    if (medidores.some((m) => m.id === currentValue)) sel.value = currentValue;
  } catch (err) {
    console.error(err);
    showToast('No se pudieron cargar los medidores.', 'error');
  }
}

function bindLecturas() {
  qs('#filtro-lectura-propiedad')?.addEventListener('change', async () => { await fillMedidorSelect(); await fillInquilinoSelect(); await renderLecturas(); });
  qs('#filtro-lectura-servicio')?.addEventListener('change', async () => { await fillMedidorSelect(); await renderLecturas(); });
  qs('#filtro-lectura-inquilino')?.addEventListener('change', renderLecturas);
  qs('#filtro-lectura-medidor')?.addEventListener('change', renderLecturas);
  qs('#filtro-lectura-periodo')?.addEventListener('change', renderLecturas);
  qs('#btn-nueva-lectura')?.addEventListener('click', () => openLecturaModal());
  qs('#btn-ver-cuadro')?.addEventListener('click', () => { vistaLecturas = vistaLecturas === 'cuadro' ? 'lista' : 'cuadro'; renderLecturas(); });
  qs('#le-propiedad')?.addEventListener('change', fillLecturaMedidorSelect);
  qs('#le-servicio')?.addEventListener('change', fillLecturaMedidorSelect);
  qs('#le-medidor')?.addEventListener('change', async () => { await actualizarLecturaAnterior(); actualizarResumenLectura(); });
  ['#le-lectura-actual', '#le-lectura-anterior'].forEach((x) => qs(x)?.addEventListener('input', actualizarResumenLectura));
  qs('#le-fecha-actual')?.addEventListener('change', actualizarLecturaAnterior);

  const form = qs('#form-lectura');
  form.addEventListener('submit', async (evt) => {
    evt.preventDefault();
    if (!validateForm(form)) return;
    const btn = qs('#btn-guardar-lectura');
    setLoading(btn, true);
    try {
      const editingId = form.dataset.editingId;
      let fotoUrl = form.dataset.fotoUrlActual || null;
      const file = qs('#le-foto-file').files[0];
      const medidorId = qs('#le-medidor').value;
      if (file) fotoUrl = await uploadArchivo(file, `medidores/${medidorId}`);
      const payload = {
        medidor_id: medidorId,
        // `periodo` ya no lo llena el usuario — un trigger en la base de
        // datos lo calcula solo a partir del mes de fecha_lectura (la
        // lectura actual), así que ni hace falta mandarlo aquí.
        fecha_lectura_anterior: qs('#le-fecha-anterior').value || null,
        fecha_lectura: qs('#le-fecha-actual').value,
        lectura_anterior: qs('#le-lectura-anterior').value ? Number(qs('#le-lectura-anterior').value) : null,
        lectura_actual: Number(qs('#le-lectura-actual').value),
        foto_url: fotoUrl,
        notas: qs('#le-notas').value || null,
      };
      if (editingId) await updateLectura(editingId, payload); else await createLectura(payload);
      showToast('Lectura guardada.', 'success');
      closeModal('modal-lectura');
      await renderLecturas();
    } catch (err) {
      console.error(err);
      showToast('No se pudo guardar la lectura. ¿Ya existe una lectura de este medidor ese mismo mes?', 'error');
    } finally {
      setLoading(btn, false);
    }
  });
}

// Encadena esta lectura con la anterior por FECHA real (no por mes
// calendario): busca, para este medidor, la lectura más reciente antes de
// la fecha de lectura actual que se está registrando, y sugiere su fecha y
// su valor como "lectura anterior" — editable si hace falta corregirlo.
async function actualizarLecturaAnterior() {
  const medidorId = qs('#le-medidor').value;
  const fechaActual = qs('#le-fecha-actual').value;
  if (!medidorId) return;
  try {
    const ultima = await getUltimaLectura(medidorId, fechaActual);
    qs('#le-fecha-anterior').value = ultima?.fecha_lectura ?? '';
    qs('#le-lectura-anterior').value = ultima?.lectura_actual ?? '';
    actualizarResumenLectura();
  } catch (err) {
    console.error(err);
  }
}

// Resumen vivo del modal: chip del medidor elegido + consumo calculado.
function actualizarResumenLectura() {
  const sel = qs('#le-medidor');
  const opt = sel?.selectedOptions?.[0];
  const chip = qs('#le-resumen');
  if (chip) {
    if (opt && opt.value) {
      chip.style.display = '';
      chip.style.borderLeftColor = opt.dataset.color || 'var(--color-primary)';
      chip.innerHTML = '';
      chip.append(el('div', { class: 'le-chip-serv' }, opt.dataset.servicio || 'Servicio'), el('div', { class: 'le-chip-med' }, opt.textContent));
    } else chip.style.display = 'none';
  }
  const consumo = qs('#le-consumo');
  if (!consumo) return;
  const act = qs('#le-lectura-actual').value;
  const ant = qs('#le-lectura-anterior').value;
  const unidad = opt?.dataset.unidad ?? '';
  if (act === '') { consumo.className = 'le-consumo'; consumo.textContent = 'Ingresa la lectura actual para ver el consumo.'; return; }
  const diff = Number(act) - Number(ant || 0);
  consumo.className = `le-consumo ${diff < 0 ? 'neg' : 'ok'}`;
  consumo.textContent = diff < 0
    ? `⚠ Consumo negativo (${formatNumber(diff, 3)} ${unidad}). Revisa la lectura anterior.`
    : `Consumo: ${formatNumber(diff, 3)} ${unidad}`;
}

async function openLecturaModal(lectura = null, preset = null) {
  const form = qs('#form-lectura');
  form.reset();
  form.dataset.editingId = lectura?.id ?? '';
  form.dataset.fotoUrlActual = lectura?.foto_url ?? '';
  qs('#modal-lectura-title').textContent = lectura ? 'Editar lectura' : 'Registrar lectura';
  qs('#le-propiedad').value = lectura?.medidor?.propiedad_id ?? preset?.medidor?.propiedad_id ?? qs('#filtro-lectura-propiedad')?.value ?? '';
  fillServicioSelect('#le-servicio');
  qs('#le-servicio').value = lectura?.medidor?.tipo_servicio_id ?? preset?.medidor?.tipo_servicio_id ?? qs('#filtro-lectura-servicio')?.value ?? '';
  await fillLecturaMedidorSelect();
  if (lectura) {
    qs('#le-medidor').value = lectura.medidor_id;
    qs('#le-fecha-anterior').value = lectura.fecha_lectura_anterior ?? '';
    qs('#le-fecha-actual').value = lectura.fecha_lectura;
    qs('#le-lectura-anterior').value = lectura.lectura_anterior ?? '';
    qs('#le-lectura-actual').value = lectura.lectura_actual;
    qs('#le-notas').value = lectura.notas ?? '';
  } else if (preset) {
    // Viene de una celda del cuadro: medidor y fecha ya definidos.
    qs('#le-medidor').value = preset.medidor.id;
    qs('#le-fecha-actual').value = preset.fecha;
    await actualizarLecturaAnterior();
  } else {
    qs('#le-fecha-actual').value = new Date().toISOString().slice(0, 10);
  }
  qs('#le-foto-file').value = '';
  actualizarResumenLectura();
  openModal('modal-lectura');
  setTimeout(() => qs('#le-lectura-actual')?.focus(), 80);
}

/* ============================== RECIBOS GENERALES =============================== */
// Punto de entrada único (lo llaman todas las pantallas): lista o cuadro.
async function renderRecibos() {
  const lista = qs('#recibos-vista-lista'), cuadro = qs('#recibos-vista-cuadro'), btn = qs('#btn-ver-cuadro-recibos');
  const esCuadro = vistaRecibos === 'cuadro';
  if (lista) lista.style.display = esCuadro ? 'none' : 'block';
  if (cuadro) cuadro.style.display = esCuadro ? 'block' : 'none';
  if (btn) btn.textContent = esCuadro ? '☰ Ver como lista' : '▦ Ver como cuadro';
  qs('#recibos-leyenda').style.display = esCuadro ? 'flex' : 'none';
  if (esCuadro) await renderRecibosCuadro(); else await renderRecibosLista();
}

function sumarMeses(periodo, n) {
  const [y, m] = periodo.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// Matriz: filas = propiedad · servicio · cuenta, columnas = 12 meses, celda = monto
// del recibo general (verde pagado / ámbar pendiente). Clic: editar o registrar.
// Mismo formato y manejo que el cuadro de lecturas: filas = periodos (mes),
// columnas = cuenta de servicio, celda = monto. Clic = seleccionar, Enter o
// doble clic = registrar/editar, flechas = moverse, "Nueva fila" = agregar periodo.
const periodosExtraRecibos = new Set();
let reciboCeldaSel = null;

async function renderRecibosCuadro() {
  const cont = qs('#recibos-vista-cuadro');
  const propiedadId = qs('#filtro-recibo-propiedad').value;
  const tipoServicioId = qs('#filtro-recibo-servicio')?.value ?? '';
  cont.innerHTML = '<div class="skeleton" style="height:80px;"></div>';
  try {
    const [recibos, cuentas] = await Promise.all([
      listRecibosGenerales({ propiedadId, tipoServicioId }),
      listCuentasServicio({ propiedadId, tipoServicioId }),
    ]);
    const cols = new Map();
    const nuevaCol = (propId, tipoId, cuentaId, propiedad, servicio, cuenta) => {
      const key = `${propId}|${tipoId}|${cuentaId ?? ''}`;
      if (!cols.has(key)) cols.set(key, { key, propiedadId: propId, tipoId, cuentaId: cuentaId ?? '', propiedad, servicio, cuenta, porMes: new Map() });
      return cols.get(key);
    };
    // Columnas: todas las cuentas activas (aunque no tengan recibos aún) + las de recibos existentes.
    cuentas.filter((c) => c.activo !== false).forEach((c) => nuevaCol(c.propiedad_id, c.tipo_servicio_id, c.id, c.propiedad?.nombre_referencial ?? '—', c.tipo_servicio?.nombre ?? '—', c.codigo ?? ''));
    const periodosSet = new Set();
    recibos.forEach((r) => {
      periodosSet.add(r.periodo);
      nuevaCol(r.propiedad_id, r.tipo_servicio_id, r.cuenta_servicio_id, r.propiedad?.nombre_referencial ?? '—', r.tipo_servicio?.nombre ?? '—', r.cuenta_servicio?.codigo ?? '').porMes.set(r.periodo, r);
    });
    // Recibos sin cuenta asignada conviven con una columna "(única)" por propiedad/servicio.
    [...periodosExtraRecibos].forEach((m) => { if (periodosSet.has(m)) periodosExtraRecibos.delete(m); });
    periodosSet.add(periodoActual());
    const filas = [...new Set([...periodosSet, ...periodosExtraRecibos])].sort();
    cont.innerHTML = '';
    if (!cols.size) {
      cont.append(el('div', { class: 'empty-state' }, [el('div', { class: 'icon' }, '🧾'), el('p', {}, 'Sin cuentas ni recibos generales registrados.')]));
      return;
    }
    const columnas = [...cols.values()].sort((a, b) => a.propiedad.localeCompare(b.propiedad) || a.servicio.localeCompare(b.servicio) || a.cuenta.localeCompare(b.cuenta));

    const inputPeriodo = el('input', { type: 'month', style: 'max-width:170px;', title: 'Periodo de la nueva fila' });
    const agregarFila = () => {
      const m = inputPeriodo.value;
      if (!m) { showToast('Elige el periodo de la nueva fila.', 'error'); return; }
      if (filas.includes(m)) { showToast('Ese periodo ya existe en el cuadro.', 'info'); return; }
      periodosExtraRecibos.add(m);
      reciboCeldaSel = null;
      renderRecibosCuadro();
    };
    cont.append(el('div', { class: 'grid-bar' }, [
      el('div', { class: 'grid-bar-add' }, [
        el('span', { class: 'grid-bar-label' }, '＋ Nueva fila'),
        inputPeriodo,
        el('button', { type: 'button', class: 'btn btn-secondary btn-sm', 'data-admin-only': '', onclick: agregarFila }, 'Agregar periodo'),
      ]),
      el('div', { class: 'grid-bar-hint' }, 'Clic = seleccionar celda · Enter o doble clic = registrar/editar recibo · Flechas = moverse'),
    ]));

    const thead = el('thead', {}, [el('tr', {}, [
      el('th', { style: 'position:sticky; left:0; background:var(--gray-100); z-index:2;' }, 'Periodo'),
      ...columnas.map((c) => el('th', {
        style: `background:${colorServicio(c.servicio)}22; border-bottom:3px solid ${colorServicio(c.servicio)}; text-align:right; white-space:nowrap; vertical-align:bottom;`,
        title: `${c.propiedad} · ${c.servicio}${c.cuenta ? ' · ' + c.cuenta : ''}`,
      }, [
        propiedadId ? null : el('div', { style: 'font-weight:600; font-size:11px; color:var(--color-primary); max-width:150px; overflow:hidden; text-overflow:ellipsis;' }, c.propiedad),
        el('div', { style: 'font-weight:700; font-size:12px; color:var(--gray-800);' }, c.servicio),
        el('div', { style: 'font-weight:400; font-size:10px; color:var(--gray-500); margin-top:2px;' }, c.cuenta || '(cuenta única)'),
      ])),
    ])]);
    const tbody = el('tbody', {}, filas.map((m) => {
      const esExtra = periodosExtraRecibos.has(m);
      return el('tr', { class: esExtra ? 'fila-nueva' : '' }, [
        el('td', { 'data-sort': m, style: 'position:sticky; left:0; background:#fff; font-weight:600; white-space:nowrap; z-index:1;' }, [
          `${MESES_CORTOS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`,
          esExtra ? el('span', { class: 'grid-chip-nueva' }, 'nueva') : null,
          esExtra ? el('button', { type: 'button', class: 'grid-quitar', title: 'Quitar esta fila', onclick: () => { periodosExtraRecibos.delete(m); renderRecibosCuadro(); } }, '×') : null,
        ]),
        ...columnas.map((c) => {
          const r = c.porMes.get(m);
          const td = el('td', { class: 'celda-lectura', style: 'text-align:right;' }, r ? formatCurrency(r.monto_total_recibo) : '');
          if (r) {
            const pagado = r.estado_pago === 'pagado';
            td.style.background = pagado ? '#DCFCE7' : '#FEF3C7';
            td.style.fontWeight = '600';
            td.title = `${pagado ? 'Pagado' : 'Pendiente'}${r.consumo_total_recibo ? `\nConsumo: ${formatNumber(r.consumo_total_recibo, 3)}` : ''}${r.precio_unitario ? `\nPrecio unit.: ${formatNumber(r.precio_unitario, 4)}` : ''}`;
          }
          td.dataset.key = `${c.key}|${m}`;
          td._abrir = () => (r ? openReciboModal(r) : openReciboModal(null, { propiedadId: c.propiedadId, tipoServicioId: c.tipoId, cuentaId: c.cuentaId, periodo: m }));
          td.addEventListener('click', () => { seleccionarCelda(td); reciboCeldaSel = td.dataset.key; });
          td.addEventListener('dblclick', () => td._abrir());
          return td;
        }),
      ]);
    }));
    const tabla = el('table', { class: 'data-table grid-excel', style: 'font-size:12px;' }, [thead, tbody]);
    cont.append(tabla);
    cont.tabIndex = 0;
    cont.onkeydown = manejarTeclasCuadro;
    if (reciboCeldaSel) {
      const prev = [...tabla.querySelectorAll('td.celda-lectura')].find((c) => c.dataset.key === reciboCeldaSel);
      if (prev) seleccionarCelda(prev, false); else reciboCeldaSel = null;
    }
  } catch (err) {
    console.error(err);
    cont.innerHTML = '';
    showToast('No se pudo cargar el cuadro de recibos.', 'error');
  }
}

const fmtDM = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '');
/** "10/10/26 → 10/11/26" (o el mes si el recibo es antiguo y no tiene intervalo). */
function rangoConsumo(r) {
  return r.fecha_inicio_consumo && r.fecha_fin_consumo ? `${fmtDM(r.fecha_inicio_consumo)} → ${fmtDM(r.fecha_fin_consumo)}` : r.periodo;
}
const sumarDias = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const sumarMesIso = (iso) => { const d = new Date(`${iso}T00:00:00`); d.setMonth(d.getMonth() + 1); return d.toISOString().slice(0, 10); };

async function renderRecibosLista() {
  const tbody = qs('#recibos-tbody');
  try {
    const recibos = await listRecibosGenerales({ propiedadId: qs('#filtro-recibo-propiedad').value, tipoServicioId: qs('#filtro-recibo-servicio')?.value ?? '' });
    tbody.innerHTML = '';
    if (!recibos.length) {
      tbody.append(el('tr', {}, [el('td', { colspan: '8' }, [el('div', { class: 'empty-state' }, [el('div', { class: 'icon' }, '🧾'), el('p', {}, 'Sin recibos generales registrados.')])])]));
      return;
    }
    recibos.forEach((r) => tbody.append(el('tr', {}, [
      el('td', {}, r.propiedad?.nombre_referencial ?? '—'),
      el('td', {}, `${r.tipo_servicio?.nombre ?? '—'}${r.cuenta_servicio ? ' · ' + r.cuenta_servicio.codigo : ''}`),
      el('td', {}, rangoConsumo(r)),
      el('td', {}, r.nro_recibo || '—'),
      el('td', {}, r.nro_suministro || '—'),
      el('td', {}, formatCurrency(r.monto_total_recibo)),
      el('td', { html: badgeHtml(r.estado_pago === 'pagado' ? 'pagada' : 'pendiente') }),
      el('td', { class: 'actions' }, [
        r.estado_pago === 'pendiente' ? el('button', { class: 'btn btn-tertiary btn-sm', 'data-admin-only': '', onclick: () => marcarReciboPagado(r) }, 'Marcar pagado') : null,
        r.foto_recibo_url ? el('a', { class: 'btn btn-tertiary btn-sm', href: '#', onclick: async (evt) => { evt.preventDefault(); window.open(await getSignedUrl(r.foto_recibo_url), '_blank'); } }, '📷') : null,
        el('button', { class: 'btn btn-tertiary btn-sm', 'data-admin-only': '', onclick: () => openReciboModal(r) }, 'Editar'),
        el('button', { class: 'btn btn-tertiary btn-sm', 'data-admin-only': '', onclick: () => eliminarRecibo(r) }, 'Eliminar'),
      ]),
    ])));
  } catch (err) {
    console.error(err);
    showToast('No se pudieron cargar los recibos.', 'error');
  }
}

async function marcarReciboPagado(recibo) {
  if (!confirmAction(`¿Marcar como pagado el recibo de ${recibo.tipo_servicio?.nombre} (${recibo.periodo})?`)) return;
  try {
    await updateReciboGeneral(recibo.id, { estado_pago: 'pagado', fecha_pago: new Date().toISOString().slice(0, 10) });
    showToast('Recibo marcado como pagado.', 'success');
    await renderRecibos();
  } catch (err) {
    console.error(err);
    showToast('No se pudo actualizar.', 'error');
  }
}

async function eliminarRecibo(recibo) {
  if (!confirmAction(`¿Eliminar el recibo de ${recibo.tipo_servicio?.nombre ?? 'servicio'} (${recibo.periodo})? Esta acción no se puede deshacer.`)) return;
  try {
    await deleteReciboGeneral(recibo.id);
    showToast('Recibo eliminado.', 'success');
    await renderRecibos();
  } catch (err) {
    console.error(err);
    showToast('No se pudo eliminar. Verifica que no tenga un cálculo de servicio ya confirmado.', 'error');
  }
}

function bindRecibos() {
  qs('#filtro-recibo-propiedad')?.addEventListener('change', renderRecibos);
  qs('#filtro-recibo-servicio')?.addEventListener('change', renderRecibos);
  qs('#btn-ver-cuadro-recibos')?.addEventListener('click', () => { vistaRecibos = vistaRecibos === 'cuadro' ? 'lista' : 'cuadro'; renderRecibos(); });
  qs('#btn-nuevo-recibo')?.addEventListener('click', () => openReciboModal());
  qs('#re-propiedad')?.addEventListener('change', refreshCuentasRecibo);
  qs('#re-tipo-servicio')?.addEventListener('change', refreshCuentasRecibo);
  ['#re-propiedad', '#re-tipo-servicio', '#re-cuenta'].forEach((id) => qs(id)?.addEventListener('change', () => {
    const f = qs('#form-recibo');
    // Al cambiar de cuenta se vuelven a sugerir fechas y suministro (si no los escribiste tú).
    if (!f.dataset.editingId) { qs('#re-suministro').value = ''; if (!f.dataset.iniTocado) { qs('#re-inicio').value = ''; if (!f.dataset.finTocado) qs('#re-fin').value = ''; } }
    actualizarContextoRecibo();
  }));
  qs('#re-inicio')?.addEventListener('change', () => {
    const f = qs('#form-recibo'), ini = qs('#re-inicio').value;
    f.dataset.iniTocado = '1';
    if (ini && !f.dataset.finTocado) qs('#re-fin').value = sumarMesIso(ini);
    // El mes de imputación sale del inicio, salvo que el recibo venga de una celda del cuadro (mes fijo).
    if (ini && (!f.dataset.periodoFijo || (f.dataset.inicioOrig && ini.slice(0, 7) !== f.dataset.inicioOrig.slice(0, 7)))) { f.dataset.periodoFijo = ''; qs('#re-periodo').value = ini.slice(0, 7); }
    actualizarContextoRecibo();
  });
  qs('#re-fin')?.addEventListener('change', () => { qs('#form-recibo').dataset.finTocado = '1'; actualizarContextoRecibo(); });
  ['#re-monto', '#re-consumo'].forEach((id) => qs(id)?.addEventListener('input', actualizarContextoRecibo));
  qs('#re-nro-recibo')?.addEventListener('input', () => { clearTimeout(bindRecibos._t); bindRecibos._t = setTimeout(actualizarContextoRecibo, 350); });

  const form = qs('#form-recibo');
  form.addEventListener('submit', async (evt) => {
    evt.preventDefault();
    if (!validateForm(form)) return;
    const ini = qs('#re-inicio').value, fin = qs('#re-fin').value;
    if (!ini || !fin || fin <= ini) { showToast('El consumo "hasta" debe ser posterior al "desde".', 'error'); return; }
    if (!qs('#re-nro-recibo').value.trim()) { showToast('Ingresa el N° de recibo.', 'error'); return; }
    const btn = qs('#btn-guardar-recibo');
    setLoading(btn, true);
    try {
      const editingId = form.dataset.editingId;
      let fotoUrl = form.dataset.fotoUrlActual || null;
      const file = qs('#re-foto-file').files[0];
      const propiedadId = qs('#re-propiedad').value;
      if (file) fotoUrl = await uploadArchivo(file, `recibos/${propiedadId}`);
      const montoTotal = Number(qs('#re-monto').value);
      const consumoTotal = qs('#re-consumo').value ? Number(qs('#re-consumo').value) : null;
      const payload = {
        propiedad_id: propiedadId,
        tipo_servicio_id: qs('#re-tipo-servicio').value,
        cuenta_servicio_id: qs('#re-cuenta').value || null,
        periodo: qs('#re-periodo').value || ini.slice(0, 7),
        fecha_inicio_consumo: ini,
        fecha_fin_consumo: fin,
        nro_recibo: qs('#re-nro-recibo').value.trim(),
        monto_total_recibo: montoTotal,
        consumo_total_recibo: consumoTotal,
        precio_unitario: consumoTotal ? Number((montoTotal / consumoTotal).toFixed(4)) : null,
        nro_suministro: qs('#re-suministro').value.trim() || null,
        fecha_vencimiento_recibo: qs('#re-fecha-venc').value || null,
        foto_recibo_url: fotoUrl,
        notas: qs('#re-notas').value || null,
      };
      if (editingId) await updateReciboGeneral(editingId, payload); else await createReciboGeneral(payload);
      // El suministro es fijo por medidor general: si la cuenta aún no lo tiene, queda guardado en ella.
      if (payload.cuenta_servicio_id && payload.nro_suministro) {
        try {
          const cta = (await listCuentasServicio({ propiedadId, tipoServicioId: payload.tipo_servicio_id })).find((x) => x.id === payload.cuenta_servicio_id);
          if (cta && !cta.nro_suministro) await updateCuentaServicio(cta.id, { nro_suministro: payload.nro_suministro });
        } catch (e) { console.error(e); }
      }
      showToast('Recibo general guardado.', 'success');
      closeModal('modal-recibo');
      await renderRecibos();
    } catch (err) {
      console.error(err);
      const dupNro = /uq_recibos_generales_nro_recibo/.test(err?.message ?? '');
      const faltaSql = /nro_recibo|fecha_inicio_consumo|nro_suministro/.test(err?.message ?? '') && !dupNro;
      showToast(dupNro ? 'Ese N° de recibo ya está registrado para esta cuenta.' : faltaSql ? 'Falta ejecutar el SQL 39 (y el 36/37) en Supabase.' : 'No se pudo guardar el recibo. ¿Ya existe uno para ese mes de imputación, servicio y cuenta?', 'error', 6000);
    } finally {
      setLoading(btn, false);
    }
  });
}

async function refreshCuentasRecibo() {
  const propiedadId = qs('#re-propiedad')?.value;
  const tipoServicioId = qs('#re-tipo-servicio')?.value;
  const sel = qs('#re-cuenta');
  if (!sel) return;
  const currentValue = sel.value;
  sel.innerHTML = '<option value="">Cuenta única de la propiedad</option>';
  if (!propiedadId || !tipoServicioId) return;
  const cuentas = await listCuentasServicio({ propiedadId, tipoServicioId });
  cuentas.forEach((c) => sel.append(el('option', { value: c.id }, `${c.codigo}${c.nombre ? ' · ' + c.nombre : ''}`)));
  if (cuentas.some((c) => c.id === currentValue)) sel.value = currentValue;
}

async function openReciboModal(recibo = null, preset = null) {
  const form = qs('#form-recibo');
  form.reset();
  form.dataset.editingId = recibo?.id ?? '';
  form.dataset.fotoUrlActual = recibo?.foto_recibo_url ?? '';
  qs('#modal-recibo-title').textContent = recibo ? 'Editar recibo general' : 'Registrar recibo general';
  qs('#re-propiedad').value = recibo?.propiedad_id ?? preset?.propiedadId ?? '';
  qs('#re-tipo-servicio').value = recibo?.tipo_servicio_id ?? preset?.tipoServicioId ?? '';
  await refreshCuentasRecibo();
  form.dataset.finTocado = ''; form.dataset.iniTocado = ''; form.dataset.suministroAuto = ''; form.dataset.periodoFijo = ''; form.dataset.inicioOrig = '';
  qs('#re-nro-recibo').value = ''; qs('#re-inicio').value = ''; qs('#re-fin').value = '';
  if (recibo) {
    qs('#re-cuenta').value = recibo.cuenta_servicio_id ?? '';
    qs('#re-periodo').value = recibo.periodo;
    form.dataset.periodoFijo = '1';
    qs('#re-inicio').value = recibo.fecha_inicio_consumo ?? '';
    qs('#re-fin').value = recibo.fecha_fin_consumo ?? '';
    form.dataset.inicioOrig = recibo.fecha_inicio_consumo ?? '';
    form.dataset.finTocado = recibo.fecha_fin_consumo ? '1' : '';
    qs('#re-nro-recibo').value = recibo.nro_recibo ?? '';
    qs('#re-monto').value = recibo.monto_total_recibo;
    qs('#re-consumo').value = recibo.consumo_total_recibo ?? '';
    qs('#re-fecha-venc').value = recibo.fecha_vencimiento_recibo ?? '';
    qs('#re-suministro').value = recibo.nro_suministro ?? '';
    qs('#re-notas').value = recibo.notas ?? '';
  } else {
    qs('#re-periodo').value = preset?.periodo ?? periodoActual();
    if (preset?.periodo) form.dataset.periodoFijo = '1';
    if (preset?.cuentaId) qs('#re-cuenta').value = preset.cuentaId;
  }
  qs('#re-foto-file').value = '';
  // Desde una celda del cuadro la propiedad/servicio/cuenta ya vienen definidos: se bloquean.
  const desdeCelda = !!(recibo || preset);
  ['#re-propiedad', '#re-tipo-servicio', '#re-cuenta'].forEach((id) => { qs(id).disabled = desdeCelda; });
  await actualizarContextoRecibo();
  openModal('modal-recibo');
  setTimeout(() => qs('#re-monto')?.focus(), 80);
}

// Resumen del recibo (propiedad · servicio · cuenta · periodo) y comparación con el mes anterior.
async function actualizarContextoRecibo() {
  const box = qs('#re-contexto');
  if (!box) return;
  const form = qs('#form-recibo');
  const editingId = form.dataset.editingId;
  const sel = (id) => qs(id).selectedOptions[0]?.textContent?.trim() ?? '';
  const propiedadId = qs('#re-propiedad').value, tipoId = qs('#re-tipo-servicio').value, cuentaId = qs('#re-cuenta').value;
  if (!propiedadId || !tipoId) { box.style.display = 'none'; return; }
  const lista0 = await listRecibosGenerales({ propiedadId, tipoServicioId: tipoId }).catch(() => []);
  const mismaTodos = lista0.filter((r) => (r.cuenta_servicio_id ?? '') === cuentaId);
  // Sugerir inicio/fin del consumo: el inicio = fin del recibo anterior; el fin = un mes después.
  if (!editingId && !qs('#re-inicio').value) {
    const per = qs('#re-periodo').value || periodoActual();
    const ant = mismaTodos.filter((r) => r.fecha_fin_consumo && r.periodo < per)[0] ?? mismaTodos.filter((r) => r.fecha_fin_consumo)[0];
    const ini = ant?.fecha_fin_consumo ?? `${per}-01`;
    qs('#re-inicio').value = ini;
    if (!form.dataset.periodoFijo) qs('#re-periodo').value = ini.slice(0, 7);
    if (!qs('#re-fin').value) qs('#re-fin').value = sumarMesIso(ini);
  }
  const periodo = qs('#re-periodo').value;
  if (!periodo) { box.style.display = 'none'; return; }
  const ini = qs('#re-inicio').value, fin = qs('#re-fin').value;
  const diasHint = qs('#re-dias-hint');
  if (diasHint) diasHint.textContent = ini && fin && fin > ini ? `${Math.round((new Date(fin) - new Date(ini)) / 86400000)} días de consumo` : '';
  const titulo = [sel('#re-propiedad'), sel('#re-tipo-servicio'), cuentaId ? sel('#re-cuenta') : '', periodo].filter(Boolean).join(' · ');
  let extra = '';
  try {
    const lista = lista0;
    const misma = mismaTodos;
    const prev = misma.find((r) => r.periodo === periodoAnterior(periodo));
    // N° de suministro: fijo por cuenta (se toma de la cuenta; si no lo tiene, del último recibo o del nro_cliente).
    if (!qs('#re-suministro').value) {
      let sug = '';
      if (cuentaId) { try { const c = (await listCuentasServicio({ propiedadId, tipoServicioId: tipoId })).find((x) => x.id === cuentaId); sug = c?.nro_suministro || ''; } catch { /* sin sugerencia */ } }
      if (!sug) sug = prev?.nro_suministro || misma.find((r) => r.nro_suministro)?.nro_suministro || '';
      if (!sug && cuentaId) { try { sug = (await listCuentasServicio({ propiedadId, tipoServicioId: tipoId })).find((c) => c.id === cuentaId)?.nro_cliente || ''; } catch { /* sin sugerencia */ } }
      if (sug) qs('#re-suministro').value = sug;
    }
    // Avisos: N° de recibo repetido y intervalos de consumo que se cruzan.
    const nro = qs('#re-nro-recibo').value.trim().toLowerCase();
    const hintNro = qs('#re-nro-recibo-hint');
    const dupNro = nro ? lista.find((r) => r.id !== editingId && (r.nro_recibo ?? '').trim().toLowerCase() === nro && (r.cuenta_servicio_id ?? '') === cuentaId) : null;
    if (hintNro) { hintNro.textContent = dupNro ? `⚠ Ya registrado en el periodo ${rangoConsumo(dupNro)}.` : 'Único por recibo (como el n° de factura).'; hintNro.style.color = dupNro ? '#B45309' : ''; }
    if (ini && fin) {
      const cruza = misma.find((r) => r.id !== editingId && r.fecha_inicio_consumo && r.fecha_fin_consumo && r.fecha_inicio_consumo < fin && r.fecha_fin_consumo > ini);
      if (cruza) extra += `<span style="color:#B45309; font-weight:600;">⚠ El consumo se cruza con el recibo ${rangoConsumo(cruza)}.</span> `;
    }
    if (prev) {
      extra += `Mes anterior: <b>${formatCurrency(prev.monto_total_recibo)}</b>${prev.consumo_total_recibo ? ` · consumo ${formatNumber(prev.consumo_total_recibo, 3)}` : ''}`;
      if (!editingId && !qs('#re-fecha-venc').value && prev.fecha_vencimiento_recibo) {
        const d = new Date(`${prev.fecha_vencimiento_recibo}T00:00:00`);
        d.setMonth(d.getMonth() + 1);
        qs('#re-fecha-venc').value = d.toISOString().slice(0, 10);
      }
    } else extra += 'Sin recibo del mes anterior para comparar.';
    const dup = misma.find((r) => r.periodo === periodo && r.id !== editingId);
    if (dup) extra += ' <span style="color:#B45309; font-weight:600;">⚠ Ya existe un recibo para este periodo.</span>';
  } catch (e) { console.error(e); }
  box.style.display = 'block';
  box.innerHTML = `<div style="font-weight:700;">${titulo}</div><div style="font-size:12px; color:var(--gray-600); margin-top:2px;">${extra}</div>`;
  const monto = Number(qs('#re-monto').value);
  const consumo = Number(qs('#re-consumo').value);
  const pu = qs('#re-precio-calc');
  if (pu) pu.textContent = monto && consumo ? `Precio unitario: ${formatNumber(monto / consumo, 4)}` : '';
}

/* ============================= CUENTAS DE SERVICIO ============================== */
async function renderCuentas() {
  const tbody = qs('#cuentas-tbody');
  try {
    const propiedadId = qs('#filtro-cuenta-propiedad').value;
    const tipoServicioId = qs('#filtro-cuenta-servicio')?.value ?? '';
    const [cuentas, medidores] = await Promise.all([
      listCuentasServicio({ propiedadId, tipoServicioId }),
      listMedidores({ propiedadId }),
    ]);
    cuentasCache = cuentas;
    const conteoMedidores = new Map();
    medidores.forEach((m) => {
      if (!m.cuenta_servicio_id) return;
      conteoMedidores.set(m.cuenta_servicio_id, (conteoMedidores.get(m.cuenta_servicio_id) ?? 0) + 1);
    });
    tbody.innerHTML = '';
    if (!cuentasCache.length) {
      tbody.append(el('tr', {}, [el('td', { colspan: '7' }, [el('div', { class: 'empty-state' }, [el('div', { class: 'icon' }, '🧾'), el('p', {}, 'Sin cuentas de servicio registradas.')])])]));
      return;
    }
    cuentasCache.forEach((c) => {
      const n = conteoMedidores.get(c.id) ?? 0;
      tbody.append(el('tr', {}, [
        el('td', {}, c.propiedad?.nombre_referencial ?? '—'),
        el('td', {}, c.tipo_servicio?.nombre ?? '—'),
        el('td', {}, c.nro_suministro ? `${c.codigo} · Sum. ${c.nro_suministro}` : c.codigo),
        el('td', {}, c.nombre || '—'),
        el('td', {}, n ? el('span', { class: 'badge badge-disponible' }, `${n} medidor${n === 1 ? '' : 'es'}`) : el('span', { class: 'badge badge-inactivo' }, 'Ninguno todavía')),
        el('td', {}, c.activo ? el('span', { class: 'badge badge-disponible' }, 'Activa') : el('span', { class: 'badge badge-inactivo' }, 'Inactiva')),
        el('td', { class: 'actions' }, [
          el('button', { class: 'btn btn-tertiary btn-sm', 'data-admin-only': '', onclick: () => openCuentaModal(c) }, 'Editar'),
          el('button', { class: 'btn btn-tertiary btn-sm', 'data-admin-only': '', onclick: () => eliminarCuenta(c) }, 'Eliminar'),
        ]),
      ]));
    });
  } catch (err) {
    console.error(err);
    showToast('No se pudieron cargar las cuentas de servicio.', 'error');
  }
}

async function eliminarCuenta(cuenta) {
  if (!confirmAction(`¿Eliminar la cuenta "${cuenta.codigo}"? Esta acción no se puede deshacer.`)) return;
  try {
    await deleteCuentaServicio(cuenta.id);
    showToast('Cuenta eliminada.', 'success');
    await renderCuentas();
  } catch (err) {
    console.error(err);
    showToast('No se pudo eliminar. Verifica que no tenga medidores o recibos asociados.', 'error');
  }
}

function bindCuentas() {
  qs('#filtro-cuenta-propiedad')?.addEventListener('change', renderCuentas);
  qs('#filtro-cuenta-servicio')?.addEventListener('change', renderCuentas);
  qs('#btn-nueva-cuenta')?.addEventListener('click', () => openCuentaModal());

  const form = qs('#form-cuenta');
  form.addEventListener('submit', async (evt) => {
    evt.preventDefault();
    if (!validateForm(form)) return;
    const payload = {
      propiedad_id: qs('#cu-propiedad').value || null,
      tipo_servicio_id: qs('#cu-tipo-servicio').value,
      codigo: qs('#cu-codigo').value.trim(),
      nombre: qs('#cu-nombre').value.trim() || null,
      nro_suministro: qs('#cu-suministro').value.trim() || null,
      notas: qs('#cu-notas').value || null,
    };
    const btn = qs('#btn-guardar-cuenta');
    setLoading(btn, true);
    try {
      const editingId = form.dataset.editingId;
      if (editingId) await updateCuentaServicio(editingId, payload); else await createCuentaServicio(payload);
      showToast('Cuenta de servicio guardada.', 'success');
      closeModal('modal-cuenta');
      await renderCuentas();
    } catch (err) {
      console.error(err);
      showToast('No se pudo guardar. ¿Ya existe una cuenta con ese código para esta propiedad y servicio?', 'error');
    } finally {
      setLoading(btn, false);
    }
  });
}

function openCuentaModal(cuenta = null) {
  const form = qs('#form-cuenta');
  form.reset();
  form.dataset.editingId = cuenta?.id ?? '';
  qs('#modal-cuenta-title').textContent = cuenta ? 'Editar cuenta de servicio' : 'Nueva cuenta de servicio';
  qs('#cu-propiedad').value = cuenta?.propiedad_id ?? '';
  qs('#cu-tipo-servicio').value = cuenta?.tipo_servicio_id ?? '';
  qs('#cu-codigo').value = cuenta?.codigo ?? '';
  qs('#cu-nombre').value = cuenta?.nombre ?? '';
  qs('#cu-suministro').value = cuenta?.nro_suministro ?? '';
  qs('#cu-notas').value = cuenta?.notas ?? '';
  openModal('modal-cuenta');
}

/* ================================== CÁLCULO ==================================== */
// Una propiedad puede tener varias cuentas del mismo servicio (ej. 3 cuentas
// de agua independientes) — cada recibo general se calcula por separado,
// solo contra los medidores que pertenecen a esa misma cuenta. Cada tarjeta
// de cuenta arma y confirma su propio detalle de forma independiente (antes
// había una sola variable compartida y un solo botón "Confirmar" para todo
// el panel, lo que hacía que calcular 2 cuentas seguidas solo guardara la
// última — la primera se perdía sin avisar).

function bindCalculo() {
  qs('#ca-propiedad')?.addEventListener('change', () => { qs('#calculo-resultado').innerHTML = ''; });
  qs('#btn-cargar-calculo')?.addEventListener('click', buscarRecibosCalculo);
  qs('#ca-periodo').value = periodoActual();
}

async function buscarRecibosCalculo() {
  const propiedadId = qs('#ca-propiedad').value;
  const tipoServicioId = qs('#ca-tipo-servicio').value;
  const periodo = qs('#ca-periodo').value;
  if (!propiedadId || !tipoServicioId || !periodo) {
    showToast('Selecciona propiedad, tipo de servicio y periodo.', 'error');
    return;
  }

  const contenedor = qs('#calculo-resultado');
  contenedor.innerHTML = '<div class="skeleton" style="height:80px;"></div>';

  try {
    const tipoServicio = tiposServicioCache.find((t) => t.id === tipoServicioId);
    const [recibos, calculos, detalleTodos, medidoresProp] = await Promise.all([
      listRecibosGenerales({ propiedadId }),
      listCalculosPeriodo({ propiedadId }),
      listDetalleCalculoPorPeriodo({ propiedadId, tipoServicioId, periodo }),
      listMedidores({ propiedadId, soloActivos: true }),
    ]);

    /**
     * Una cuenta "no reparte" cuando ninguna sección tiene medidor apuntándole.
     * Pasa con las cuentas que se registran solo para controlar el pago del
     * recibo general (el caso de LT07): no hay a quién prorratearle nada, así
     * que no tiene sentido que bloqueen la cobranza de las demás.
     * Se detecta solo, sin un campo extra que haya que acordarse de marcar.
     */
    const cuentasConMedidor = new Set(medidoresProp.filter((m) => m.cuenta_servicio_id).map((m) => m.cuenta_servicio_id));
    const noReparte = (r) => !!r.cuenta_servicio_id && !cuentasConMedidor.has(r.cuenta_servicio_id);
    const recibosDelPeriodo = recibos.filter((r) => r.tipo_servicio_id === tipoServicioId && r.periodo === periodo);
    if (!recibosDelPeriodo.length) {
      // Sin recibo del periodo: se estima con el recibo del mes anterior,
      // solo para ver importes (no se guarda ni se genera cobranza).
      const periodoPrev = periodoAnterior(periodo);
      const recibosPrev = recibos.filter((r) => r.tipo_servicio_id === tipoServicioId && r.periodo === periodoPrev);
      if (!recibosPrev.length) {
        contenedor.innerHTML = `<div class="card"><p>No hay ningún recibo general registrado para <strong>${tipoServicio?.nombre}</strong> en el periodo <strong>${periodo}</strong> (ni en el mes anterior <strong>${periodoPrev}</strong> para estimar). Regístralo primero en la pestaña "Recibos generales".</p></div>`;
        return;
      }
      contenedor.innerHTML = '';
      const totalPrev = recibosPrev.reduce((s, r) => s + Number(r.monto_total_recibo ?? 0), 0);
      contenedor.append(el('div', {
        style: 'background:#FEF3C7; border:1px solid #F59E0B; color:#92400E; border-radius:8px; padding:12px 16px; margin-bottom:12px;',
      }, [
        el('strong', {}, 'Cálculo ESTIMADO — solo referencial. '),
        `Aún no hay recibo general de ${tipoServicio?.nombre} para ${periodo}; se usa el recibo de ${periodoPrev} (${formatCurrency(totalPrev)}${recibosPrev.length > 1 ? ` en ${recibosPrev.length} cuentas` : ''}) con las lecturas de ${periodo}. `,
        'No se puede guardar el cálculo ni generar cobranzas hasta registrar el recibo del periodo en "Recibos generales".',
      ]));
      for (const recibo of recibosPrev) {
        const card = el('div', { class: 'card', style: 'margin-bottom:12px;' }, [
          el('p', { style: 'margin-bottom:8px;' }, [
            el('strong', {}, recibo.cuenta_servicio ? `Cuenta ${recibo.cuenta_servicio.codigo}${recibo.cuenta_servicio.nombre && recibo.cuenta_servicio.nombre !== recibo.cuenta_servicio.codigo ? ' · ' + recibo.cuenta_servicio.nombre : ''}` : 'Cuenta única de la propiedad'),
            ` — recibo ${periodoPrev}: ${formatCurrency(recibo.monto_total_recibo)}${recibo.precio_unitario ? ' · precio unit. ' + formatNumber(recibo.precio_unitario, 4) : ''}`,
          ]),
          el('div', { id: `calculo-detalle-${recibo.id}` }),
        ]);
        contenedor.append(card);
        await cargarDetalleRecibo(recibo, tipoServicio, { estimado: true });
      }
      return;
    }
    const calculadosIds = new Set(calculos.filter((c) => c.tipo_servicio_id === tipoServicioId && c.periodo === periodo).map((c) => c.recibo_general_id));

    contenedor.innerHTML = '';
    if (recibosDelPeriodo.length > 1) {
      contenedor.append(el('p', { style: 'margin-bottom:12px; color:var(--gray-500);' },
        `Esta propiedad tiene ${recibosDelPeriodo.length} cuentas de ${tipoServicio?.nombre} distintas en este periodo. Calcula cada una por separado y al final junta todo en una sola cobranza por inquilino.`));
    }
    recibosDelPeriodo.forEach((recibo) => {
      const yaCalculado = calculadosIds.has(recibo.id);
      const card = el('div', { class: 'card', style: 'margin-bottom:12px;' }, [
        el('p', { style: 'margin-bottom:8px;' }, [
          el('strong', {}, recibo.cuenta_servicio ? `Cuenta ${recibo.cuenta_servicio.codigo}${recibo.cuenta_servicio.nombre && recibo.cuenta_servicio.nombre !== recibo.cuenta_servicio.codigo ? ' · ' + recibo.cuenta_servicio.nombre : ''}` : 'Cuenta única de la propiedad'),
          ` — ${formatCurrency(recibo.monto_total_recibo)}${recibo.precio_unitario ? ' · precio unit. ' + formatNumber(recibo.precio_unitario, 4) : ''}`,
        ]),
      ]);
      if (yaCalculado) {
        card.append(el('span', { class: 'badge badge-disponible', style: 'margin-right:8px;' }, '✓ Ya calculado'));
        const btnDeshacer = el('button', { class: 'btn btn-tertiary btn-sm', 'data-admin-only': '' }, '↩ Deshacer cálculo');
        btnDeshacer.addEventListener('click', () => deshacerCalculo(recibo, btnDeshacer));
        card.append(btnDeshacer);
      } else if (noReparte(recibo)) {
        card.append(el('span', { class: 'badge badge-neutral', style: 'margin-right:8px;' }, 'Solo control de pago'));
        card.append(el('p', { style: 'color:var(--gray-500); margin-top:8px;' },
          'Ninguna sección tiene medidor en esta cuenta, así que no hay nada que prorratear. No bloquea la cobranza del periodo. Si debería repartirse, asígnale medidores en la pestaña "Medidores".'));
      } else {
        card.append(el('button', { class: 'btn btn-secondary btn-sm', onclick: () => cargarDetalleRecibo(recibo, tipoServicio) }, 'Calcular esta cuenta'));
      }
      card.append(el('div', { id: `calculo-detalle-${recibo.id}` }));
      contenedor.append(card);
    });

    // Paso final: juntar el detalle de todas las cuentas ya calculadas y
    // generar una sola cuota combinada por inquilino/sección.
    // Solo las cuentas que de verdad reparten pueden frenar la cobranza.
    const recibosQueReparten = recibosDelPeriodo.filter((r) => !noReparte(r));
    const soloControl = recibosDelPeriodo.filter(noReparte);
    const todasCalculadas = recibosQueReparten.every((r) => calculadosIds.has(r.id));
    const pendientesPorFacturar = detalleTodos.filter((d) => !d.cuota_id);
    const yaFacturado = detalleTodos.length > 0 && pendientesPorFacturar.length === 0;
    const secciones = new Set(pendientesPorFacturar.map((d) => d.seccion_id)).size;

    const cardFinal = el('div', { class: 'card', style: 'margin-top:8px; border-color:var(--primary);' }, [
      el('div', { class: 'card-title' }, '3. Generar la cobranza del periodo'),
    ]);
    if (yaFacturado) {
      cardFinal.append(el('p', {}, el('span', { class: 'badge badge-disponible' }, '✓ Cobranzas de este periodo ya generadas')));
    } else if (!todasCalculadas) {
      const faltan = recibosQueReparten.filter((r) => !calculadosIds.has(r.id)).length;
      cardFinal.append(el('p', { style: 'color:var(--gray-500);' }, `Falta calcular ${faltan} cuenta${faltan === 1 ? '' : 's'} de este periodo antes de poder generar la cobranza combinada.`));
    } else if (!pendientesPorFacturar.length) {
      cardFinal.append(el('p', { style: 'color:var(--gray-500);' }, 'No hay consumo calculado todavía para generar cobranzas (revisa que las lecturas existan).'));
    } else {
      cardFinal.append(el('p', { style: 'margin-bottom:8px;' }, `Todas las cuentas que se reparten están calculadas. Se generará 1 cuota por sección (${secciones} sección${secciones === 1 ? '' : 'es'} con consumo pendiente de facturar).`));
      if (soloControl.length) {
        // Se dice explícitamente: si en realidad faltaba asignar un medidor,
        // conviene enterarse acá y no cuando el inquilino reclame.
        cardFinal.append(el('p', { style: 'color:var(--gray-500); font-size:13px; margin-bottom:8px;' },
          `No se reparte${soloControl.length === 1 ? '' : 'n'} ${soloControl.length} cuenta${soloControl.length === 1 ? '' : 's'} (${soloControl.map((r) => r.cuenta_servicio?.codigo ?? '—').join(', ')}): sin medidores asignados, se registra${soloControl.length === 1 ? '' : 'n'} solo para controlar el pago del recibo.`));
      }
      cardFinal.append(el('button', { class: 'btn btn-primary', id: 'btn-generar-cobranzas', onclick: () => generarCobranzas(propiedadId, tipoServicioId, periodo, tipoServicio, secciones) }, 'Generar cobranzas del periodo'));
    }
    contenedor.append(cardFinal);

    // Vista previa del cuadro de consumo por inquilino — el mismo cuadro que
    // se le presenta para que pague, se pueda o no generar la cobranza
    // todavía (útil para revisar antes de confirmar, y sigue disponible
    // después para volver a descargar la imagen).
    if (todasCalculadas) {
      const cardPreview = el('div', { class: 'card', style: 'margin-top:16px;' }, [
        el('div', { class: 'card-title' }, 'Vista previa: cuadro de consumo por inquilino'),
        el('p', { style: 'color:var(--gray-500); margin-bottom:12px;' }, 'Así se le presenta el consumo a cada inquilino para que pague. El precio unitario ya aplicado es el que se confirmó en cada cuenta arriba.'),
      ]);
      const previewWrap = el('div');
      cardPreview.append(previewWrap);
      contenedor.append(cardPreview);
      await renderVistaPreviaCuadros(previewWrap, propiedadId, tipoServicioId, periodo);
    }
  } catch (err) {
    console.error(err);
    showToast('No se pudo buscar los recibos del periodo.', 'error');
  }
}

// Deshace el cálculo confirmado de una cuenta (para corregir una lectura y
// recalcular) — bloqueado en el servidor si esa cuenta ya está incluida en
// una cuota de cobranza generada; en ese caso hay que eliminar esa cuota
// primero desde Cobranzas y Pagos.
async function deshacerCalculo(recibo, btn) {
  if (!confirmAction('¿Deshacer el cálculo confirmado de esta cuenta? Se borrará el detalle guardado y tendrás que volver a calcularla. No se puede deshacer si ya está incluida en una cobranza generada.')) return;
  setLoading(btn, true, 'Deshaciendo…');
  try {
    await deshacerCalculoServicio(recibo.id);
    showToast('Cálculo deshecho. Ya puedes corregir la lectura y volver a calcular esta cuenta.', 'success');
    await buscarRecibosCalculo();
  } catch (err) {
    console.error(err);
    showToast(err.message ?? 'No se pudo deshacer el cálculo.', 'error');
    setLoading(btn, false);
  }
}

async function generarCobranzas(propiedadId, tipoServicioId, periodo, tipoServicio, secciones) {
  if (!confirmAction(`Se generará 1 cuota combinada de ${tipoServicio?.nombre} por cada una de las ${secciones} secciones con consumo pendiente. ¿Confirmar?`)) return;
  const btn = qs('#btn-generar-cobranzas');
  setLoading(btn, true, 'Generando…');
  try {
    const n = await generarCobranzasServicio({ propiedadId, tipoServicioId, periodo });
    showToast(`${n} cuota(s) generada(s). Ya están disponibles en Cobranzas y Pagos.`, 'success');
    await buscarRecibosCalculo();
  } catch (err) {
    console.error(err);
    showToast(err.message?.includes('Faltan') ? err.message : 'No se pudo generar la cobranza.', 'error');
  } finally {
    setLoading(btn, false);
  }
}

async function cargarDetalleRecibo(recibo, tipoServicio, { estimado = false } = {}) {
  const propiedadId = qs('#ca-propiedad').value;
  const tipoServicioId = qs('#ca-tipo-servicio').value;
  const periodo = qs('#ca-periodo').value;
  const contenedorDetalle = qs(`#calculo-detalle-${recibo.id}`);
  contenedorDetalle.innerHTML = '<div class="skeleton" style="height:60px; margin-top:8px;"></div>';

  try {
    const cuentaId = recibo.cuenta_servicio_id ?? null;
    const [secciones, medidoresPropiedad, contratos] = await Promise.all([
      listSeccionesPorPropiedad(propiedadId),
      listMedidores({ propiedadId, soloActivos: true }), // los desactivados no entran al cálculo ni cuentan como "falta lectura"
      listContratosAlquiler({}),
    ]);
    // Inquilino por sección — un contrato ya puede cubrir varias secciones
    // (ver contratos_alquiler_secciones), así que se recorren TODAS las que
    // trae cada contrato, no solo su seccion_id "principal".
    const inquilinoPorSeccion = buildInquilinoPorSeccion(contratos);
    // Montos fijos definidos en el contrato de alquiler vigente de cada
    // sección (ej. locales de Edificio Polonia sin medidor propio) — se
    // consultan una sola vez para todas las secciones de la propiedad. Un
    // mismo contrato puede cubrir VARIAS secciones (ej. un inquilino que
    // toma 2-3 pisos bajo un solo contrato + adendas), en cuyo caso el monto
    // fijo pactado es UNO SOLO para todo el contrato y se reparte en partes
    // iguales entre las secciones de ese contrato que no tienen medidor
    // propio de ese servicio (ver buscarMontoFijoSeccion más abajo).
    let contratosServiciosFijos = [];
    try {
      contratosServiciosFijos = await listContratosVigentesConServiciosFijos(secciones.map((s) => s.id));
    } catch (err) {
      console.error(err);
    }
    function buscarMontoFijoSeccion(seccionId, tipoServicioId) {
      const contrato = contratosServiciosFijos.find((c) => c.seccionIds.includes(seccionId) && c.serviciosFijos.has(tipoServicioId));
      if (!contrato) return null;
      const montoTotal = contrato.serviciosFijos.get(tipoServicioId);
      const seccionesSinMedidor = contrato.seccionIds.filter((id) => !medidoresPropiedad.some((m) => !m.es_general && !m.es_compartido && m.tipo_servicio_id === tipoServicioId && m.seccion_id === id));
      const n = seccionesSinMedidor.length || 1;
      return Math.round((montoTotal / n) * 100) / 100;
    }

    // Detalle propio de ESTA cuenta — vive solo dentro de esta función, no
    // se comparte con otras tarjetas de cuenta. `filasInfo` guarda datos
    // puros (no nodos) para poder re-renderizar la tabla cada vez que el
    // usuario edite el precio unitario, sin repetir las consultas.
    const detalle = [];
    const filasInfo = [];

    // Medidores compartidos (ej. un baño común entre 2 locales): una sola
    // lectura, pero el consumo se reparte por porcentaje entre varias
    // secciones. Se procesan primero y sus secciones se marcan como
    // "cubiertas" para que el loop normal de abajo no las vuelva a tocar.
    const seccionesCubiertasPorCompartido = new Set();
    const medidoresCompartidos = medidoresPropiedad.filter((m) => m.es_compartido && m.tipo_servicio_id === tipoServicioId && (m.cuenta_servicio_id ?? null) === cuentaId);
    for (const m of medidoresCompartidos) {
      const reparto = m.medidores_reparto ?? [];
      if (!reparto.length) continue;
      const lecturas = await listLecturas({ medidorId: m.id, periodo });
      const lectura = lecturas[0];
      reparto.forEach((r) => seccionesCubiertasPorCompartido.add(r.seccion_id));
      if (!lectura) {
        reparto.forEach((r) => {
          filasInfo.push({ seccionNombre: r.seccion?.nombre ?? '—', inquilinoNombre: inquilinoPorSeccion.get(r.seccion_id) ?? '—', metodoLabel: `Medidor compartido (${m.codigo_medidor || 'sin código'}, ${r.porcentaje}%)`, ok: false, detalleIndex: null });
        });
        continue;
      }
      reparto.forEach((r) => {
        const consumoProrateado = Number((Number(lectura.consumo_calculado) * (Number(r.porcentaje) / 100)).toFixed(3));
        const idx = detalle.length;
        detalle.push({ seccion_id: r.seccion_id, metodo: 'medidor', lectura_id: lectura.id, consumo: consumoProrateado });
        filasInfo.push({
          seccionNombre: r.seccion?.nombre ?? '—',
          inquilinoNombre: inquilinoPorSeccion.get(r.seccion_id) ?? '—',
          metodoLabel: `Medidor compartido (${m.codigo_medidor || 'sin código'}, ${r.porcentaje}%)`,
          consumoLabel: `${formatNumber(consumoProrateado, 3)} ${tipoServicio?.unidad_medida ?? ''} (de ${formatNumber(lectura.consumo_calculado, 3)} total)`,
          consumo: consumoProrateado, ok: true, esMedidor: true, detalleIndex: idx,
          seccionId: r.seccion_id, lectura, medidor: m,
        });
      });
    }

    for (const s of secciones) {
      // Una sección puede tener MÁS de un medidor del mismo servicio si sus
      // lavados/tomas están repartidos entre distintas cuentas (ej. Lavadero
      // 2 con un medidor de la cuenta Lt14 y otro de la cuenta Lt15) — o
      // incluso MÁS DE UN medidor propio de la MISMA cuenta (ej. Lavadero 1
      // con "Tanques Lt7" y "Baño Lt7", ambos de la cuenta LT07). Por eso se
      // filtran TODOS los que pertenecen a la cuenta que se está calculando
      // (no solo el primero que salga) y se procesan uno por uno.
      // OJO: una sección puede tener a la vez un medidor PROPIO y aportar a
      // un medidor COMPARTIDO (ej. Lavadero 3 con su Lt14 propio + su parte
      // del baño compartido) — antes, si la sección estaba "cubierta" por un
      // compartido se saltaba entera y su medidor propio nunca se procesaba.
      // El filtro de abajo ya excluye los compartidos (!m.es_compartido), así
      // que no hace falta (ni conviene) saltar la sección completa aquí.
      const medidoresSeccion = medidoresPropiedad.filter((m) => !m.es_general && !m.es_compartido && m.tipo_servicio_id === tipoServicioId && m.seccion_id === s.id);
      const medidoresDeEstaCuenta = medidoresSeccion.filter((m) => (m.cuenta_servicio_id ?? null) === cuentaId);
      if (medidoresSeccion.length) {
        if (!medidoresDeEstaCuenta.length) continue; // todos sus medidores pertenecen a otra(s) cuenta(s)
        const hayVarios = medidoresDeEstaCuenta.length > 1;
        for (const medidorDeEstaCuenta of medidoresDeEstaCuenta) {
          const etiquetaMedidor = `Medidor propio${hayVarios ? ` (${medidorDeEstaCuenta.codigo_medidor || 'sin código'})` : ''}`;
          const lecturas = await listLecturas({ medidorId: medidorDeEstaCuenta.id, periodo });
          const lectura = lecturas[0];
          if (!lectura) {
            filasInfo.push({ seccionNombre: s.nombre, inquilinoNombre: inquilinoPorSeccion.get(s.id) ?? '—', metodoLabel: etiquetaMedidor, ok: false, detalleIndex: null });
            continue;
          }
          const idx = detalle.length;
          detalle.push({ seccion_id: s.id, metodo: 'medidor', lectura_id: lectura.id, consumo: Number(lectura.consumo_calculado) });
          filasInfo.push({
            seccionNombre: s.nombre, inquilinoNombre: inquilinoPorSeccion.get(s.id) ?? '—', metodoLabel: etiquetaMedidor,
            consumoLabel: `${formatNumber(lectura.consumo_calculado, 3)} ${tipoServicio?.unidad_medida ?? ''}`,
            consumo: Number(lectura.consumo_calculado), ok: true, esMedidor: true, detalleIndex: idx,
            seccionId: s.id, lectura, medidor: medidorDeEstaCuenta,
          });
        }
      } else if (seccionesCubiertasPorCompartido.has(s.id)) {
        // No tiene medidor propio, pero ya recibió su parte de un medidor
        // compartido arriba — no hace falta ninguna fila adicional.
        continue;
      } else if (buscarMontoFijoSeccion(s.id, tipoServicioId) != null) {
        // Sección sin medidor cuyo contrato de alquiler vigente estipula un
        // monto fijo mensual para este servicio (ej. locales de Edificio
        // Polonia). Prioridad sobre la tarifa fija global porque es un dato
        // negociado por contrato, no un default igual para todos. Si el
        // contrato cubre varias secciones, el monto ya viene prorrateado.
        const montoFijo = buscarMontoFijoSeccion(s.id, tipoServicioId);
        const idx = detalle.length;
        detalle.push({ seccion_id: s.id, metodo: 'monto_fijo', n_personas: 1, tarifa_por_persona: montoFijo });
        filasInfo.push({ seccionNombre: s.nombre, inquilinoNombre: inquilinoPorSeccion.get(s.id) ?? '—', metodoLabel: 'Monto fijo (contrato)', ok: true, esMedidor: false, esMontoFijo: true, detalleIndex: idx, seccionId: s.id });
      } else if (!cuentaId && tipoServicio?.permite_tarifa_fija_por_persona) {
        // Tarifa fija solo aplica cuando la propiedad tiene una sola cuenta
        // por servicio — con varias cuentas no hay forma de saber a cuál
        // pertenece una sección sin medidor propio.
        const idx = detalle.length;
        detalle.push({ seccion_id: s.id, metodo: 'tarifa_fija_por_persona', n_personas: 1, tarifa_por_persona: Number(tipoServicio.tarifa_por_persona_default ?? 0) });
        filasInfo.push({ seccionNombre: s.nombre, inquilinoNombre: inquilinoPorSeccion.get(s.id) ?? '—', metodoLabel: 'Tarifa fija por persona', ok: true, esMedidor: false, detalleIndex: idx, seccionId: s.id });
      } else if (!cuentaId) {
        filasInfo.push({ seccionNombre: s.nombre, inquilinoNombre: inquilinoPorSeccion.get(s.id) ?? '—', metodoLabel: 'No prorrateable', ok: false, detalleIndex: null });
      }
      // si cuentaId existe y la sección no tiene medidor de ninguna cuenta, no
      // pertenece a este recibo — se omite sin mostrar fila.
    }

    contenedorDetalle.innerHTML = '';
    if (!filasInfo.length) {
      contenedorDetalle.append(el('p', { style: 'color:var(--gray-500); margin-top:8px;' }, 'Ninguna sección reparte en esta cuenta todavía. Hay dos formas: asignarle un medidor en la pestaña "Medidores", o pactar un monto fijo mensual del servicio en la ficha del contrato de alquiler (caso de los inmuebles sin medidor por inquilino).'));
      return;
    }

    // El precio unitario se calcula del recibo general (mismo cálculo que
    // hace el RPC en el servidor), pero NUNCA se cobra por debajo del precio
    // por defecto configurado en ⚙️ Configuración — ese valor es un piso
    // mínimo (ej. si el recibo sale más barato ese mes, igual se respeta la
    // tarifa mínima pactada). Siempre se usa el MAYOR de los dos, y se avisa
    // cuál de los dos ganó para que quede claro por qué se ve ese número.
    const precioRecibo = recibo.precio_unitario != null
      ? Number(recibo.precio_unitario)
      : (Number(recibo.consumo_total_recibo) > 0 ? Math.round((recibo.monto_total_recibo / recibo.consumo_total_recibo) * 10000) / 10000 : 0);
    const cfg = await getConfiguracionCacheada();
    const nombreServicio = (tipoServicio?.nombre ?? '').toLowerCase();
    let precioConfig = null;
    if (nombreServicio.includes('agua') && cfg?.precio_default_agua_m3 != null) precioConfig = Number(cfg.precio_default_agua_m3);
    else if (nombreServicio.includes('luz') && cfg?.precio_default_luz_kwh != null) precioConfig = Number(cfg.precio_default_luz_kwh);

    let precioDefault, origenPrecio; // origenPrecio: 'recibo' | 'config'
    if (precioConfig != null && precioConfig > precioRecibo) {
      precioDefault = precioConfig;
      origenPrecio = 'config';
    } else if (precioRecibo > 0) {
      precioDefault = precioRecibo;
      origenPrecio = 'recibo';
    } else {
      precioDefault = precioConfig ?? 0;
      origenPrecio = precioConfig != null ? 'config' : null;
    }
    let precioActual = precioDefault;
    // Columna "Precio" por medidor: cada fila puede tener su propio precio
    // S/ por unidad (por si un medidor específico tiene una tarifa distinta
    // a la del recibo general) — null significa "usa el precio general de
    // arriba". Se puede ocultar/mostrar desde el menú de 3 puntos.
    let mostrarColumnaPrecio = true;
    filasInfo.forEach((f) => { if (f.esMedidor) f.precioOverride = null; });

    const tablaWrap = el('div', { class: 'table-wrap', style: 'margin-top:10px;' });
    const totalEl = el('div', { style: 'text-align:right; margin-top:8px; font-weight:600;' });

    function precioDeFila(f) {
      return f.precioOverride != null ? f.precioOverride : precioActual;
    }

    function renderTabla() {
      const NCOLS = mostrarColumnaPrecio ? 7 : 6;
      const filas = filasInfo.map((f) => {
        if (!f.ok) {
          const celdas = [
            el('td', {}, f.seccionNombre), el('td', {}, f.inquilinoNombre ?? '—'), el('td', {}, f.metodoLabel), el('td', {}, '—'),
          ];
          if (mostrarColumnaPrecio) celdas.push(el('td', {}, '—'));
          celdas.push(el('td', {}, '—'), el('td', {}, el('span', { class: 'badge badge-vencida' }, 'Falta lectura del periodo')));
          return el('tr', {}, celdas);
        }
        const item = f.detalleIndex != null ? detalle[f.detalleIndex] : null;
        const precioFila = precioDeFila(f);
        const monto = f.esMedidor
          ? Math.round(f.consumo * precioFila * 100) / 100
          : Math.round((item?.n_personas ?? 0) * (item?.tarifa_por_persona ?? 0) * 100) / 100;
        const celdas = [
          el('td', {}, f.seccionNombre),
          el('td', {}, f.inquilinoNombre ?? '—'),
          el('td', {}, f.metodoLabel),
          el('td', {}, f.esMedidor ? f.consumoLabel : (f.esMontoFijo ? [
            'S/ ',
            el('input', { type: 'number', min: '0', step: '0.01', value: String(item.tarifa_por_persona), style: 'width:90px; display:inline-block;', onchange: (evt) => { item.tarifa_por_persona = Number(evt.target.value); renderTabla(); } }),
            ' /mes',
          ] : [
            el('input', { type: 'number', min: '0', value: String(item.n_personas), style: 'width:60px; display:inline-block;', onchange: (evt) => { item.n_personas = Number(evt.target.value); renderTabla(); } }),
            ' pers. × ',
            el('input', { type: 'number', min: '0', step: '0.01', value: String(item.tarifa_por_persona), style: 'width:80px; display:inline-block;', onchange: (evt) => { item.tarifa_por_persona = Number(evt.target.value); renderTabla(); } }),
          ])),
        ];
        if (mostrarColumnaPrecio) {
          celdas.push(el('td', {}, f.esMedidor
            ? el('input', {
                type: 'number', min: '0', step: '0.0001', value: String(precioFila), style: 'width:90px;',
                title: f.precioOverride != null ? 'Precio propio de este medidor (distinto al general)' : 'Usa el precio general — cámbialo para fijar uno propio de este medidor',
                onchange: (evt) => { f.precioOverride = evt.target.value === '' ? null : Number(evt.target.value); renderTabla(); },
              })
            : '—'));
        }
        celdas.push(
          el('td', { style: 'text-align:right; font-weight:600;' }, formatCurrency(monto)),
          el('td', {}, '✓ listo'),
        );
        return el('tr', {}, celdas);
      });
      const headers = [el('th', {}, 'Sección'), el('th', {}, 'Inquilino'), el('th', {}, 'Método'), el('th', {}, 'Consumo / detalle')];
      if (mostrarColumnaPrecio) headers.push(el('th', {}, `Precio S/ / ${tipoServicio?.unidad_medida || 'u.'}`));
      headers.push(el('th', {}, 'Monto'), el('th', {}, ''));
      tablaWrap.innerHTML = '';
      tablaWrap.append(el('table', { class: 'data-table' }, [
        el('thead', {}, [el('tr', {}, headers)]),
        el('tbody', {}, filas),
      ]));
      const totalCalc = filasInfo.filter((f) => f.ok).reduce((s, f) => {
        const item = f.detalleIndex != null ? detalle[f.detalleIndex] : null;
        return s + (f.esMedidor ? f.consumo * precioDeFila(f) : (item?.n_personas ?? 0) * (item?.tarifa_por_persona ?? 0));
      }, 0);
      totalEl.textContent = `Total de esta cuenta${estimado ? ' (estimado)' : ''}: ${formatCurrency(totalCalc)}`;
      if (estimado) renderCuadrosEstimados();
    }

    // Modo estimado: los cuadros se arman en memoria con las lecturas del
    // periodo y el precio del recibo anterior — nada se guarda en la BD.
    const cuadrosWrap = el('div', { style: 'margin-top:16px;' });
    const colorLineasEst = estimado ? await getColorLineasTabla() : null;
    const propiedadNombreEst = qs('#ca-propiedad')?.selectedOptions?.[0]?.textContent?.trim() ?? '—';
    function renderCuadrosEstimados() {
      const grupos = new Map();
      for (const f of filasInfo) {
        if (!f.ok) continue;
        const item = f.detalleIndex != null ? detalle[f.detalleIndex] : null;
        if (!grupos.has(f.seccionId)) {
          grupos.set(f.seccionId, {
            seccionId: f.seccionId, seccionNombre: f.seccionNombre, propiedadNombre: propiedadNombreEst,
            inquilinoNombre: f.inquilinoNombre && f.inquilinoNombre !== '—' ? f.inquilinoNombre : null,
            tipoServicioNombre: tipoServicio?.nombre ?? 'Servicio', unidadMedida: tipoServicio?.unidad_medida ?? '',
            periodo: `${periodo} (ESTIMADO)`, filas: [], total: 0,
          });
        }
        const g = grupos.get(f.seccionId);
        const codigo = f.medidor?.codigo_medidor || recibo.cuenta_servicio?.codigo || '—';
        let subtotal; let fila;
        if (f.esMedidor) {
          const precio = precioDeFila(f);
          subtotal = Math.round(f.consumo * precio * 100) / 100;
          fila = {
            etiqueta: codigo, codigo, seccionNombre: f.seccionNombre, metodo: 'medidor',
            fechaLecturaAnterior: f.lectura?.fecha_lectura_anterior ?? null, fechaLectura: f.lectura?.fecha_lectura ?? null,
            lecturaAnterior: f.lectura?.lectura_anterior ?? null, lecturaActual: f.lectura?.lectura_actual ?? null,
            consumo: f.consumo, precioUnitario: precio, subtotal,
          };
        } else {
          subtotal = Math.round((item?.n_personas ?? 0) * (item?.tarifa_por_persona ?? 0) * 100) / 100;
          fila = {
            etiqueta: codigo, codigo, seccionNombre: f.seccionNombre, metodo: item?.metodo,
            nPersonas: item?.n_personas, tarifaPorPersona: item?.tarifa_por_persona, subtotal,
          };
        }
        g.filas.push(fila);
        g.total += subtotal;
      }
      cuadrosWrap.innerHTML = '';
      cuadrosWrap.append(el('div', { style: 'font-weight:600; margin-bottom:8px;' }, 'Vista previa estimada: cuadros por inquilino'));
      [...grupos.values()].forEach((g) => {
        cuadrosWrap.append(el('div', { style: 'margin-bottom:16px;' }, [buildCuadroConsumoEl(g, { colorLineas: colorLineasEst })]));
      });
    }

    // Menú "⋮" (esquina superior derecha de la tabla) para ocultar/mostrar
    // la columna de precio por medidor sin estorbar cuando no hace falta.
    const menuDropdown = el('div', {
      style: 'display:none; position:absolute; right:0; top:100%; margin-top:4px; background:#fff; border:1px solid var(--gray-300); border-radius:8px; box-shadow:var(--shadow-md); z-index:20; min-width:220px;',
    });
    function actualizarMenuTexto() {
      menuDropdown.innerHTML = '';
      menuDropdown.append(el('button', {
        type: 'button',
        class: 'btn btn-tertiary btn-sm',
        style: 'width:100%; justify-content:flex-start; border:none; border-radius:0;',
        onclick: () => { mostrarColumnaPrecio = !mostrarColumnaPrecio; actualizarMenuTexto(); renderTabla(); menuDropdown.style.display = 'none'; },
      }, mostrarColumnaPrecio ? 'Ocultar columna de precio' : 'Mostrar columna de precio'));
    }
    actualizarMenuTexto();
    const menuBtn = el('button', {
      type: 'button', class: 'btn btn-tertiary btn-sm', title: 'Opciones de la tabla',
      style: 'padding:4px 10px; font-size:16px; line-height:1;',
      onclick: (evt) => { evt.stopPropagation(); menuDropdown.style.display = menuDropdown.style.display === 'none' ? 'block' : 'none'; },
    }, '⋮');
    document.addEventListener('click', () => { menuDropdown.style.display = 'none'; });

    contenedorDetalle.append(
      el('div', { style: 'display:flex; align-items:flex-start; justify-content:space-between; gap:8px; margin-bottom:4px; position:relative; flex-wrap:wrap;' }, [
        el('div', {}, [
          el('div', { style: 'display:flex; align-items:center; gap:8px;' }, [
            el('label', { style: 'font-size:13px; color:var(--gray-500);' }, `Precio S/ por ${tipoServicio?.unidad_medida || 'unidad'} (editable, viene del recibo general):`),
            el('input', {
              type: 'number', min: '0', step: '0.0001', value: String(precioDefault), style: 'width:110px;',
              onchange: (evt) => { precioActual = Number(evt.target.value) || 0; renderTabla(); },
            }),
          ]),
          // Nunca se cobra por debajo del piso de Configuración — este hint
          // muestra ambos valores y cuál de los dos ganó (el mayor), para
          // que no parezca un número sacado de la nada.
          precioConfig != null ? el('div', { style: 'font-size:12px; margin-top:4px;' }, [
            el('span', { style: 'color:var(--gray-500);' }, `Recibo: S/ ${formatNumber(precioRecibo, 4)} · Config: S/ ${formatNumber(precioConfig, 4)} → `),
            el('span', {
              style: `display:inline-block; background:${origenPrecio === 'config' ? '#FEF3C7' : '#DCFCE7'}; color:${origenPrecio === 'config' ? '#92400E' : '#166534'}; padding:2px 8px; border-radius:999px; font-weight:600;`,
            }, `usando ${origenPrecio === 'config' ? 'precio de Configuración' : 'precio del recibo'} (el mayor)`),
          ]) : null,
        ]),
        el('div', { style: 'position:relative;' }, [menuBtn, menuDropdown]),
      ]),
      tablaWrap,
      totalEl,
      ...(estimado ? [cuadrosWrap] : []),
    );
    renderTabla();

    if (detalle.length && !estimado) {
      const btnConfirmar = el('button', { class: 'btn btn-primary btn-sm', style: 'margin-top:12px;', 'data-admin-only': '' }, 'Confirmar cálculo de esta cuenta');
      btnConfirmar.addEventListener('click', () => {
        // Antes de enviar, se fija en cada ítem de medidor el precio con el
        // que realmente se calculó su fila (propio si lo editó, general si
        // no) — así el servidor guarda y cobra exactamente lo que se vio en
        // la vista previa, no un precio único para toda la cuenta.
        filasInfo.forEach((f) => {
          if (f.esMedidor && f.detalleIndex != null) detalle[f.detalleIndex].precio_unitario = precioDeFila(f);
        });
        confirmarCalculoRecibo(recibo, detalle, () => precioActual, btnConfirmar);
      });
      contenedorDetalle.append(btnConfirmar);
    }
  } catch (err) {
    console.error(err);
    showToast('No se pudo preparar el cálculo de esta cuenta.', 'error');
  }
}

async function confirmarCalculoRecibo(recibo, detalle, getPrecioActual, btn) {
  if (!detalle.length) return;
  if (!confirmAction(`Se guardará el consumo calculado de esta cuenta para ${detalle.length} sección(es). Cuando calcules todas las cuentas de este periodo podrás generar la cobranza combinada. ¿Confirmar?`)) return;
  setLoading(btn, true, 'Calculando…');
  try {
    await calcularPeriodoServicio({
      propiedadId: qs('#ca-propiedad').value,
      tipoServicioId: qs('#ca-tipo-servicio').value,
      periodo: qs('#ca-periodo').value,
      reciboGeneralId: recibo.id,
      detalles: detalle,
      precioUnitario: getPrecioActual(),
    });
    showToast('Cuenta calculada. Cuando termines todas las cuentas del periodo, genera la cobranza combinada abajo.', 'success');
    await buscarRecibosCalculo();
  } catch (err) {
    console.error(err);
    showToast(err.message?.includes('Ya existe') ? 'Ya existe un cálculo confirmado para este recibo.' : 'No se pudo confirmar el cálculo.', 'error');
    setLoading(btn, false);
  }
}

/* ---------------------- Vista previa: cuadro de consumo ---------------------- */
// Se muestra cuando todas las cuentas del periodo ya están calculadas (con
// o sin cobranza generada todavía) — es el mismo cuadro que se le presenta
// al inquilino para que pague, combinando todas sus cuentas por sección.
async function renderVistaPreviaCuadros(contenedor, propiedadId, tipoServicioId, periodo) {
  contenedor.innerHTML = '<div class="skeleton" style="height:60px;"></div>';
  try {
    const [detalleRows, colorLineas] = await Promise.all([
      listDetalleCalculoConLecturas({ propiedadId, tipoServicioId, periodo }),
      getColorLineasTabla(),
    ]);
    const grupos = agruparDetalleParaCuadro(detalleRows);
    contenedor.innerHTML = '';
    if (!grupos.length) {
      contenedor.append(el('p', { style: 'color:var(--gray-500);' }, 'No hay detalle calculado todavía.'));
      return;
    }
    grupos.forEach((grupo, i) => {
      const cuadroId = `cuadro-consumo-preview-${i}`;
      const cuadroEl = buildCuadroConsumoEl(grupo, { colorLineas });
      cuadroEl.id = cuadroId;
      const btnDescargar = el('button', { class: 'btn btn-tertiary btn-sm', style: 'margin-top:8px;' }, '📷 Descargar imagen');
      btnDescargar.addEventListener('click', async () => {
        setLoading(btnDescargar, true, 'Generando…');
        try {
          await descargarCuadroComoImagen(cuadroEl, `cuadro-${grupo.tipoServicioNombre}-${grupo.seccionNombre}-${grupo.periodo}`.replace(/\s+/g, '-').toLowerCase());
        } catch (err) {
          console.error(err);
          showToast(err.message ?? 'No se pudo generar la imagen.', 'error');
        } finally {
          setLoading(btnDescargar, false);
        }
      });
      contenedor.append(el('div', { style: 'margin-bottom:16px;' }, [cuadroEl, btnDescargar]));
    });
  } catch (err) {
    console.error(err);
    contenedor.innerHTML = '<p style="color:var(--color-danger);">No se pudo cargar la vista previa del cuadro de consumo.</p>';
  }
}

main();
