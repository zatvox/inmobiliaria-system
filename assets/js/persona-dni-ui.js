/**
 * persona-dni-ui.js — Documento de identidad dentro de la ficha de la persona.
 *
 * Acepta foto (JPG/PNG) o PDF. Si es PDF se convierte a imagen al subirlo y se
 * guardan los dos: el PDF original como respaldo y la imagen para el contrato.
 * Así, al generar un contrato, el DNI del inquilino y el del aval ya están
 * listos para insertarse como anexo sin procesar nada en ese momento.
 *
 *   import { montarDniPersona } from './persona-dni-ui.js';
 *   montarDniPersona(contenedor, personaId);   // personaId null = persona nueva
 */
import { supabase } from './supabase-client.js';
import { uploadArchivo, getSignedUrl } from './supabase-data.js';
import { el, showToast, confirmAction } from './utils.js';
import { esPdf, pdfAImagenes } from './pdf-a-imagen.js';
import { activarZoom } from './lightbox.js';

const CSS = `
.dni-wrap { border:1px solid var(--gray-300); border-radius:10px; padding:12px; background:var(--gray-50,#FAFAFB); }
.dni-dz { border:2px dashed var(--gray-300); border-radius:10px; padding:16px; text-align:center; cursor:pointer; color:var(--gray-500); font-size:13px; background:#fff; }
.dni-dz:hover, .dni-dz.over { border-color:var(--color-primary); color:var(--color-primary); }
.dni-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(130px,1fr)); gap:10px; margin-top:10px; }
.dni-item { position:relative; border:1px solid var(--gray-300); border-radius:8px; overflow:hidden; background:#fff; }
.dni-item img { width:100%; height:92px; object-fit:cover; display:block; }
.dni-item .pie { display:flex; align-items:center; justify-content:space-between; gap:4px; padding:4px 6px; border-top:1px solid var(--gray-100); }
.dni-item .pie span { font-size:11px; color:var(--gray-500); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dni-item .pie button { border:0; background:transparent; cursor:pointer; font-size:13px; padding:0 2px; }
.dni-badge { position:absolute; top:4px; left:4px; background:rgba(15,23,42,.75); color:#fff; font-size:10px; font-weight:700; padding:2px 6px; border-radius:999px; }
.dni-estado { font-size:12px; color:var(--gray-500); margin-top:8px; }
`;
let cssListo = false;
function inyectarCss() {
  if (cssListo) return; cssListo = true;
  const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
}

/** Documentos de identidad de una persona, con su URL firmada lista para mostrar. */
export async function dniDePersona(personaId) {
  if (!personaId) return [];
  const { data, error } = await supabase
    .from('propiedades_documentos')
    .select('id, url_storage, render_storage, nombre_archivo, mime, orden, created_at')
    .eq('persona_id', personaId).eq('categoria', 'dni')
    .order('orden').order('created_at');
  if (error) { console.error(error); return []; }
  return data ?? [];
}

/** Imágenes del DNI listas para el contrato (usa el render si el original era PDF). */
export async function imagenesDni(personaId) {
  const docs = await dniDePersona(personaId);
  const out = [];
  for (const d of docs) {
    const path = d.render_storage || d.url_storage;
    if (!path || (!d.render_storage && !/^image\//.test(d.mime ?? ''))) continue;
    try {
      const url = await getSignedUrl(path, 3600);
      const dim = await new Promise((res) => {
        const i = new Image();
        i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight });
        i.onerror = () => res({ w: 520, h: 330 });
        i.src = url;
      });
      out.push({ url, ...dim });
    } catch (e) { console.error('DNI omitido:', e); }
  }
  return out;
}

export function montarDniPersona(contenedor, personaId) {
  inyectarCss();
  contenedor.innerHTML = '';
  if (!personaId) {
    contenedor.append(el('div', { class: 'dni-estado' },
      ['Guarda la persona primero y vuelve a abrir su ficha para adjuntar el documento de identidad.']));
    return;
  }

  const wrap = el('div', { class: 'dni-wrap' });
  const input = el('input', { type: 'file', accept: 'image/*,application/pdf', multiple: true, style: 'display:none;' });
  const dz = el('div', { class: 'dni-dz', onclick: () => input.click() },
    [el('strong', {}, ['Arrastra el DNI aquí']), ' o haz clic para elegirlo. Acepta foto o PDF; si es PDF lo convertimos a imagen para el contrato.']);
  const grid = el('div', { class: 'dni-grid' });
  const estado = el('div', { class: 'dni-estado' }, ['Cargando…']);
  wrap.append(dz, grid, estado, input);
  contenedor.append(wrap);

  const pintar = async () => {
    const docs = await dniDePersona(personaId);
    grid.innerHTML = '';
    estado.textContent = docs.length
      ? `${docs.length} archivo(s) adjunto(s). Se insertan como anexo al generar el contrato.`
      : 'Sin documento de identidad adjunto.';
    for (const d of docs) {
      const item = el('div', { class: 'dni-item' });
      const img = el('img', { alt: d.nombre_archivo || 'DNI', loading: 'lazy' });
      const esRender = !!d.render_storage;
      item.append(
        img,
        esRender ? el('span', { class: 'dni-badge' }, ['de PDF']) : '',
        el('div', { class: 'pie' }, [
          el('span', { title: d.nombre_archivo ?? '' }, [d.nombre_archivo ?? 'documento']),
          el('button', { type: 'button', title: 'Quitar', onclick: () => quitar(d) }, ['🗑']),
        ]),
      );
      grid.append(item);
      getSignedUrl(d.render_storage || d.url_storage, 3600).then((u) => { img.src = u; }).catch(() => {});
    }
  };

  const quitar = async (d) => {
    if (!confirmAction(`¿Quitar "${d.nombre_archivo ?? 'el documento'}" de esta ficha?`)) return;
    const { error } = await supabase.from('propiedades_documentos').delete().eq('id', d.id);
    if (error) { showToast('No se pudo quitar', 'error'); return; }
    showToast('Documento quitado', 'success');
    pintar();
  };

  const subir = async (files) => {
    const lista = [...files].filter(Boolean);
    if (!lista.length) return;
    estado.textContent = 'Subiendo…';
    let n = 0;
    for (const file of lista) {
      try {
        const original = await uploadArchivo(file, `personas/${personaId}/dni`);
        let render = null;
        if (esPdf(file)) {
          estado.textContent = `Convirtiendo ${file.name} a imagen…`;
          const paginas = await pdfAImagenes(file);
          // Cada página del PDF queda como un adjunto propio, apuntando al mismo original.
          for (let i = 0; i < paginas.length; i++) {
            const rp = await uploadArchivo(paginas[i], `personas/${personaId}/dni`);
            await supabase.from('propiedades_documentos').insert({
              persona_id: personaId, categoria: 'dni', url_storage: original, render_storage: rp,
              nombre_archivo: paginas.length > 1 ? `${file.name} (pág. ${i + 1})` : file.name,
              mime: file.type || 'application/pdf', tamano_bytes: file.size, orden: i,
            });
            n++;
          }
          continue;
        }
        await supabase.from('propiedades_documentos').insert({
          persona_id: personaId, categoria: 'dni', url_storage: original, render_storage: render,
          nombre_archivo: file.name, mime: file.type || null, tamano_bytes: file.size, orden: 0,
        });
        n++;
      } catch (e) {
        console.error(e);
        showToast(`No se pudo subir ${file.name}${esPdf(file) ? ' (¿PDF protegido?)' : ''}`, 'error');
      }
    }
    if (n) showToast(`${n} archivo(s) adjunto(s)`, 'success');
    input.value = '';
    pintar();
  };

  input.addEventListener('change', () => subir(input.files));
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('over'));
  dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('over'); subir(e.dataTransfer.files); });

  activarZoom('.dni-item img', '.dni-grid');
  pintar();
}
