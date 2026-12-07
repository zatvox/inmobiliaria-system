/**
 * documentos.js — Módulo Documentos en TRES NIVELES para cargar al instante:
 *   1) Carpetas por categoría con su contador (una consulta ligera).
 *   2) Al entrar a una carpeta, solo sus archivos, de 50 en 50 ("Cargar más").
 *   3) Vista previa sin descargar (imagen en línea / PDF en visor, URL firmada de 5 min).
 * Lee de la tabla propiedades_documentos (SQL 34), no recorre el Storage. El bucket es privado.
 * Soporta ?categoria=…&persona=…&oportunidad=… (lo usa Oportunidades → evaluación del inquilino).
 */
import { initShell } from './main.js';
import { resumenDocumentos, listDocumentos, listFotosInmuebles, getSignedUrl } from './supabase-data.js';
import {
  cargarCategorias, etiquetaCategoria, iconoCategoria, fmtTamano, vinculoTexto, tipoArchivoIcono,
  abrirSubida, abrirVistaPrevia, descargarDocumento, renombrarDocumento, cambiarCategoriaDocumento, eliminarDocumento,
} from './documentos-ui.js';
import { qs, el, formatDate, showToast, debounce } from './utils.js';

const PAGINA = 50;
let categorias = [];
let estado = { categoria: null, personaId: '', oportunidadId: '', titulo: '', offset: 0, total: 0, cargados: 0 };
let conteos = {};

async function main() {
  const profile = await initShell('documentos');
  if (!profile) return;
  categorias = await cargarCategorias();

  qs('#btn-subir')?.addEventListener('click', () => abrirSubida({
    categoria: estado.categoria || undefined, persona_id: estado.personaId || undefined,
    oportunidad_id: estado.oportunidadId || undefined, alTerminar: refrescar,
  }));
  qs('#search-input')?.addEventListener('input', debounce(() => {
    if (estado.categoria === null) { if (qs('#search-input').value.trim()) abrirCarpeta(''); } else cargarLista(true);
  }, 350));
  qs('#btn-mas')?.addEventListener('click', () => cargarLista(false));

  const p = new URLSearchParams(location.search);
  if (p.get('persona') || p.get('oportunidad')) {
    estado.personaId = p.get('persona') ?? '';
    estado.oportunidadId = p.get('oportunidad') ?? '';
    estado.titulo = p.get('nombre') ? `Documentos de ${p.get('nombre')}` : 'Documentos filtrados';
    await abrirCarpeta(p.get('categoria') ?? '');
  } else if (p.get('categoria')) {
    await abrirCarpeta(p.get('categoria'));
  } else {
    await mostrarCarpetas();
  }
}

function migas() {
  const c = qs('#doc-crumb');
  c.innerHTML = '';
  if (estado.categoria === null) { c.append(el('strong', {}, 'Documentos')); return; }
  const raiz = el('a', { onclick: () => { estado = { categoria: null, personaId: '', oportunidadId: '', titulo: '', offset: 0, total: 0, cargados: 0 }; history.replaceState(null, '', location.pathname); mostrarCarpetas(); } }, 'Documentos');
  c.append(raiz, ' › ');
  if (estado.titulo) c.append(el('span', {}, `${estado.titulo}${estado.categoria ? ' › ' : ''}`));
  c.append(el('strong', {}, estado.categoria ? `${iconoCategoria(estado.categoria)} ${etiquetaCategoria(estado.categoria)}` : (estado.titulo ? '' : 'Todos los archivos')));
}

/* ------------------------------ Nivel 1: carpetas ------------------------------ */
async function mostrarCarpetas() {
  estado.categoria = null;
  qs('#doc-lista').style.display = 'none';
  const grid = qs('#doc-carpetas');
  grid.style.display = '';
  migas();
  grid.innerHTML = '';
  for (let i = 0; i < 8; i += 1) grid.append(el('div', { class: 'doc-card skeleton', style: 'height:72px;' }));
  try {
    conteos = await resumenDocumentos();
  } catch (err) {
    console.error(err);
    conteos = {};
    showToast('No se pudieron leer los documentos. ¿Ejecutaste el SQL 34 en Supabase?', 'warning', 6000);
  }
  grid.innerHTML = '';
  categorias.forEach((c) => {
    const n = conteos[c.clave] ?? 0;
    grid.append(el('button', { class: `doc-card${n ? '' : ' vacia'}`, type: 'button', onclick: () => abrirCarpeta(c.clave) }, [
      el('div', { class: 'ico' }, c.icono),
      el('div', {}, [el('div', { class: 'nom' }, c.etiqueta), el('div', { class: 'cnt' }, `${n} archivo${n === 1 ? '' : 's'}`)]),
    ]));
  });
}

/* ------------------------------ Nivel 2: archivos ------------------------------ */
async function abrirCarpeta(categoria) {
  estado.categoria = categoria;
  estado.offset = 0; estado.cargados = 0; estado.total = 0;
  qs('#doc-carpetas').style.display = 'none';
  qs('#doc-lista').style.display = '';
  migas();
  await cargarLista(true);
}

const refrescar = () => (estado.categoria === null ? mostrarCarpetas() : cargarLista(true));

async function cargarLista(reiniciar) {
  const tbody = qs('#documentos-tbody');
  if (reiniciar) { estado.offset = 0; tbody.innerHTML = '<tr><td colspan="5"><div class="skeleton" style="height:22px;"></div></td></tr>'; }
  const search = qs('#search-input')?.value.trim() ?? '';
  try {
    const res = estado.categoria === 'foto_inmueble'
      ? await listFotosInmuebles({ search, limit: PAGINA, offset: estado.offset })
      // Por persona manda el filtro de persona (sus documentos cuelguen o no de la oportunidad).
      : await listDocumentos({ categoria: estado.categoria, personaId: estado.personaId, oportunidadId: estado.personaId ? '' : estado.oportunidadId, search, limit: PAGINA, offset: estado.offset });
    if (reiniciar) tbody.innerHTML = '';
    if (!res.rows.length && reiniciar) {
      tbody.append(el('tr', {}, [el('td', { colspan: '5' }, [el('div', { class: 'empty-state' }, [el('div', { class: 'icon' }, '📁'), el('p', {}, 'No hay documentos en esta carpeta.')])])]));
    }
    res.rows.forEach((d) => tbody.append(renderFila(d)));
    estado.offset += res.rows.length;
    estado.total = res.total;
    qs('#documentos-total').textContent = `Mostrando ${Math.min(estado.offset, res.total)} de ${res.total}`;
    qs('#btn-mas').style.display = estado.offset < res.total ? '' : 'none';
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '';
    showToast('No se pudo cargar la carpeta. ¿Ejecutaste el SQL 34 en Supabase?', 'error', 6000);
  }
}

// Miniaturas de imágenes: solo se piden cuando la fila entra en pantalla.
const observador = 'IntersectionObserver' in window ? new IntersectionObserver((entradas) => {
  entradas.forEach(async (en) => {
    if (!en.isIntersecting) return;
    observador.unobserve(en.target);
    const { path } = en.target.dataset;
    try { const url = await getSignedUrl(path, 300); en.target.innerHTML = ''; en.target.append(el('img', { src: url, alt: '', loading: 'lazy' })); } catch { /* queda el ícono */ }
  });
}, { rootMargin: '100px' }) : null;

function renderFila(d) {
  const thumb = el('div', { class: 'thumb' }, tipoArchivoIcono(d));
  if (observador && /^image\//.test(d.mime ?? '')) { thumb.dataset.path = d.url_storage; observador.observe(thumb); }
  const solo = d.foto === true; // las fotos de Inmuebles son de solo lectura aquí
  const botones = [
    el('button', { class: 'btn btn-tertiary btn-sm', type: 'button', title: 'Vista previa', onclick: () => abrirVistaPrevia(d) }, '👁 Ver'),
    el('button', { class: 'btn btn-tertiary btn-sm', type: 'button', title: 'Descargar', onclick: () => descargarDocumento(d) }, '⬇'),
  ];
  if (!solo) {
    botones.push(
      el('button', { class: 'btn btn-tertiary btn-sm', type: 'button', 'data-admin-only': '', title: 'Renombrar', onclick: () => renombrarDocumento(d, refrescar) }, '✏️'),
      el('button', { class: 'btn btn-tertiary btn-sm', type: 'button', 'data-admin-only': '', title: 'Cambiar categoría', onclick: () => cambiarCategoriaDocumento(d, refrescar) }, '🗂'),
      el('button', { class: 'btn btn-tertiary btn-sm', type: 'button', 'data-admin-only': '', title: 'Eliminar', onclick: () => eliminarDocumento(d, refrescar) }, '🗑️'),
    );
  }
  return el('tr', {}, [
    el('td', {}, [el('div', { class: 'doc-file' }, [thumb, el('div', {}, [el('a', { onclick: () => abrirVistaPrevia(d) }, d.nombre_archivo ?? '—'), estado.categoria ? null : el('div', { style: 'font-size:11px; color:var(--gray-500);' }, `${iconoCategoria(d.categoria)} ${etiquetaCategoria(d.categoria)}`)])])]),
    el('td', { style: 'font-size:13px;' }, vinculoTexto(d)),
    el('td', { style: 'white-space:nowrap; font-size:13px;' }, fmtTamano(d.tamano_bytes) || '—'),
    el('td', { style: 'white-space:nowrap; font-size:13px;' }, d.created_at ? formatDate(d.created_at) : '—'),
    el('td', { class: 'actions', style: 'white-space:nowrap;' }, botones),
  ]);
}

main();
