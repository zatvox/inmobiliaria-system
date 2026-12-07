/**
 * publicacion-ui.js — Ficha de publicación de una oportunidad de ALQUILER.
 * Autocompleta desde la sección, arma el texto del aviso (vista previa), permite
 * copiarlo, descargar las fotos numeradas en .zip y registrar dónde se publicó.
 * Facebook Marketplace no tiene API: el sistema PREPARA, la persona PEGA.
 * Regla: el aviso nunca lleva la dirección exacta (solo distrito y referencia).
 */
import { getContextoPublicacion, getPublicacion, savePublicacion, getSignedUrl } from './supabase-data.js';
import { el, showToast, setLoading } from './utils.js';

const TIPO_LABEL = { piso: 'Piso', departamento: 'Departamento', duplex: 'Dúplex', lote: 'Lote', oficina: 'Oficina', almacen: 'Almacén', local: 'Local', otro: 'Inmueble' };
const REDES = [['facebook_marketplace', 'Facebook Marketplace'], ['facebook_grupo', 'Grupo de Facebook'], ['instagram', 'Instagram'], ['urbania', 'Urbania'], ['adondevivir', 'Adondevivir'], ['otro', 'Otro']];
const ESTADOS = [['borrador', 'Borrador'], ['listo', 'Listo para publicar'], ['publicado', 'Publicado'], ['pausado', 'Pausado'], ['cerrado', 'Cerrado']];
const hoy = () => new Date().toISOString().slice(0, 10);
const num = (v) => (v === '' || v == null ? null : Number(v));
const fmt = (n) => Number(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

let jszipPromise = null;
function cargarJSZip() {
  if (globalThis.JSZip) return Promise.resolve(globalThis.JSZip);
  jszipPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
    s.onload = () => (globalThis.JSZip ? resolve(globalThis.JSZip) : reject(new Error('JSZip no se inició.')));
    s.onerror = () => reject(new Error('No se pudo cargar la librería ZIP. Revisa tu conexión.'));
    document.head.append(s);
  });
  return jszipPromise;
}

/* ------------------------------ texto del aviso ------------------------------ */
const VARIANTES = [
  { cab: (t, d) => `🏠 ${t} en alquiler — ${d}`, req: 'Requisitos:', disp: 'Disponible desde:', cta: '📲 Informes y visitas:' },
  { cab: (t, d) => `✨ Alquilo ${t.toLowerCase()} en ${d}`, req: 'Condiciones:', disp: 'Entrega:', cta: '📲 Escríbeme al WhatsApp:' },
  { cab: (t, d) => `📍 ${t} disponible en ${d} (alquiler)`, req: 'Requisitos para alquilar:', disp: 'Disponible:', cta: '📲 Agenda tu visita:' },
];
const plural = (n, s, p) => `${n} ${Number(n) === 1 ? s : p}`;

export function armarTextoAviso(p, ctx, variante = 0) {
  const v = VARIANTES[variante % VARIANTES.length];
  const s = ctx.seccion;
  const tipo = TIPO_LABEL[s.tipo_seccion] ?? 'Inmueble';
  const dist = p.distrito || '[DISTRITO]';
  const simb = p.moneda === 'USD' ? 'US$' : 'S/';
  const L = [];
  L.push(v.cab(tipo, dist));
  L.push(`${simb} ${p.precio ? fmt(p.precio) : '[PRECIO]'} mensual${p.incluye_servicios ? ` · servicios incluidos${p.servicios_detalle ? ` (${p.servicios_detalle})` : ''}` : (p.servicios_detalle ? ` · ${p.servicios_detalle}` : '')}`);
  L.push('');
  const carac = [];
  if (s.habitaciones != null) carac.push(plural(s.habitaciones, 'dormitorio', 'dormitorios'));
  if (s.banos != null) carac.push(plural(s.banos, 'baño', 'baños'));
  if (s.area_m2) carac.push(`${fmt(s.area_m2)} m²`);
  if (carac.length) L.push(`▪ ${carac.join(' · ')}`);
  const piso = [];
  if (p.piso != null && p.piso !== '') piso.push(`Piso ${p.piso}`);
  piso.push(p.amoblado ? 'amoblado' : 'sin amoblar');
  L.push(`▪ ${piso.join(' · ')}`);
  if (p.antiguedad_anios != null && p.antiguedad_anios !== '') L.push(`▪ ${Number(p.antiguedad_anios) === 0 ? 'Estreno' : `${plural(p.antiguedad_anios, 'año', 'años')} de antigüedad`}`);
  if (p.estacionamiento != null) L.push(`▪ ${p.estacionamiento ? 'Con' : 'Sin'} estacionamiento`);
  if (p.mascotas != null) L.push(`▪ ${p.mascotas ? 'Se aceptan' : 'No se aceptan'} mascotas`);
  if (p.referencia_zona) L.push(`▪ ${p.referencia_zona}`);
  if (p.descripcion?.trim()) { L.push(''); L.push(p.descripcion.trim()); }
  const req = [];
  if (p.garantia_meses) req.push(`${fmt(p.garantia_meses)} ${Number(p.garantia_meses) === 1 ? 'mes' : 'meses'} de garantía`);
  if (p.adelanto_meses) req.push(`${fmt(p.adelanto_meses)} ${Number(p.adelanto_meses) === 1 ? 'mes' : 'meses'} de adelanto`);
  if (p.requiere_aval) req.push('con aval');
  if (req.length || p.requisitos_notas) { L.push(''); L.push(`${v.req} ${[...req, p.requisitos_notas].filter(Boolean).join(', ')}`); }
  if (p.disponible_desde) { const [y, m, d] = p.disponible_desde.split('-'); L.push(`${v.disp} ${d}/${m}/${y}`); }
  L.push('');
  L.push(`${v.cta} ${p.whatsapp || '[WHATSAPP]'}`);
  return L.join('\n');
}

export function tituloAutomatico(p, ctx) {
  const s = ctx.seccion;
  const partes = [`${TIPO_LABEL[s.tipo_seccion] ?? 'Inmueble'} en alquiler`, p.distrito];
  if (s.habitaciones) partes.push(`${s.habitaciones} dorm`);
  if (s.area_m2) partes.push(`${fmt(s.area_m2)} m²`);
  if (p.precio) partes.push(`${p.moneda === 'USD' ? 'US$' : 'S/'} ${fmt(p.precio)}`);
  return partes.filter(Boolean).join(' · ').slice(0, 100);
}

/** Qué falta para pasar a "listo". */
export function faltantesParaListo(p, ctx) {
  const f = [];
  if (!(Number(p.precio) > 0)) f.push('precio');
  if (!p.distrito?.trim()) f.push('distrito');
  if ((ctx.fotos?.length ?? 0) < 3) f.push(`al menos 3 fotos (hay ${ctx.fotos?.length ?? 0})`);
  return f;
}

/* ---------------------------------- zip fotos --------------------------------- */
export async function descargarFotosZip(ctx, nombreBase) {
  const fotos = [...ctx.fotos].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)); // portada = orden 0 primero
  if (!fotos.length) throw new Error('Esta sección no tiene fotos cargadas en Inmuebles.');
  const JSZip = await cargarJSZip();
  const zip = new JSZip();
  let i = 0;
  for (const f of fotos) {
    const url = await getSignedUrl(f.url_storage, 300);
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`No se pudo bajar una foto (${resp.status}).`);
    const ext = (f.url_storage.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    i += 1;
    zip.file(`${String(i).padStart(2, '0')}.${ext}`, await resp.blob());
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `${nombreBase}.zip` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return fotos.length;
}

/* ------------------------------------- UI ------------------------------------- */
function inyectarEstilos() {
  if (document.getElementById('pub-estilos')) return;
  const s = document.createElement('style');
  s.id = 'pub-estilos';
  s.textContent = `
    .pub-cols { display:grid; grid-template-columns:minmax(0,1.15fr) minmax(0,1fr); gap:20px; align-items:start; }
    @media (max-width: 900px) { .pub-cols { grid-template-columns:1fr; } }
    .pub-blq { border:1px solid var(--gray-200,#E5E7EB); border-radius:10px; padding:12px 14px; margin-bottom:12px; background:#fff; }
    .pub-blq > h4 { margin:0 0 10px; font-size:14px; }
    .pub-g { display:grid; grid-template-columns:repeat(6, minmax(0,1fr)); gap:10px 12px; }
    .pub-g > div { grid-column:span var(--s,3); min-width:0; }
    .pub-g label { display:block; font-size:12px; margin-bottom:3px; color:var(--gray-600,#4B5563); }
    .pub-g input[type=text], .pub-g input[type=number], .pub-g input[type=date], .pub-g select, .pub-g textarea { width:100%; box-sizing:border-box; }
    .pub-g label.pub-chk { display:flex; }
    .pub-chk { display:flex; align-items:center; gap:6px; font-size:13px; padding-top:20px; }
    .pub-chk input { width:auto; }
    .pub-prev { white-space:pre-wrap; font-size:14px; line-height:1.7; background:#F9FAFB; border:1px solid var(--gray-200,#E5E7EB); border-radius:10px; padding:18px 20px; font-family:inherit; margin:0 0 10px; max-height:55vh; overflow:auto; }
    .pub-btns { display:flex; gap:8px; flex-wrap:wrap; }
    .pub-copiar { font-size:15px; padding:10px 18px; }
    .pub-cnt { font-size:11px; color:var(--gray-500,#6B7280); text-align:right; }
    .pub-cnt.mal { color:#DC2626; font-weight:700; }
    .pub-sticky { position:sticky; top:0; }
    .pub-red { display:grid; grid-template-columns:170px 1fr 140px auto; gap:8px; margin-bottom:6px; align-items:center; }
    .pub-aviso { background:#FEF3C7; border:1px solid #F59E0B; color:#92400E; border-radius:8px; padding:8px 12px; font-size:13px; margin-bottom:10px; }
  `;
  document.head.append(s);
}

export async function abrirPublicacion(op, alTerminar) {
  inyectarEstilos();
  document.getElementById('modal-publicacion')?.remove();
  if (!op.seccion_id) { showToast('Esta oportunidad no tiene sección asociada: edítala y elige la sección que se va a publicar.', 'warning', 6000); return; }

  let ctx, pub;
  try {
    [ctx, pub] = await Promise.all([getContextoPublicacion(op.seccion_id), getPublicacion(op.id)]);
  } catch (err) {
    console.error(err);
    showToast(/publicaciones/.test(err?.message ?? '') ? 'Falta ejecutar el SQL 34 (assets/sql/34_…) en Supabase.' : 'No se pudieron cargar los datos de la publicación.', 'error', 7000);
    return;
  }
  const s = ctx.seccion, prop = s.propiedades ?? {};
  const base = {
    titulo: '', descripcion: '', precio: s.precio_alquiler_referencial ?? '', moneda: 'PEN', incluye_servicios: false, servicios_detalle: '',
    amoblado: false, piso: '', antiguedad_anios: prop.anio_construccion ? Math.max(0, new Date().getFullYear() - prop.anio_construccion) : '',
    mascotas: null, estacionamiento: (s.cocheras ?? 0) > 0, disponible_desde: '', distrito: prop.distrito ?? '', referencia_zona: prop.zona ?? '',
    whatsapp: prop.propietario?.telefono ?? '', garantia_meses: '', adelanto_meses: '', requiere_aval: false, requisitos_notas: '',
    estado: 'borrador', publicado_en: [],
  };
  const p = { ...base, ...(pub ? Object.fromEntries(Object.entries(pub).map(([k, v]) => [k, v ?? base[k] ?? ''])) : {}) };
  if (pub) { p.mascotas = pub.mascotas; p.estacionamiento = pub.estacionamiento; }
  p.publicado_en = Array.isArray(pub?.publicado_en) ? pub.publicado_en.map((x) => ({ ...x })) : [];
  let variante = 0;
  let tituloManual = !!pub?.titulo;
  const estadoPrevio = pub?.estado ?? 'borrador';

  const prev = el('pre', { class: 'pub-prev' });
  const cnt = el('div', { class: 'pub-cnt' });
  const aviso = el('div', { class: 'pub-aviso', style: 'display:none;' });
  const redesBox = el('div', {});
  const refrescar = () => {
    if (!tituloManual) { p.titulo = tituloAutomatico(p, ctx); tituloEl.value = p.titulo; }
    prev.textContent = armarTextoAviso(p, ctx, variante);
    const n = (p.titulo ?? '').length;
    cnt.textContent = `${n}/100`; cnt.classList.toggle('mal', n > 100);
    const f = faltantesParaListo(p, ctx);
    aviso.style.display = f.length ? '' : 'none';
    aviso.textContent = f.length ? `Para pasar a “Listo” falta: ${f.join(', ')}.` : '';
  };

  // helpers de campos
  const campo = (label, ctrl, span = 3) => el('div', { style: `--s:${span};` }, [el('label', {}, label), ctrl]);
  const txt = (k, extra = {}) => { const i = el('input', { type: 'text', ...extra }); i.value = p[k] ?? ''; i.addEventListener('input', () => { p[k] = i.value; refrescar(); }); return i; };
  const numI = (k, step = '1', extra = {}) => { const i = el('input', { type: 'number', step, min: '0', ...extra }); i.value = p[k] ?? ''; i.addEventListener('input', () => { p[k] = i.value; refrescar(); }); return i; };
  const chk = (k, label) => { const i = el('input', { type: 'checkbox' }); i.checked = !!p[k]; i.addEventListener('change', () => { p[k] = i.checked; refrescar(); }); return el('div', { style: '--s:2;' }, [el('label', { class: 'pub-chk' }, [i, label])]); };
  const triSel = (k) => {
    const sel = el('select', {}, [['', 'Sin especificar'], ['si', 'Sí'], ['no', 'No']].map(([v, t]) => el('option', { value: v }, t)));
    sel.value = p[k] === true ? 'si' : p[k] === false ? 'no' : '';
    sel.addEventListener('change', () => { p[k] = sel.value === 'si' ? true : sel.value === 'no' ? false : null; refrescar(); });
    return sel;
  };

  const tituloEl = el('input', { type: 'text', maxlength: '100' });
  tituloEl.value = p.titulo || '';
  tituloEl.addEventListener('input', () => { tituloManual = true; p.titulo = tituloEl.value; refrescar(); });
  const descEl = el('textarea', { rows: '4', placeholder: 'Cuenta lo mejor del inmueble en 2-3 líneas. Cámbiala entre avisos: Facebook penaliza el texto idéntico repetido.' });
  descEl.value = p.descripcion ?? '';
  descEl.addEventListener('input', () => { p.descripcion = descEl.value; refrescar(); });
  const monedaSel = el('select', {}, [['PEN', 'Soles (S/)'], ['USD', 'Dólares (US$)']].map(([v, t]) => el('option', { value: v }, t)));
  monedaSel.value = p.moneda; monedaSel.addEventListener('change', () => { p.moneda = monedaSel.value; refrescar(); });
  const estadoSel = el('select', {}, ESTADOS.map(([v, t]) => el('option', { value: v }, t)));
  estadoSel.value = p.estado;
  const fechaDisp = el('input', { type: 'date' }); fechaDisp.value = p.disponible_desde ?? '';
  fechaDisp.addEventListener('change', () => { p.disponible_desde = fechaDisp.value; refrescar(); });

  const pintarRedes = () => {
    redesBox.innerHTML = '';
    p.publicado_en.forEach((r, i) => {
      const red = el('select', {}, REDES.map(([v, t]) => el('option', { value: v }, t))); red.value = r.red ?? 'facebook_marketplace';
      const url = el('input', { type: 'text', placeholder: 'Enlace del aviso publicado' }); url.value = r.url ?? '';
      const fec = el('input', { type: 'date' }); fec.value = r.fecha ?? hoy();
      red.addEventListener('change', () => { r.red = red.value; }); url.addEventListener('input', () => { r.url = url.value; }); fec.addEventListener('change', () => { r.fecha = fec.value; });
      redesBox.append(el('div', { class: 'pub-red' }, [red, url, fec, el('button', { type: 'button', class: 'btn btn-tertiary btn-sm', onclick: () => { p.publicado_en.splice(i, 1); pintarRedes(); } }, '✕')]));
    });
    if (!p.publicado_en.length) redesBox.append(el('div', { class: 'hint' }, 'Aún no registras dónde publicaste. Así sabrás dónde bajar el aviso cuando se alquile.'));
  };

  const cerrar = () => overlay.remove();
  const btnGuardar = el('button', { class: 'btn btn-primary', type: 'button' }, 'Guardar publicación');
  btnGuardar.addEventListener('click', async () => {
    if ((p.titulo ?? '').length > 100) { showToast('El título supera los 100 caracteres.', 'error'); return; }
    let estado = estadoSel.value;
    if (['listo', 'publicado'].includes(estado)) {
      const f = faltantesParaListo(p, ctx);
      if (f.length) { showToast(`No puede pasar a “${estado}”: falta ${f.join(', ')}.`, 'error', 6000); estadoSel.value = estadoPrevio; return; }
    }
    if (estado === 'publicado' && !p.publicado_en.length) { p.publicado_en.push({ red: 'facebook_marketplace', url: '', fecha: hoy() }); pintarRedes(); showToast('Registra el enlace del aviso y vuelve a guardar.', 'info', 5000); return; }
    const payload = {
      oportunidad_id: op.id, seccion_id: op.seccion_id, titulo: p.titulo || null, descripcion: p.descripcion || null,
      precio: num(p.precio), moneda: p.moneda, incluye_servicios: !!p.incluye_servicios, servicios_detalle: p.servicios_detalle || null,
      amoblado: !!p.amoblado, piso: num(p.piso), antiguedad_anios: num(p.antiguedad_anios), mascotas: p.mascotas, estacionamiento: p.estacionamiento,
      disponible_desde: p.disponible_desde || null, distrito: p.distrito || null, referencia_zona: p.referencia_zona || null, whatsapp: p.whatsapp || null,
      garantia_meses: num(p.garantia_meses), adelanto_meses: num(p.adelanto_meses), requiere_aval: !!p.requiere_aval, requisitos_notas: p.requisitos_notas || null,
      estado, publicado_en: p.publicado_en.filter((r) => r.red || r.url),
    };
    setLoading(btnGuardar, true, 'Guardando…');
    try {
      const guardada = await savePublicacion(payload, pub?.id ?? '');
      showToast(estado === 'listo' ? 'Publicación lista para publicar. Copia el texto y descarga las fotos.' : 'Publicación guardada.', 'success');
      alTerminar?.(guardada);
      cerrar();
    } catch (err) {
      console.error(err);
      showToast('No se pudo guardar la publicación.', 'error');
    } finally { setLoading(btnGuardar, false); }
  });

  const btnCopiar = el('button', { class: 'btn btn-primary pub-copiar', type: 'button', onclick: async () => {
    const texto = armarTextoAviso(p, ctx, variante);
    try { await navigator.clipboard.writeText(texto); showToast('Texto copiado. Pégalo en Marketplace.', 'success'); }
    catch { const ta = el('textarea', { style: 'position:fixed; opacity:0;' }); ta.value = texto; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); showToast('Texto copiado. Pégalo en Marketplace.', 'success'); }
  } }, '📋 Copiar texto');
  const btnTitulo = el('button', { class: 'btn btn-secondary', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(p.titulo ?? ''); showToast('Título copiado.', 'success'); } catch { showToast('No se pudo copiar el título.', 'error'); } } }, 'Copiar título');
  const btnVariar = el('button', { class: 'btn btn-tertiary', type: 'button', title: 'Cambia la redacción para no repetir el mismo texto en varios avisos', onclick: () => { variante += 1; refrescar(); } }, '🔀 Variar redacción');
  const btnZip = el('button', { class: 'btn btn-secondary', type: 'button', onclick: async () => {
    setLoading(btnZip, true, 'Preparando…');
    try { const n = await descargarFotosZip(ctx, `fotos-${(s.nombre ?? 'inmueble').replace(/[^\w]+/g, '_')}`); showToast(`${n} foto${n === 1 ? '' : 's'} descargada${n === 1 ? '' : 's'} (01 = portada).`, 'success'); }
    catch (err) { console.error(err); showToast(err?.message ?? 'No se pudo armar el zip.', 'error', 6000); }
    finally { setLoading(btnZip, false); }
  } }, `📦 Descargar fotos (${ctx.fotos.length})`);

  const bloque1 = el('div', {}, [
    el('div', { class: 'pub-blq' }, [el('h4', {}, '1 · Datos del aviso'), el('div', { class: 'pub-g' }, [
      el('div', { style: '--s:6;' }, [el('label', {}, 'Título (máx. 100)'), tituloEl, cnt]),
      campo('Precio mensual', numI('precio', '0.01'), 2), campo('Moneda', monedaSel, 2), campo('Estado del aviso', estadoSel, 2),
      chk('incluye_servicios', 'Incluye servicios'), el('div', { style: '--s:4;' }, [el('label', {}, 'Detalle de servicios'), txt('servicios_detalle', { placeholder: 'agua incluida, luz aparte' })]),
      campo('Piso', numI('piso'), 2), campo('Antigüedad (años)', numI('antiguedad_anios'), 2), campo('Disponible desde', fechaDisp, 2),
      chk('amoblado', 'Amoblado'), campo('Mascotas', triSel('mascotas'), 2), campo('Estacionamiento', triSel('estacionamiento'), 2),
      campo('Distrito (público)', txt('distrito'), 3), campo('Referencia de zona (sin dirección exacta)', txt('referencia_zona', { placeholder: 'a 3 cuadras del óvalo…' }), 3),
      el('div', { style: '--s:6;' }, [el('label', {}, 'Descripción'), descEl]),
    ])]),
    el('div', { class: 'pub-blq' }, [el('h4', {}, 'Requisitos al inquilino'), el('div', { class: 'pub-g' }, [
      campo('Garantía (meses)', numI('garantia_meses', '0.5'), 2), campo('Adelanto (meses)', numI('adelanto_meses', '0.5'), 2), chk('requiere_aval', 'Requiere aval'),
      el('div', { style: '--s:6;' }, [el('label', {}, 'Notas de requisitos'), txt('requisitos_notas', { placeholder: 'Ej. contrato mínimo 1 año' })]),
      campo('WhatsApp para informes', txt('whatsapp', { placeholder: '+51 9…' }), 3),
    ])]),
  ]);
  const bloque3 = el('div', { class: 'pub-blq' }, [
    el('h4', {}, '3 · Dónde se publicó'), redesBox,
    el('button', { type: 'button', class: 'btn btn-tertiary btn-sm', onclick: () => { p.publicado_en.push({ red: 'facebook_marketplace', url: '', fecha: hoy() }); pintarRedes(); } }, '+ Agregar publicación'),
  ]);

  const overlay = el('div', { class: 'modal-overlay open', id: 'modal-publicacion', 'aria-hidden': 'false' }, [
    el('div', { class: 'modal', style: 'max-width:1180px; width:97vw;' }, [
      el('div', { class: 'modal-header' }, [
        el('h3', {}, `📣 Publicación · ${prop.nombre_referencial ?? ''} · ${s.nombre}`),
        el('button', { class: 'modal-close', type: 'button', 'aria-label': 'Cerrar', onclick: cerrar }, '×'),
      ]),
      el('div', { class: 'modal-body', style: 'max-height:76vh; overflow:auto;' }, [
        aviso,
        el('div', { class: 'pub-cols' }, [
          bloque1,
          el('div', { class: 'pub-sticky' }, [
            el('div', { class: 'pub-blq' }, [el('h4', {}, '2 · Vista previa del aviso (tal como se pega)'), prev, el('div', { class: 'pub-btns' }, [btnCopiar, btnTitulo, btnVariar, btnZip])]),
            bloque3,
          ]),
        ]),
      ]),
      el('div', { class: 'modal-footer' }, [el('button', { class: 'btn btn-tertiary', type: 'button', onclick: cerrar }, 'Cerrar'), btnGuardar]),
    ]),
  ]);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) cerrar(); });
  document.body.append(overlay);
  pintarRedes();
  refrescar();
}
