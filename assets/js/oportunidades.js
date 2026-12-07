/**
 * oportunidades.js — Módulo Oportunidades (Fase 4): embudo comercial de
 * venta y alquiler (prospecto -> visita agendada -> negociación ->
 * separación -> firma de contrato -> cerrado / perdido). Al cerrar una
 * oportunidad se puede vincular al contrato real ya creado en Contratos.
 */
import { initShell } from './main.js';
import {
  listOportunidades, getOportunidad, createOportunidad, updateOportunidad, deleteOportunidad,
  listSeccionesDisponibles, listPersonas, getCatalogo,
} from './supabase-data.js';
import { qs, qsa, el, formatDate, badgeHtml, showToast, openModal, closeModal, validateForm, setLoading, confirmAction, debounce } from './utils.js';
import { isAdmin } from './auth.js';
import { abrirPublicacion } from './publicacion-ui.js';
import { cargarCategorias, abrirSubida, abrirVistaPrevia, descargarDocumento, etiquetaCategoria, iconoCategoria, fmtTamano } from './documentos-ui.js';
import { listDocumentos, getPublicacion } from './supabase-data.js';

let profile = null;
let activeTipo = 'venta';

// Las etapas dependen del tipo: en alquiler no hay "separación", hay "evaluación del inquilino"
// (donde se revisan DNIs, documentos y aval). Se valida en la app, no con CHECK por tipo.
const ETAPAS = {
  venta: ['prospecto', 'visita_agendada', 'negociacion', 'separacion', 'firma_contrato', 'cerrado', 'perdido'],
  alquiler: ['prospecto', 'visita_agendada', 'negociacion', 'evaluacion_inquilino', 'firma_contrato', 'cerrado', 'perdido'],
};
const etapasDe = (tipo, actual = null) => {
  const l = ETAPAS[tipo] ?? ETAPAS.venta;
  return actual && !l.includes(actual) ? [...l, actual] : l;
};

async function main() {
  profile = await initShell('oportunidades');
  if (!profile) return;

  llenarFiltroEtapa();
  bindTabs();
  bindToolbar();
  bindForm();
  await refresh();
}

function bindTabs() {
  qsa('.tab-btn[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTipo = btn.dataset.tab;
      qsa('.tab-btn[data-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      llenarFiltroEtapa();
      refresh();
    });
  });
}

function llenarFiltroEtapa() {
  const sel = qs('#filter-etapa');
  if (!sel) return;
  sel.innerHTML = '<option value="">Todas las etapas</option>';
  etapasDe(activeTipo).forEach((et) => sel.append(el('option', { value: et }, ETAPA_LABEL(et))));
}

function bindToolbar() {
  qs('#btn-nueva-oportunidad')?.addEventListener('click', () => openModalOportunidad());
  qs('#search-input')?.addEventListener('input', debounce(refresh, 350));
  qs('#filter-etapa')?.addEventListener('change', refresh);
}

async function refresh() {
  const tbody = qs('#oportunidades-tbody');
  const search = qs('#search-input')?.value ?? '';
  const etapa = qs('#filter-etapa')?.value ?? '';
  try {
    const oportunidades = await listOportunidades({ tipoOperacion: activeTipo, etapa, search });
    tbody.innerHTML = '';
    if (!oportunidades.length) {
      tbody.append(el('tr', {}, [el('td', { colspan: '6' }, [
        el('div', { class: 'empty-state' }, [el('div', { class: 'icon' }, '🎯'), el('p', {}, 'Sin oportunidades registradas todavía.')]),
      ])]));
      return;
    }
    oportunidades.forEach((o) => tbody.append(renderRow(o)));
  } catch (err) {
    console.error(err);
    showToast('No se pudieron cargar las oportunidades.', 'error');
  }
}

function renderRow(o) {
  const inmueble = o.seccion ? `${o.seccion.propiedades?.nombre_referencial ?? ''} · ${o.seccion.nombre}` : '—';
  const etapaSelect = el('select', { style: 'font-size:12px; padding:4px 6px;', onchange: (evt) => cambiarEtapa(o, evt.target.value) },
    etapasDe(o.tipo_operacion, o.etapa).map((et) => el('option', { value: et, ...(et === o.etapa ? { selected: '' } : {}) }, ETAPA_LABEL(et))));
  const esAlq = o.tipo_operacion === 'alquiler';
  return el('tr', {}, [
    el('td', {}, [el('div', { style: 'font-weight:600;' }, o.persona?.nombre ?? '—'), o.persona?.telefono ? el('div', { style: 'font-size:12px; color:var(--gray-500);' }, o.persona.telefono) : null]),
    el('td', {}, inmueble),
    el('td', {}, o.fuente || '—'),
    el('td', {}, isAdmin(profile) ? etapaSelect : el('span', { html: badgeHtml(o.etapa) })),
    el('td', {}, formatDate(o.updated_at)),
    el('td', { class: 'actions', style: 'white-space:nowrap;' }, [
      esAlq ? el('button', { class: 'btn btn-tertiary btn-sm', title: 'Ficha de publicación del aviso (Marketplace)', onclick: () => abrirPublicacion(o, refresh) }, '📣 Publicación') : null,
      esAlq ? el('button', { class: `btn ${o.etapa === 'evaluacion_inquilino' ? 'btn-secondary' : 'btn-tertiary'} btn-sm`, title: 'Documentos del inquilino (DNI, aval, contrato…)', onclick: () => abrirDocsInquilino(o) }, '📁 Documentos') : null,
      el('button', { class: 'btn btn-tertiary btn-sm', 'data-admin-only': '', onclick: () => editOportunidad(o.id) }, 'Editar'),
      el('button', { class: 'btn btn-tertiary btn-sm', 'data-admin-only': '', onclick: () => handleDelete(o) }, '🗑️'),
    ]),
  ]);
}

function ETAPA_LABEL(et) {
  const labels = {
    prospecto: 'Prospecto', visita_agendada: 'Visita agendada', negociacion: 'Negociación',
    separacion: 'Separación', evaluacion_inquilino: 'Evaluación del inquilino', firma_contrato: 'Firma de contrato', cerrado: 'Cerrado', perdido: 'Perdido',
  };
  return labels[et] ?? et;
}

async function cambiarEtapa(o, nuevaEtapa) {
  try {
    const payload = { etapa: nuevaEtapa };
    if (nuevaEtapa === 'perdido' && !o.motivo_perdida) {
      const motivo = window.prompt('¿Motivo de la pérdida? (opcional)');
      if (motivo) payload.motivo_perdida = motivo;
    }
    await updateOportunidad(o.id, payload);
    showToast('Etapa actualizada.', 'success');
    await refresh();
  } catch (err) {
    console.error(err);
    showToast('No se pudo actualizar la etapa.', 'error');
  }
}

async function editOportunidad(id) {
  try {
    const o = await getOportunidad(id);
    openModalOportunidad(o);
  } catch (err) {
    console.error(err);
    showToast('No se pudo cargar la oportunidad.', 'error');
  }
}

async function openModalOportunidad(oportunidad = null) {
  const form = qs('#form-oportunidad');
  form.reset();
  qsa('.form-field', form).forEach((f) => f.classList.remove('invalid'));
  form.dataset.editingId = oportunidad?.id ?? '';
  qs('#modal-oportunidad-title').textContent = oportunidad ? 'Editar oportunidad' : 'Nueva oportunidad';

  const tipoOperacion = oportunidad?.tipo_operacion ?? activeTipo;
  qs('#op-tipo-operacion').value = tipoOperacion;

  const [secciones, personas, fuentes] = await Promise.all([
    listSeccionesDisponibles({ paraVenta: tipoOperacion === 'venta' }),
    listPersonas({}),
    getCatalogo('fuente_lead'),
  ]);

  const seccionSelect = qs('#op-seccion');
  seccionSelect.innerHTML = '<option value="">Sin sección específica</option>';
  const opciones = [...secciones];
  if (oportunidad?.seccion && !opciones.some((s) => s.id === oportunidad.seccion.id)) {
    opciones.unshift({ id: oportunidad.seccion.id, nombre: oportunidad.seccion.nombre, propiedades: oportunidad.seccion.propiedades });
  }
  opciones.forEach((s) => seccionSelect.append(el('option', { value: s.id }, `${s.propiedades?.nombre_referencial ?? ''} · ${s.nombre}`)));

  const personaSelect = qs('#op-persona');
  personaSelect.innerHTML = '<option value="">Selecciona…</option>';
  personas.forEach((p) => personaSelect.append(el('option', { value: p.id }, p.nombre)));

  const fuenteSelect = qs('#op-fuente');
  fuenteSelect.innerHTML = '<option value="">Sin especificar</option>';
  fuentes.forEach((f) => fuenteSelect.append(el('option', { value: f.valor }, f.valor)));

  const etapaSelect = qs('#op-etapa');
  etapaSelect.innerHTML = '';
  etapasDe(tipoOperacion, oportunidad?.etapa).forEach((et) => etapaSelect.append(el('option', { value: et }, ETAPA_LABEL(et))));

  if (oportunidad) {
    seccionSelect.value = oportunidad.seccion_id ?? '';
    personaSelect.value = oportunidad.persona_id;
    fuenteSelect.value = oportunidad.fuente ?? '';
    etapaSelect.value = oportunidad.etapa;
    qs('#op-notas').value = oportunidad.notas ?? '';
    qs('#op-motivo-perdida').value = oportunidad.motivo_perdida ?? '';
  } else {
    etapaSelect.value = 'prospecto';
  }
  toggleMotivoPerdida();
  openModal('modal-oportunidad');
}

function toggleMotivoPerdida() {
  qs('#op-motivo-perdida-field').style.display = qs('#op-etapa').value === 'perdido' ? 'block' : 'none';
}

function bindForm() {
  qs('#op-tipo-operacion')?.addEventListener('change', () => openModalOportunidad({ tipo_operacion: qs('#op-tipo-operacion').value }));
  qs('#op-etapa')?.addEventListener('change', toggleMotivoPerdida);

  const form = qs('#form-oportunidad');
  form.addEventListener('submit', async (evt) => {
    evt.preventDefault();
    if (!validateForm(form)) return;
    const payload = {
      tipo_operacion: qs('#op-tipo-operacion').value,
      seccion_id: qs('#op-seccion').value || null,
      persona_id: qs('#op-persona').value,
      fuente: qs('#op-fuente').value || null,
      etapa: qs('#op-etapa').value,
      motivo_perdida: qs('#op-etapa').value === 'perdido' ? (qs('#op-motivo-perdida').value || null) : null,
      notas: qs('#op-notas').value || null,
    };
    const btn = qs('#btn-guardar-oportunidad');
    setLoading(btn, true);
    try {
      const editingId = form.dataset.editingId;
      if (editingId) {
        await updateOportunidad(editingId, payload);
        showToast('Oportunidad actualizada.', 'success');
      } else {
        await createOportunidad(payload);
        showToast('Oportunidad creada.', 'success');
      }
      closeModal('modal-oportunidad');
      await refresh();
    } catch (err) {
      console.error(err);
      showToast('No se pudo guardar la oportunidad.', 'error');
    } finally {
      setLoading(btn, false);
    }
  });
}

/* ---- Documentos del inquilino (etapa evaluación) ---- */
async function abrirDocsInquilino(o) {
  await cargarCategorias();
  document.getElementById('modal-op-docs')?.remove();
  const cuerpo = el('div', { class: 'modal-body', style: 'max-height:68vh; overflow:auto;' });
  const cerrar = () => overlay.remove();
  const pintar = async () => {
    cuerpo.innerHTML = '<div class="skeleton" style="height:22px;"></div>';
    try {
      const { rows } = await listDocumentos({ personaId: o.persona?.id ?? o.persona_id, limit: 200 });
      cuerpo.innerHTML = '';
      const nombre = o.persona?.nombre ?? '';
      cuerpo.append(el('div', { class: 'hint', style: 'margin-bottom:10px;' }, `Documentos que cuelgan de ${nombre}. Revisa DNI, contrato y aval antes de pasar a firma.`));
      if (!rows.length) cuerpo.append(el('div', { class: 'empty-state' }, [el('div', { class: 'icon' }, '📁'), el('p', {}, 'Aún no hay documentos de esta persona. Sube su DNI para empezar.')]));
      else {
        const t = el('table', { class: 'data-table' }, [el('thead', {}, el('tr', {}, ['Archivo', 'Categoría', 'Tamaño', ''].map((h) => el('th', {}, h)))), el('tbody', {})]);
        rows.forEach((d) => t.querySelector('tbody').append(el('tr', {}, [
          el('td', {}, el('a', { style: 'cursor:pointer; font-weight:600;', onclick: () => abrirVistaPrevia(d) }, d.nombre_archivo ?? '—')),
          el('td', {}, `${iconoCategoria(d.categoria)} ${etiquetaCategoria(d.categoria)}`),
          el('td', {}, fmtTamano(d.tamano_bytes) || '—'),
          el('td', { class: 'actions' }, [el('button', { class: 'btn btn-tertiary btn-sm', onclick: () => abrirVistaPrevia(d) }, '👁 Ver'), el('button', { class: 'btn btn-tertiary btn-sm', onclick: () => descargarDocumento(d) }, '⬇')]),
        ])));
        cuerpo.append(el('div', { class: 'table-wrap' }, t));
      }
    } catch (err) { console.error(err); cuerpo.innerHTML = ''; showToast('No se pudieron cargar los documentos. ¿Ejecutaste el SQL 34?', 'error', 6000); }
  };
  const pid = o.persona?.id ?? o.persona_id;
  const overlay = el('div', { class: 'modal-overlay open', id: 'modal-op-docs', 'aria-hidden': 'false' }, [
    el('div', { class: 'modal', style: 'max-width:820px; width:96vw;' }, [
      el('div', { class: 'modal-header' }, [el('h3', {}, `📁 Documentos del inquilino · ${o.persona?.nombre ?? ''}`), el('button', { class: 'modal-close', type: 'button', onclick: cerrar }, '×')]),
      cuerpo,
      el('div', { class: 'modal-footer' }, [
        el('a', { class: 'btn btn-tertiary', href: `documentos.html?persona=${pid}&oportunidad=${o.id}&nombre=${encodeURIComponent(o.persona?.nombre ?? '')}` }, 'Abrir en Documentos'),
        el('button', { class: 'btn btn-primary', type: 'button', onclick: () => abrirSubida({ categoria: 'dni_inquilino', persona_id: pid, persona_nombre: o.persona?.nombre, oportunidad_id: o.id, alTerminar: pintar }) }, '⬆ Subir documento'),
      ]),
    ]),
  ]);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) cerrar(); });
  document.body.append(overlay);
  pintar();
}

async function handleDelete(o) {
  if (!confirmAction(`¿Eliminar la oportunidad de "${o.persona?.nombre ?? 'esta persona'}"? Esta acción no se puede deshacer.`)) return;
  try {
    await deleteOportunidad(o.id);
    showToast('Oportunidad eliminada.', 'success');
    await refresh();
  } catch (err) {
    console.error(err);
    showToast('No se pudo eliminar.', 'error');
  }
}

main();
