/**
 * propietarios.js — Pestaña "Propietarios" de la pantalla Interesados.
 *
 * Lista los dueños que llegan por el formulario público (SQL 46). Entran en
 * estado "en revisión" porque al registrarse se les promete respuesta en 24 h,
 * así que la columna de estado es lo que se trabaja a diario.
 */
import { supabase } from './supabase-client.js';
import { qs, el, formatDate, showToast, confirmAction } from './utils.js';
import { normalizarTelefono } from './whatsapp.js';

const ETIQUETAS = { en_revision: 'En revisión', contactado: 'Contactado', visitado: 'Visitado', publicado: 'Publicado', descartado: 'Descartado' };
const TONOS = { en_revision: 'badge-pendiente', contactado: 'badge-parcial', visitado: 'badge-parcial', publicado: 'badge-pagada', descartado: 'badge-vencida' };

let filas = [];
let montado = false;

const money = (n) => `S/ ${Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function renderPropietarios() {
  if (!montado) {
    montado = true;
    const url = `${window.location.origin}${window.location.pathname.replace(/\/pages\/.*$/, '')}/publico/registra-tu-inmueble.html`;
    qs('#link-propietarios').value = url;
    qs('#btn-copiar-prop')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); showToast('Link copiado.', 'success'); }
      catch { qs('#link-propietarios').select(); showToast('Selecciónalo y copia con Ctrl+C.', 'info'); }
    });
    qs('#search-prop')?.addEventListener('input', pintar);
    qs('#filter-estado-prop')?.addEventListener('change', pintar);
  }
  await cargar();
  pintar();
}

async function cargar() {
  const { data, error } = await supabase.from('propietarios_leads').select('*').order('created_at', { ascending: false });
  if (error) {
    console.error(error);
    // Mensaje accionable: el caso real es que todavía no se corrió el SQL.
    showToast(/relation|does not exist/i.test(error.message) ? 'Falta correr el SQL 46 en Supabase.' : 'No se pudieron cargar los propietarios.', 'error', 7000);
    filas = [];
    return;
  }
  filas = data ?? [];
}

/** Resume en una línea lo que el dueño llenó: evita abrir la ficha para lo básico. */
function detalle(p) {
  const partes = [
    p.area_m2 ? `${p.area_m2} m²` : null,
    p.habitaciones ? `${p.habitaciones} hab` : null,
    p.banos ? `${p.banos} baño${p.banos > 1 ? 's' : ''}` : null,
    p.piso || null,
    p.amoblado === 'si' ? 'amoblado' : p.amoblado === 'parcial' ? 'semi amoblado' : null,
    p.estacionamiento ? 'cochera' : null,
    p.acepta_mascotas ? 'acepta mascotas' : null,
    p.servicios?.length ? `incluye ${p.servicios.join(', ').toLowerCase()}` : null,
    p.cantidad_inmuebles > 1 ? `tiene ${p.cantidad_inmuebles} inmuebles` : null,
  ].filter(Boolean);
  return partes.length ? partes.join(' · ') : '—';
}

function pintar() {
  const tbody = qs('#tbody-prop');
  if (!tbody) return;
  const q = (qs('#search-prop')?.value ?? '').trim().toLowerCase();
  const est = qs('#filter-estado-prop')?.value ?? '';
  const vista = filas.filter((p) => (!est || p.estado === est)
    && (!q || `${p.nombre} ${p.celular} ${p.distrito} ${p.tipo_inmueble} ${p.referencia ?? ''} ${p.descripcion ?? ''}`.toLowerCase().includes(q)));

  tbody.innerHTML = '';
  if (!vista.length) {
    tbody.innerHTML = `<tr><td colspan="9"><div class="empty-state"><p>${
      filas.length ? 'Ningún propietario coincide con el filtro.' : 'Aún no hay dueños registrados. Comparte el link de arriba.'}</p></div></td></tr>`;
  } else {
    vista.forEach((p) => tbody.appendChild(fila(p)));
  }
  const enRevision = filas.filter((x) => x.estado === 'en_revision').length;
  qs('#resumen-prop').textContent = `${vista.length} de ${filas.length}${enRevision ? ` · ${enRevision} esperando respuesta` : ''}`;
}

function fila(p) {
  const tr = el('tr', {});
  const wa = normalizarTelefono(p.celular);
  tr.innerHTML = `
    <td>${formatDate(p.created_at)}</td>
    <td><strong>${esc(p.nombre)}</strong>${p.correo ? `<br><span style="color:var(--gray-500);font-size:12px;">${esc(p.correo)}</span>` : ''}</td>
    <td>${wa ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener">${esc(p.celular)}</a>` : esc(p.celular)}</td>
    <td>${esc(p.distrito)}${p.referencia ? `<br><span style="color:var(--gray-500);font-size:12px;">${esc(p.referencia)}</span>` : ''}</td>
    <td>${esc(p.tipo_inmueble)}</td>
    <td><strong>${money(p.precio_esperado)}</strong></td>
    <td style="max-width:280px; font-size:13px; color:var(--gray-600,#4b5563);">${esc(detalle(p))}${
      p.descripcion ? `<br><span style="color:var(--gray-500);">${esc(p.descripcion.slice(0, 90))}${p.descripcion.length > 90 ? '…' : ''}</span>` : ''}</td>
    <td><span class="badge ${TONOS[p.estado] ?? 'badge-pendiente'}">${ETIQUETAS[p.estado] ?? p.estado}</span></td>
    <td></td>`;

  const sel = el('select', { style: 'font-size:12px; padding:4px 6px;' },
    Object.entries(ETIQUETAS).map(([v, t]) => el('option', { value: v }, t)));
  sel.value = p.estado;
  sel.addEventListener('change', async () => {
    const { error } = await supabase.from('propietarios_leads').update({ estado: sel.value }).eq('id', p.id);
    if (error) { console.error(error); showToast('No se pudo cambiar el estado.', 'error'); sel.value = p.estado; return; }
    p.estado = sel.value; pintar(); showToast('Estado actualizado.', 'success');
  });

  const del = el('button', { class: 'btn btn-tertiary btn-sm', type: 'button', title: 'Eliminar' }, '🗑️');
  del.addEventListener('click', () => {
    if (!confirmAction(`¿Eliminar el registro de ${p.nombre} (${p.celular})? Esta acción no se puede deshacer.`)) return;
    supabase.from('propietarios_leads').delete().eq('id', p.id).then(({ error }) => {
      if (error) { console.error(error); showToast('No se pudo eliminar.', 'error'); return; }
      filas = filas.filter((x) => x.id !== p.id); pintar(); showToast('Registro eliminado.', 'success');
    });
  });

  const acc = tr.lastElementChild;
  acc.append(sel, del);
  return tr;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
