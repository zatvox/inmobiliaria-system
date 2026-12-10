/** interesados.js — Bandeja de interesados captados por el formulario público. */
import { initShell } from './main.js';
import { supabase } from './supabase-client.js';
import { qs, el, formatDate, showToast } from './utils.js';
import { normalizarTelefono } from './whatsapp.js';

let filas = [];
const ESTADOS = ['nuevo', 'contactado', 'visita', 'descartado', 'cerrado'];
const money = (n) => (n == null ? '—' : `S/ ${Number(n).toLocaleString('es-PE', { maximumFractionDigits: 0 })}`);

async function cargar() {
  const { data, error } = await supabase.from('interesados').select('*').order('created_at', { ascending: false });
  if (error) { showToast('No se pudo leer interesados. ¿Corriste el SQL 41?', 'error'); return; }
  filas = data ?? [];
  pintar();
}

function pintar() {
  const q = qs('#search-input').value.trim().toLowerCase();
  const est = qs('#filter-estado').value;
  const lista = filas.filter((r) => (!est || r.estado === est) &&
    (!q || `${r.nombre} ${r.celular} ${r.zona_preferida ?? ''} ${r.tipo_inmueble ?? ''}`.toLowerCase().includes(q)));
  qs('#resumen').textContent = `${lista.length} de ${filas.length} · nuevos: ${filas.filter((r) => r.estado === 'nuevo').length}`;
  const tb = qs('#tbody'); tb.innerHTML = '';
  if (!lista.length) { tb.appendChild(el('tr', {}, [el('td', { colspan: 8, style: 'text-align:center;color:var(--gray-500);padding:24px;' }, ['Sin interesados aún.'])])); return; }
  lista.forEach((r) => {
    const sel = el('select', { onchange: async (e) => {
      const { error } = await supabase.from('interesados').update({ estado: e.target.value }).eq('id', r.id);
      if (error) showToast('No se pudo cambiar el estado', 'error'); else { r.estado = e.target.value; showToast('Estado actualizado', 'success'); pintar(); }
    } }, ESTADOS.map((s) => el('option', { value: s, ...(s === r.estado ? { selected: true } : {}) }, [s])));
    const tel = normalizarTelefono(r.celular);
    const msg = encodeURIComponent(`Hola ${r.nombre.split(' ')[0]}, te escribo por tu consulta de alquiler.`);
    const busca = [r.tipo_inmueble, r.uso, r.rubro].filter(Boolean).join(' · ');
    tb.appendChild(el('tr', {}, [
      el('td', {}, [formatDate(r.created_at)]),
      el('td', {}, [el('strong', {}, [r.nombre]), el('div', { style: 'font-size:12px;color:var(--gray-500)' }, [`${r.edad ? r.edad + ' años · ' : ''}${r.celular}`])]),
      el('td', {}, [busca || '—']),
      el('td', {}, [money(r.presupuesto_max)]),
      el('td', {}, [`${r.n_personas ?? '—'}${r.mascotas ? ' · 🐾 ' + (r.mascotas_detalle || 'mascotas') : ''}`]),
      el('td', {}, [`${r.zona_preferida || '—'}${r.fecha_mudanza ? ' · ' + formatDate(r.fecha_mudanza) : ''}`]),
      el('td', {}, [sel]),
      el('td', {}, [tel ? el('a', { class: 'btn btn-secondary btn-sm', target: '_blank', rel: 'noopener', href: `https://wa.me/${tel}?text=${msg}` }, ['WhatsApp']) : '']),
    ]));
  });
}

async function main() {
  const profile = await initShell('interesados');
  if (!profile) return;
  qs('#link-publico').value = new URL('busco-inmueble.html', location.href).href;
  qs('#btn-copiar').onclick = async () => { await navigator.clipboard.writeText(qs('#link-publico').value); showToast('Link copiado', 'success'); };
  const { data: cfg } = await supabase.from('configuracion').select('valor').eq('clave', 'interesados_whatsapp').maybeSingle();
  qs('#wa-numero').value = cfg?.valor?.numero ?? '';
  qs('#btn-guardar-wa').onclick = async () => {
    const numero = normalizarTelefono(qs('#wa-numero').value);
    if (!numero) { showToast('Número inválido', 'error'); return; }
    const { error } = await supabase.from('configuracion').upsert({ clave: 'interesados_whatsapp', valor: { numero } }, { onConflict: 'clave' });
    if (error) showToast('No se pudo guardar', 'error'); else { qs('#wa-numero').value = numero; showToast('WhatsApp guardado', 'success'); }
  };
  qs('#search-input').addEventListener('input', pintar);
  qs('#filter-estado').addEventListener('change', pintar);
  await cargar();
}
main();
