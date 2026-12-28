/** interesados.js — Bandeja de interesados captados por el formulario público. */
import { initShell } from './main.js';
import { supabase } from './supabase-client.js';
import { qs, el, formatDate, showToast, confirmAction } from './utils.js';
import { normalizarTelefono } from './whatsapp.js';
import { renderPropietarios } from './propietarios.js';
import { seccionesParaCalce, seccionesQueCalzan, estaLibre } from './calce.js';
import { createPersona, createOportunidad } from './supabase-data.js';

let filas = [];
const ESTADOS = ['nuevo', 'contactado', 'visita', 'descartado', 'cerrado'];
const money = (n) => (n == null ? '—' : `S/ ${Number(n).toLocaleString('es-PE', { maximumFractionDigits: 0 })}`);

// El distrito vive en su propia columna desde el SQL 42. Para las fichas
// registradas antes, se toma la parte anterior al " · " de zona_preferida.
// Desde el SQL 43 un interesado puede tener varios distritos. Se cae a la
// columna antigua y, antes de eso, a lo que viajaba dentro de zona_preferida.
const distritosDe = (r) => (Array.isArray(r.distritos) && r.distritos.length ? r.distritos
  : [r.distrito || (r.zona_preferida ? String(r.zona_preferida).split(' · ')[0].trim() : '')]).filter(Boolean);
const distritoDe = (r) => distritosDe(r)[0] || '';
const zonaDe = (r) => {
  const z = String(r.zona_preferida ?? '').trim();
  const d = distritoDe(r);
  if (!z) return '';
  if (r.distrito && z.toLowerCase().startsWith(String(d).toLowerCase())) return z.slice(d.length).replace(/^\s*·\s*/, '');
  return z === d ? '' : z.replace(new RegExp(`^${d}\\s*·\\s*`, 'i'), '');
};

async function cargar() {
  const { data, error } = await supabase.from('interesados').select('*').order('created_at', { ascending: false });
  if (error) { showToast('No se pudo leer interesados. ¿Corriste el SQL 41?', 'error'); return; }
  filas = data ?? [];
  llenarDistritos();
  pintar();
}

function llenarDistritos() {
  const sel = qs('#filter-distrito');
  const actual = sel.value;
  const lista = [...new Set(filas.flatMap(distritosDe))].sort((a, b) => a.localeCompare(b, 'es'));
  sel.innerHTML = '';
  sel.appendChild(el('option', { value: '' }, ['Todos los distritos']));
  lista.forEach((d) => sel.appendChild(el('option', { value: d, ...(d === actual ? { selected: true } : {}) }, [d])));
}

function pintar() {
  const q = qs('#search-input').value.trim().toLowerCase();
  const est = qs('#filter-estado').value;
  const dis = qs('#filter-distrito').value;
  const lista = filas.filter((r) => (!est || r.estado === est) &&
    (!dis || distritosDe(r).includes(dis)) &&
    (!q || `${r.nombre} ${r.celular} ${r.zona_preferida ?? ''} ${distritosDe(r).join(' ')} ${r.tipo_inmueble ?? ''}`.toLowerCase().includes(q)));
  qs('#resumen').textContent = `${lista.length} de ${filas.length} · nuevos: ${filas.filter((r) => r.estado === 'nuevo').length}`;
  const tb = qs('#tbody'); tb.innerHTML = '';
  if (!lista.length) { tb.appendChild(el('tr', {}, [el('td', { colspan: 9, style: 'text-align:center;color:var(--gray-500);padding:24px;' }, ['Sin interesados aún.'])])); return; }
  lista.forEach((r) => {
    const sel = el('select', { style: 'min-width:120px;', onchange: async (e) => {
      const { error } = await supabase.from('interesados').update({ estado: e.target.value }).eq('id', r.id);
      if (error) showToast('No se pudo cambiar el estado', 'error'); else { r.estado = e.target.value; showToast('Estado actualizado', 'success'); pintar(); }
    } }, ESTADOS.map((s) => el('option', { value: s, ...(s === r.estado ? { selected: true } : {}) }, [s])));
    const tel = normalizarTelefono(r.celular);
    const msg = encodeURIComponent(`Hola ${r.nombre.split(' ')[0]}, te escribo por tu consulta de alquiler.`);
    const busca = [r.tipo_inmueble, r.uso, r.rubro].filter(Boolean).join(' · ');
    const ds = distritosDe(r), zona = zonaDe(r);
    tb.appendChild(el('tr', {}, [
      el('td', { class: 'n' }, [formatDate(r.created_at)]),
      el('td', {}, [el('strong', {}, [r.nombre]), el('div', { style: 'font-size:12px;color:var(--gray-500)' }, [`${r.edad ? r.edad + ' años · ' : ''}${r.celular}`])]),
      el('td', {}, [busca || '—']),
      el('td', { class: 'n', style: 'text-align:right;' }, [money(r.presupuesto_max)]),
      el('td', { style: 'text-align:center; min-width:90px;' }, [
        String(r.n_personas ?? '—'),
        ...(r.mascotas ? [el('div', { style: 'font-size:12px;color:var(--gray-500)' }, ['🐾 ' + (r.mascotas_detalle || 'mascotas')])] : []),
      ]),
      el('td', {}, ds.length
        ? [el('strong', {}, [ds[0]]),
           ...(ds.length > 1 ? [el('div', { style: 'font-size:12px;color:var(--color-primary);font-weight:600' }, ['+ ' + ds.slice(1).join(' · ')])] : []),
           ...(zona ? [el('div', { style: 'font-size:12px;color:var(--gray-500)' }, [zona])] : [])]
        : ['—']),
      el('td', { class: 'n' }, [r.fecha_mudanza ? formatDate(r.fecha_mudanza) : '—']),
      el('td', { class: 'n' }, [sel]),
      el('td', { class: 'n' }, [
        el('div', { style: 'display:flex; gap:6px; justify-content:flex-end;' }, [
          tel ? el('a', { class: 'btn btn-secondary btn-sm', target: '_blank', rel: 'noopener', href: `https://wa.me/${tel}?text=${msg}` }, ['WhatsApp']) : '',
          el('button', { class: 'btn btn-primary btn-sm', title: 'Convertirlo en oportunidad', onclick: () => aOportunidad(r) }, ['➜ Oportunidad']),
          el('button', { class: 'btn btn-tertiary btn-sm', title: 'Eliminar interesado', onclick: () => eliminar(r) }, ['🗑']),
        ]),
      ]),
    ]));
  });
}

async function eliminar(r) {
  if (!confirmAction(`¿Eliminar la ficha de ${r.nombre} (${r.celular})? Esta acción no se puede deshacer.`)) return;
  const { error } = await supabase.from('interesados').delete().eq('id', r.id);
  if (error) { showToast('No se pudo eliminar', 'error'); return; }
  filas = filas.filter((x) => x.id !== r.id);
  llenarDistritos();
  pintar();
  showToast('Interesado eliminado', 'success');
}

async function main() {
  const profile = await initShell('interesados');
  if (!profile) return;
  qs('#link-publico').value = new URL('../publico/', location.href).href;   // el landing: una sola URL para Facebook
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
  qs('#filter-distrito').addEventListener('change', pintar);
  await cargar();
}
main();

/* ------------------------- Pestañas de la pantalla ------------------------- */
// Las dos listas son dos caras del mismo trabajo: quién busca y quién ofrece.
document.querySelectorAll('.tab-btn[data-tab]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const t = btn.dataset.tab;
    document.querySelectorAll('.tab-btn[data-tab]').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-panel').forEach((p) => { p.style.display = p.id === `panel-${t}` ? 'block' : 'none'; });
    if (t === 'propietarios') await renderPropietarios();
  });
});

/* ------------------- Interesado → Oportunidad -------------------
 * No es literalmente un clic porque falta el dato que el interesado nunca dio:
 * cuál inmueble. Lo que se automatiza es todo lo demás — crear la persona y
 * proponer solo las secciones que le calzan por distrito y presupuesto — para
 * no tener que cruzar nada a mano.
 * ---------------------------------------------------------------- */
let seccionesCache = null;

async function aOportunidad(r) {
  try {
    if (!seccionesCache) seccionesCache = await seccionesParaCalce({ todas: true });
  } catch (e) { console.error(e); showToast('No se pudieron cargar los inmuebles.', 'error'); return; }

  const libres = seccionesCache.filter(estaLibre);
  const calzan = seccionesQueCalzan(r, libres);
  const otras = libres.filter((s2) => !calzan.some((c) => c.seccion.id === s2.id));
  const ocupadas = seccionesCache.filter((s2) => !estaLibre(s2));

  const opcion = (s2, motivo) => {
    const p = s2.propiedades ?? {};
    const precio = s2.precio_alquiler_referencial ? ` · ${money(s2.precio_alquiler_referencial)}` : '';
    const extra = motivo ? `  —  ${motivo.notas.join(', ')}` : '';
    return el('option', { value: s2.id }, `${p.nombre_referencial ?? ''} · ${s2.nombre}${precio}${extra}`);
  };

  const sel = el('select', {}, [
    ...(calzan.length ? [el('optgroup', { label: `✅ Le calzan (${calzan.length})` }, calzan.map((c) => opcion(c.seccion, c.motivo)))] : []),
    ...(otras.length ? [el('optgroup', { label: `Otros disponibles (${otras.length})` }, otras.map((s2) => opcion(s2)))] : []),
    ...(ocupadas.length ? [el('optgroup', { label: `Ocupados — anotarlo en espera (${ocupadas.length})` }, ocupadas.map((s2) => opcion(s2)))] : []),
  ]);
  if (!sel.options.length) { showToast('No hay inmuebles registrados para asignar.', 'info', 6000); return; }

  const etapa = el('select', {}, ['prospecto', 'visita_agendada', 'negociacion', 'separacion', 'firma_contrato']
    .map((e) => el('option', { value: e }, e.replace(/_/g, ' '))));
  const notas = el('textarea', { rows: '3', style: 'width:100%;' },
    [`Vino del formulario público. Busca en ${distritosDe(r).join(', ')}` +
     `${r.presupuesto_max ? `, hasta ${money(r.presupuesto_max)}` : ''}` +
     `${r.n_personas ? `, ${r.n_personas} personas` : ''}` +
     `${r.mascotas ? `, con mascotas (${r.mascotas_detalle || 'sin detalle'})` : ''}` +
     `${r.fecha_mudanza ? `. Se muda el ${formatDate(r.fecha_mudanza)}` : ''}.`]);

  modalSimple(`➜ Oportunidad · ${r.nombre}`, [
    el('p', { class: 'subtitle', style: 'margin-bottom:12px;' },
      calzan.length
        ? `${calzan.length} inmueble(s) libres le calzan por distrito y presupuesto. Aparecen primero.`
        : libres.length
          ? 'Ningún inmueble libre calza con lo que busca. Puedes asignarle otro igual.'
          : 'No tienes inmuebles libres ahora. Puedes anotarlo en espera de uno ocupado y te queda registrado para cuando se desocupe.'),
    campoSimple('Inmueble', sel), campoSimple('Etapa', etapa), campoSimple('Notas', notas),
  ], async () => {
    // La persona se crea con el rol de inquilino: es lo que va a ser si cierra.
    const persona = await createPersona(
      { nombre: r.nombre, telefono: r.celular, email: null, tipo_documento: null, numero_documento: null },
      ['inquilino']);
    await createOportunidad({
      tipo_operacion: 'alquiler', seccion_id: sel.value, persona_id: persona.id,
      etapa: etapa.value, fuente: r.origen || 'formulario público', notas: notas.value.trim() || null,
    });
    // El interesado pasa a "contactado": ya dejó de ser solo un dato suelto.
    await supabase.from('interesados').update({ estado: 'contactado' }).eq('id', r.id);
    r.estado = 'contactado'; pintar();
    showToast('Oportunidad creada. La verás en el módulo Oportunidades.', 'success', 6000);
  }, 'Crear oportunidad');
}

/* Modal mínimo propio: la pantalla de Interesados no tenía uno. */
function modalSimple(titulo, cuerpo, onGuardar, etiqueta = 'Guardar') {
  const cerrar = () => overlay.remove();
  const btn = el('button', { class: 'btn btn-primary', type: 'button' }, etiqueta);
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try { await onGuardar(); cerrar(); }
    catch (err) { console.error(err); showToast(err.message ?? 'No se pudo guardar.', 'error', 6000); btn.disabled = false; }
  });
  const overlay = el('div', { class: 'modal-overlay open' }, [
    el('div', { class: 'modal', style: 'max-width:560px; width:96vw;' }, [
      el('div', { class: 'modal-header' }, [el('h3', {}, titulo), el('button', { class: 'modal-close', type: 'button', onclick: cerrar }, '×')]),
      el('div', { class: 'modal-body' }, cuerpo),
      el('div', { class: 'modal-footer' }, [el('button', { class: 'btn btn-tertiary', type: 'button', onclick: cerrar }, 'Cancelar'), btn]),
    ]),
  ]);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) cerrar(); });
  document.body.append(overlay);
}
const campoSimple = (label, input) => el('div', { class: 'form-field', style: 'margin-bottom:12px;' }, [el('label', {}, label), input]);
