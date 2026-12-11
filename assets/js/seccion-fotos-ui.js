/**
 * seccion-fotos-ui.js — Galería de fotos de una SECCIÓN (piso, depto, dúplex…).
 * Subida con arrastrar y soltar al bucket privado, portada (orden 0), reordenar y
 * eliminar. Estas fotos alimentan la ficha de publicación de Oportunidades
 * (zip numerado 01, 02… con la portada primero).
 */
import { listSeccionFotos, addSeccionFoto, removeSeccionFoto, setOrdenFotosSeccion, uploadArchivo, getSignedUrl } from './supabase-data.js';
import { activarZoom } from './lightbox.js';
import { el, showToast, confirmAction } from './utils.js';

function inyectarEstilos() {
  if (document.getElementById('sfoto-estilos')) return;
  const s = document.createElement('style');
  s.id = 'sfoto-estilos';
  s.textContent = `
    .sf-dz { border:2px dashed var(--gray-300,#D1D5DB); border-radius:12px; padding:22px 14px; text-align:center; background:#FAFAFB; cursor:pointer; color:var(--gray-600,#4B5563); margin-bottom:14px; }
    .sf-dz.over { border-color:#1B3A5C; background:#EEF3F8; }
    .sf-dz strong { display:block; color:#1B3A5C; margin-bottom:3px; }
    .sf-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(150px,1fr)); gap:12px; }
    .sf-item { position:relative; border:1px solid var(--gray-200,#E5E7EB); border-radius:10px; overflow:hidden; background:#F3F4F6; }
    .sf-item img { width:100%; height:120px; object-fit:cover; display:block; }
    .sf-item .sf-bar { display:flex; gap:2px; justify-content:space-between; padding:4px 6px; background:#fff; font-size:12px; align-items:center; }
    .sf-item .sf-bar button { border:0; background:none; cursor:pointer; padding:2px 5px; font-size:14px; border-radius:4px; }
    .sf-item .sf-bar button:hover { background:#F3F4F6; }
    .sf-badge { position:absolute; top:6px; left:6px; background:#1B3A5C; color:#fff; font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; }
    .sf-n { position:absolute; top:6px; right:6px; background:rgba(0,0,0,.55); color:#fff; font-size:11px; padding:1px 7px; border-radius:999px; }
  `;
  document.head.append(s);
}

/** @param seccion {id, nombre}  @param alCambiar callback(nFotos) para refrescar el contador */
export async function abrirFotosSeccion(seccion, alCambiar) {
  inyectarEstilos();
  document.getElementById('modal-seccion-fotos')?.remove();
  const grid = el('div', { class: 'sf-grid' });
  const input = el('input', { type: 'file', accept: 'image/*', multiple: '', style: 'display:none;' });
  const dz = el('div', { class: 'sf-dz', onclick: () => input.click() }, [el('strong', {}, 'Arrastra las fotos aquí'), 'o haz clic para elegirlas. La primera será la portada; luego puedes cambiarla.']);
  const resumen = el('div', { class: 'hint', style: 'margin-bottom:10px;' });
  let fotos = [];

  const cerrar = () => overlay.remove();
  const notificar = () => alCambiar?.(fotos.length);

  const pintar = async () => {
    grid.innerHTML = '';
    resumen.textContent = fotos.length >= 3 ? `${fotos.length} fotos · listas para publicar.` : `${fotos.length} foto${fotos.length === 1 ? '' : 's'} · para publicar en Marketplace se necesitan al menos 3.`;
    for (let i = 0; i < fotos.length; i += 1) {
      const f = fotos[i];
      const img = el('img', { alt: f.descripcion || 'Foto', loading: 'lazy' });
      const item = el('div', { class: 'sf-item' }, [
        i === 0 ? el('span', { class: 'sf-badge' }, 'Portada') : el('span', { class: 'sf-n' }, String(i + 1)),
        img,
        el('div', { class: 'sf-bar' }, [
          el('span', {}, [
            el('button', { type: 'button', title: 'Mover antes', disabled: i === 0 ? '' : null, onclick: () => mover(i, -1) }, '◀'),
            el('button', { type: 'button', title: 'Mover después', disabled: i === fotos.length - 1 ? '' : null, onclick: () => mover(i, 1) }, '▶'),
          ]),
          el('span', {}, [
            i === 0 ? null : el('button', { type: 'button', title: 'Hacer portada', onclick: () => mover(i, -i) }, '⭐'),
            el('button', { type: 'button', title: 'Eliminar foto', onclick: () => eliminar(f) }, '🗑️'),
          ]),
        ]),
      ]);
      grid.append(item);
      getSignedUrl(f.url_storage, 3600).then((u) => { img.src = u; }).catch(() => { item.style.minHeight = '120px'; });
    }
    if (!fotos.length) grid.append(el('div', { class: 'empty-state', style: 'grid-column:1/-1;' }, [el('div', { class: 'icon' }, '🖼️'), el('p', {}, 'Esta sección aún no tiene fotos.')]));
  };

  const cargar = async () => { fotos = await listSeccionFotos(seccion.id); await pintar(); notificar(); };

  const mover = async (i, delta) => {
    const j = i + delta;
    if (j < 0 || j >= fotos.length) return;
    const copia = [...fotos];
    const [x] = copia.splice(i, 1);
    copia.splice(j, 0, x);
    try { await setOrdenFotosSeccion(copia.map((f) => f.id)); fotos = copia; await pintar(); } catch (err) { console.error(err); showToast('No se pudo reordenar.', 'error'); }
  };

  const eliminar = async (f) => {
    if (!confirmAction('¿Eliminar esta foto?\n\nSe borra también el archivo y no se puede deshacer.')) return;
    try { await removeSeccionFoto(f); await cargar(); } catch (err) { console.error(err); showToast('No se pudo eliminar la foto.', 'error'); }
  };

  const subir = async (lista) => {
    const archivos = Array.from(lista ?? []).filter((a) => a.type.startsWith('image/'));
    if (!archivos.length) { showToast('Elige imágenes (JPG, PNG, WEBP).', 'warning'); return; }
    dz.style.opacity = '.6';
    let ok = 0;
    for (const a of archivos) {
      try {
        const path = await uploadArchivo(a, `secciones/${seccion.id}`);
        await addSeccionFoto(seccion.id, path, a.name, fotos.length + ok);
        ok += 1;
      } catch (err) { console.error(err); showToast(`No se pudo subir "${a.name}".`, 'error'); }
    }
    dz.style.opacity = '';
    if (ok) showToast(`${ok} foto${ok === 1 ? '' : 's'} subida${ok === 1 ? '' : 's'}.`, 'success');
    await cargar();
  };

  input.addEventListener('change', () => { subir(input.files); input.value = ''; });
  ['dragenter', 'dragover'].forEach((e) => dz.addEventListener(e, (ev) => { ev.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((e) => dz.addEventListener(e, (ev) => { ev.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', (ev) => subir(ev.dataTransfer.files));

  const overlay = el('div', { class: 'modal-overlay open', id: 'modal-seccion-fotos', 'aria-hidden': 'false' }, [
    el('div', { class: 'modal', style: 'max-width:860px; width:96vw;' }, [
      el('div', { class: 'modal-header' }, [el('h3', {}, `📷 Fotos · ${seccion.nombre}`), el('button', { class: 'modal-close', type: 'button', 'aria-label': 'Cerrar', onclick: cerrar }, '×')]),
      el('div', { class: 'modal-body', style: 'max-height:70vh; overflow:auto;' }, [dz, input, resumen, grid]),
      el('div', { class: 'modal-footer' }, [el('button', { class: 'btn btn-primary', type: 'button', onclick: cerrar }, 'Listo')]),
    ]),
  ]);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) cerrar(); });
  document.body.append(overlay);
  try { await cargar(); } catch (err) { console.error(err); showToast('No se pudieron cargar las fotos.', 'error'); }
}

// Clic en una miniatura → se amplía sin descargarla; flechas entre las fotos.
activarZoom('.sf-item img', '.sf-grid');
