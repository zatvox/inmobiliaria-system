/**
 * documentos-ui.js — Piezas compartidas del módulo Documentos: subida real
 * (arrastrar y soltar → bucket PRIVADO), vista previa sin descargar (URL firmada
 * de vigencia corta), renombrar / cambiar categoría / eliminar. Las usan
 * documentos.js y el detalle de Oportunidades (evaluación del inquilino).
 * Los modales se inyectan solos: cualquier página puede importar este módulo.
 */
import { supabase } from './supabase-client.js';
import {
  getSignedUrl, listCategoriasDocumento, saveDocumentoArchivo, updateDocumento, deleteDocumento,
  listPersonasLite, listPropiedades, listOportunidades,
} from './supabase-data.js';
import { el, qs, showToast, confirmAction, setLoading } from './utils.js';

export const URL_VIGENCIA_SEG = 300; // los enlaces a DNIs / partidas duran 5 minutos
let categorias = null;

export async function cargarCategorias() {
  if (!categorias) categorias = await listCategoriasDocumento();
  return categorias;
}
export const etiquetaCategoria = (clave) => categorias?.find((c) => c.clave === clave)?.etiqueta ?? clave ?? 'Otros';
export const iconoCategoria = (clave) => categorias?.find((c) => c.clave === clave)?.icono ?? '📁';

export const fmtTamano = (b) => (b == null ? '' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`);
const esImagen = (d) => /^image\//.test(d.mime ?? '') || /\.(png|jpe?g|webp|gif|heic)$/i.test(d.nombre_archivo ?? d.url_storage ?? '');
const esPdf = (d) => /pdf/.test(d.mime ?? '') || /\.pdf$/i.test(d.nombre_archivo ?? d.url_storage ?? '');
export const tipoArchivoIcono = (d) => (esImagen(d) ? '🖼️' : esPdf(d) ? '📕' : '📎');

/** De qué cuelga el documento, en texto. */
export function vinculoTexto(d) {
  const partes = [];
  if (d.persona?.nombre) partes.push(`👤 ${d.persona.nombre}`);
  if (d.seccion?.nombre) partes.push(`🏢 ${d.seccion.propiedades?.nombre_referencial ?? ''} · ${d.seccion.nombre}`.replace(' · ·', ' ·'));
  else if (d.propiedad?.nombre_referencial) partes.push(`🏢 ${d.propiedad.nombre_referencial}`);
  if (d.oportunidad_id) partes.push('🎯 Oportunidad');
  if (!partes.length && d.entidad_ref) partes.push(`#${String(d.entidad_ref).slice(0, 8)}`);
  return partes.join(' · ') || 'Sin vínculo';
}

function inyectarEstilos() {
  if (document.getElementById('docui-estilos')) return;
  const s = document.createElement('style');
  s.id = 'docui-estilos';
  s.textContent = `
    .docui-dz { border:2px dashed var(--gray-300,#D1D5DB); border-radius:12px; padding:26px 14px; text-align:center; background:#FAFAFB; cursor:pointer; color:var(--gray-600,#4B5563); }
    .docui-dz.over { border-color:#1B3A5C; background:#EEF3F8; }
    .docui-dz strong { display:block; font-size:15px; margin-bottom:4px; color:#1B3A5C; }
    .docui-files { margin:10px 0 0; display:flex; flex-direction:column; gap:4px; font-size:13px; }
    .docui-files div { display:flex; justify-content:space-between; gap:10px; padding:5px 8px; background:#F3F4F6; border-radius:6px; }
    .docui-prev { background:#374151; border-radius:8px; min-height:320px; display:flex; align-items:center; justify-content:center; overflow:hidden; }
    .docui-prev img { max-width:100%; max-height:68vh; object-fit:contain; }
    .docui-prev iframe { width:100%; height:68vh; border:0; background:#fff; }
    .docui-meta { font-size:12px; color:var(--gray-500,#6B7280); margin-top:8px; }
  `;
  document.head.append(s);
}

function modalBase(id, titulo, ancho = 640) {
  inyectarEstilos();
  document.getElementById(id)?.remove();
  const body = el('div', { class: 'modal-body' });
  const footer = el('div', { class: 'modal-footer' });
  const overlay = el('div', { class: 'modal-overlay open', id, 'aria-hidden': 'false' }, [
    el('div', { class: 'modal', style: `max-width:${ancho}px; width:96vw;` }, [
      el('div', { class: 'modal-header' }, [el('h3', {}, titulo), el('button', { class: 'modal-close', type: 'button', 'aria-label': 'Cerrar', onclick: () => cerrar(overlay) }, '×')]),
      body, footer,
    ]),
  ]);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) cerrar(overlay); });
  document.body.append(overlay);
  return { overlay, body, footer };
}
function cerrar(overlay) { overlay.classList.remove('open'); setTimeout(() => overlay.remove(), 150); }

/* ------------------------------- vista previa ------------------------------ */
export async function abrirVistaPrevia(d) {
  const { overlay, body, footer } = modalBase('docui-preview', `${tipoArchivoIcono(d)} ${d.nombre_archivo ?? 'Documento'}`, 980);
  body.append(el('div', { class: 'docui-prev' }, 'Cargando…'));
  try {
    const url = await getSignedUrl(d.url_storage, URL_VIGENCIA_SEG);
    const cont = body.querySelector('.docui-prev');
    cont.innerHTML = '';
    if (esImagen(d)) cont.append(el('img', { src: url, alt: d.nombre_archivo ?? '' }));
    else if (esPdf(d)) cont.append(el('iframe', { src: url, title: d.nombre_archivo ?? 'PDF' }));
    else cont.append(el('div', { style: 'color:#fff; padding:30px; text-align:center;' }, 'Este tipo de archivo no tiene vista previa. Usa “Descargar”.'));
    body.append(el('div', { class: 'docui-meta' }, `${etiquetaCategoria(d.categoria)} · ${vinculoTexto(d)}${d.tamano_bytes ? ` · ${fmtTamano(d.tamano_bytes)}` : ''} · el enlace caduca en 5 minutos`));
    footer.append(
      el('button', { class: 'btn btn-tertiary', type: 'button', onclick: () => cerrar(overlay) }, 'Cerrar'),
      el('a', { class: 'btn btn-primary', href: url, target: '_blank', rel: 'noopener', download: d.nombre_archivo ?? '' }, '⬇ Descargar'),
    );
  } catch (err) {
    console.error(err);
    body.querySelector('.docui-prev').textContent = 'No se pudo abrir el archivo.';
    footer.append(el('button', { class: 'btn btn-tertiary', type: 'button', onclick: () => cerrar(overlay) }, 'Cerrar'));
  }
}

export async function descargarDocumento(d) {
  try {
    const url = await getSignedUrl(d.url_storage, URL_VIGENCIA_SEG);
    const a = el('a', { href: url, download: d.nombre_archivo ?? '', target: '_blank', rel: 'noopener' });
    document.body.append(a); a.click(); a.remove();
  } catch (err) { console.error(err); showToast('No se pudo descargar el archivo.', 'error'); }
}

/* ------------------------------ acciones ----------------------------------- */
export async function renombrarDocumento(d, alTerminar) {
  const nuevo = window.prompt('Nuevo nombre del archivo:', d.nombre_archivo ?? '');
  if (!nuevo || !nuevo.trim() || nuevo.trim() === d.nombre_archivo) return;
  try { await updateDocumento(d.id, { nombre_archivo: nuevo.trim() }); showToast('Nombre actualizado.', 'success'); alTerminar?.(); }
  catch (err) { console.error(err); showToast('No se pudo renombrar.', 'error'); }
}

export async function cambiarCategoriaDocumento(d, alTerminar) {
  const cats = await cargarCategorias();
  const { overlay, body, footer } = modalBase('docui-cat', 'Cambiar categoría', 460);
  const sel = el('select', {}, cats.map((c) => el('option', { value: c.clave }, `${c.icono} ${c.etiqueta}`)));
  sel.value = d.categoria ?? 'otro';
  body.append(el('div', { class: 'form-field' }, [el('label', {}, d.nombre_archivo ?? 'Documento'), sel]));
  footer.append(
    el('button', { class: 'btn btn-tertiary', type: 'button', onclick: () => cerrar(overlay) }, 'Cancelar'),
    el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
      try { await updateDocumento(d.id, { categoria: sel.value, tipo: sel.value }); showToast('Categoría actualizada.', 'success'); cerrar(overlay); alTerminar?.(); }
      catch (err) { console.error(err); showToast('No se pudo cambiar la categoría.', 'error'); }
    } }, 'Guardar'),
  );
}

export async function eliminarDocumento(d, alTerminar) {
  if (!confirmAction(`¿Eliminar "${d.nombre_archivo}"?\n\nSe borra el archivo del almacenamiento y no se puede deshacer.`)) return;
  try { await deleteDocumento(d); showToast('Documento eliminado.', 'success'); alTerminar?.(); }
  catch (err) { console.error(err); showToast('No se pudo eliminar el documento.', 'error'); }
}

/* --------------------------------- subida ---------------------------------- */
/**
 * @param preset { categoria, persona_id, persona_nombre, oportunidad_id, seccion_id, propiedad_id, alTerminar }
 * Con preset de vínculo, ese vínculo queda fijo y no se pregunta.
 */
export async function abrirSubida(preset = {}) {
  const cats = await cargarCategorias();
  const { overlay, body, footer } = modalBase('docui-upload', '⬆ Subir documentos', 620);
  let archivos = [];

  const input = el('input', { type: 'file', multiple: '', style: 'display:none;', accept: 'image/*,application/pdf,.doc,.docx,.xls,.xlsx' });
  const lista = el('div', { class: 'docui-files' });
  const dz = el('div', { class: 'docui-dz', onclick: () => input.click() }, [el('strong', {}, 'Arrastra los archivos aquí'), 'o haz clic para elegirlos (imágenes, PDF, Word, Excel)']);
  const pintar = () => {
    lista.innerHTML = '';
    archivos.forEach((f, i) => lista.append(el('div', {}, [el('span', {}, `${f.name}`), el('span', {}, [fmtTamano(f.size), ' ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); archivos.splice(i, 1); pintar(); } }, '✕')])])));
  };
  const agregar = (fl) => { archivos = [...archivos, ...Array.from(fl)]; pintar(); };
  input.addEventListener('change', () => { agregar(input.files); input.value = ''; });
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', (e) => agregar(e.dataTransfer.files));

  const catSel = el('select', {}, cats.filter((c) => c.clave !== 'foto_inmueble').map((c) => el('option', { value: c.clave }, `${c.icono} ${c.etiqueta}`)));
  catSel.value = preset.categoria && preset.categoria !== 'foto_inmueble' ? preset.categoria : 'contrato';

  const tipoSel = el('select', {}, [['', 'Sin vínculo'], ['persona', '👤 Persona'], ['propiedad', '🏢 Propiedad'], ['seccion', '🏢 Sección'], ['oportunidad', '🎯 Oportunidad']].map(([v, t]) => el('option', { value: v }, t)));
  const entSel = el('select', {});
  const entField = el('div', { class: 'form-field', style: 'display:none;' }, [el('label', {}, 'Elegir'), entSel]);
  const fijo = preset.persona_id || preset.oportunidad_id || preset.seccion_id || preset.propiedad_id;

  tipoSel.addEventListener('change', async () => {
    entSel.innerHTML = '<option value="">Cargando…</option>';
    entField.style.display = tipoSel.value ? '' : 'none';
    try {
      let ops = [];
      if (tipoSel.value === 'persona') ops = (await listPersonasLite()).map((p) => [p.id, `${p.nombre}${p.dni_ruc ? ' · ' + p.dni_ruc : ''}`]);
      else if (tipoSel.value === 'propiedad') ops = (await listPropiedades()).map((p) => [p.id, p.nombre_referencial]);
      else if (tipoSel.value === 'seccion') {
        const { data } = await supabase.from('secciones').select('id, nombre, propiedades(nombre_referencial)').order('nombre');
        ops = (data ?? []).map((s) => [s.id, `${s.propiedades?.nombre_referencial ?? ''} · ${s.nombre}`]);
      } else if (tipoSel.value === 'oportunidad') ops = (await listOportunidades({})).map((o) => [o.id, `${o.persona?.nombre ?? '—'} · ${o.seccion?.nombre ?? 'sin sección'} (${o.tipo_operacion})`]);
      entSel.innerHTML = '<option value="">Selecciona…</option>';
      ops.forEach(([v, t]) => entSel.append(el('option', { value: v }, t)));
    } catch (err) { console.error(err); entSel.innerHTML = '<option value="">No se pudo cargar</option>'; }
  });

  body.append(
    dz, input, lista,
    el('div', { class: 'form-grid', style: 'margin-top:14px;' }, [
      el('div', { class: 'form-field full' }, [el('label', {}, 'Categoría'), catSel]),
      fijo
        ? el('div', { class: 'form-field full' }, [el('label', {}, 'Vinculado a'), el('div', { class: 'badge badge-neutral' }, preset.persona_nombre ? `👤 ${preset.persona_nombre}` : 'Vínculo seleccionado')])
        : el('div', { class: 'form-field' }, [el('label', {}, 'Vincular a'), tipoSel]),
      fijo ? null : entField,
    ]),
    el('div', { class: 'docui-meta' }, 'El archivo se guarda en un almacenamiento privado: no existe un enlace público.'),
  );

  const btn = el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
    if (!archivos.length) { showToast('Agrega al menos un archivo.', 'warning'); return; }
    if (!fijo && tipoSel.value && !entSel.value) { showToast('Elige a qué se vincula el documento.', 'warning'); return; }
    const vinc = { persona_id: preset.persona_id ?? null, oportunidad_id: preset.oportunidad_id ?? null, seccion_id: preset.seccion_id ?? null, propiedad_id: preset.propiedad_id ?? null };
    if (!fijo && tipoSel.value) vinc[`${tipoSel.value}_id`] = entSel.value;
    setLoading(btn, true, 'Subiendo…');
    let ok = 0;
    for (const f of archivos) {
      try { await saveDocumentoArchivo(f, { categoria: catSel.value, ...vinc }); ok += 1; }
      catch (err) { console.error(err); showToast(`No se pudo subir ${f.name}.`, 'error'); }
    }
    setLoading(btn, false);
    if (ok) { showToast(`${ok} documento${ok === 1 ? '' : 's'} subido${ok === 1 ? '' : 's'}.`, 'success'); cerrar(overlay); preset.alTerminar?.(); }
  } }, 'Subir');
  footer.append(el('button', { class: 'btn btn-tertiary', type: 'button', onclick: () => cerrar(overlay) }, 'Cancelar'), btn);
}
