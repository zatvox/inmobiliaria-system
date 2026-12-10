/**
 * busco-inmueble.js — Formulario PÚBLICO de interesados (sin login).
 * Solo usa 3 RPC (public_*): no lee tablas. Ver assets/sql/41_*.sql
 */
import { supabase } from './supabase-client.js';

const $ = (s) => document.querySelector(s);
const val = {};
let paso = 1;
const TOTAL = 4;

// chips (mascotas, tipo, uso)
document.querySelectorAll('.chips').forEach((g) => {
  g.addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    g.querySelectorAll('.chip').forEach((c) => c.classList.remove('on'));
    b.classList.add('on');
    val[g.dataset.group] = b.dataset.v;
    if (g.dataset.group === 'mascotas') $('#wrap-masc').classList.toggle('hide', b.dataset.v !== 'true');
    if (g.dataset.group === 'uso') $('#wrap-rubro').classList.toggle('hide', b.dataset.v !== 'negocio');
  });
});

const v = (id) => ($('#' + id)?.value ?? '').trim();

function validar(p) {
  if (p === 1) {
    if (v('nombre').length < 3) return 'Escribe tu nombre completo.';
    if (v('celular').replace(/\D/g, '').length < 7) return 'Escribe un celular válido.';
    const e = Number(v('edad')); if (v('edad') && (e < 18 || e > 99)) return 'Revisa tu edad.';
  }
  if (p === 2 && !(Number(v('n_personas')) >= 1)) return 'Indica cuántas personas serán.';
  if (p === 3) {
    if (!val.tipo_inmueble) return 'Elige el tipo de inmueble.';
    if (!val.uso) return 'Indica si es vivienda o negocio.';
    if (!(Number(v('presupuesto_max')) > 0)) return 'Indica tu presupuesto máximo.';
  }
  return '';
}

function mostrar() {
  document.querySelectorAll('section[data-step]').forEach((s) => s.classList.toggle('hide', Number(s.dataset.step) !== paso));
  $('#bar').style.width = `${(paso / TOTAL) * 100}%`;
  $('#atras').classList.toggle('hide', paso === 1);
  $('#sig').textContent = paso === TOTAL ? 'Ver inmuebles disponibles' : 'Siguiente';
  $('#err').textContent = '';
}
$('#atras').onclick = () => { paso = Math.max(1, paso - 1); mostrar(); };
$('#sig').onclick = async () => {
  const m = validar(paso);
  if (m) { $('#err').textContent = m; return; }
  if (paso < TOTAL) { paso++; mostrar(); return; }
  await enviar();
};

async function enviar() {
  const btn = $('#sig'); btn.disabled = true; btn.textContent = 'Enviando…';
  const payload = {
    nombre: v('nombre'), edad: v('edad'), celular: v('celular'),
    n_personas: v('n_personas'),
    mascotas: val.mascotas ?? '', mascotas_detalle: v('mascotas_detalle'),
    tipo_inmueble: val.tipo_inmueble, uso: val.uso, rubro: v('rubro'),
    presupuesto_max: v('presupuesto_max'), zona_preferida: v('zona_preferida'),
    fecha_mudanza: v('fecha_mudanza'), comentario: v('comentario'),
    website: v('website'),
    origen: new URLSearchParams(location.search).get('o') || 'facebook',
  };
  const { error } = await supabase.rpc('public_registrar_interesado', { p: payload });
  if (error) { $('#err').textContent = 'No pudimos guardar tus datos. Intenta de nuevo.'; btn.disabled = false; btn.textContent = 'Ver inmuebles disponibles'; return; }
  await mostrarResultados();
}

const money = (n) => `S/ ${Number(n).toLocaleString('es-PE', { maximumFractionDigits: 0 })}`;
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const GRUPO = { departamento: ['piso', 'departamento', 'duplex'], local: ['local', 'almacen'], oficina: ['oficina'], otro: ['lote', 'otro'] };

function coincide(i) {
  const tipoOk = !val.tipo_inmueble || (GRUPO[val.tipo_inmueble] ?? []).includes(i.tipo_seccion);
  const presu = Number(v('presupuesto_max'));
  const precioOk = !presu || Number(i.precio) <= presu * 1.1;
  const z = norm(v('zona_preferida'));
  const zonaOk = !z || norm(`${i.distrito} ${i.zona}`).includes(z);
  return tipoOk && precioOk && zonaOk;
}

async function firmar(fotos) {
  if (!fotos?.length) return [];
  const { data } = await supabase.storage.from('inmuebles').createSignedUrls(fotos, 3600);
  return (data ?? []).map((d) => d.signedUrl).filter(Boolean);
}

function tarjeta(i, urls, wa, alquilado) {
  const d = document.createElement('div'); d.className = 'inm';
  const fotos = urls.length
    ? `<div class="fotos">${urls.map((u) => `<img loading="lazy" src="${u}" alt="">`).join('')}</div>`
    : '<div class="nofoto">🏠</div>';
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const datos = [i.habitaciones ? `${i.habitaciones} dorm.` : '', i.banos ? `${i.banos} baño(s)` : '', i.area_m2 ? `${i.area_m2} m²` : '', i.amoblado ? 'Amoblado' : ''].filter(Boolean).join(' · ');
  const zona = [i.distrito, i.zona].filter(Boolean).join(' · ');
  const msg = encodeURIComponent(`Hola, vi el formulario y me interesa: ${i.titulo} (${money(i.precio)}). Mi nombre es ${v('nombre')}.`);
  const numero = (i.whatsapp || wa || '').replace(/\D/g, '');
  d.innerHTML = `${fotos}<div class="body">
    <span class="tag ${alquilado ? 'alq' : ''}">${alquilado ? 'Alquilado' : 'Disponible'}</span>
    <div style="font-weight:700;margin-top:6px">${esc(i.titulo)}</div>
    <div class="precio">${money(i.precio)}<span style="font-size:.8rem;font-weight:400;color:var(--gray-500)"> /mes</span></div>
    ${zona ? `<div class="meta">📍 ${esc(zona)}</div>` : ''}
    ${datos ? `<div class="meta">${esc(datos)}</div>` : ''}
    ${i.descripcion ? `<div class="meta" style="color:var(--gray-700)">${esc(i.descripcion)}</div>` : ''}
    ${!alquilado && numero ? `<a class="wa" target="_blank" rel="noopener" href="https://wa.me/${numero}?text=${msg}">💬 Quiero verlo por WhatsApp</a>` : ''}
  </div>`;
  return d;
}

async function mostrarResultados() {
  $('#card-form').classList.add('hide');
  const cont = $('#resultados'); cont.classList.remove('hide');
  cont.innerHTML = '<div class="card">Buscando inmuebles…</div>';
  const [{ data: lista }, { data: wa }] = await Promise.all([supabase.rpc('public_inmuebles_alquiler'), supabase.rpc('public_contacto')]);
  const todos = lista ?? [];
  const disp = todos.filter((i) => i.estado_pub === 'disponible');
  const alq = todos.filter((i) => i.estado_pub === 'alquilado');
  cont.innerHTML = '';
  const aviso = (t, s) => { const c = document.createElement('div'); c.className = 'card'; c.innerHTML = `<h1>${t}</h1><p class="sub" style="margin:0">${s}</p>`; cont.appendChild(c); };
  const pintar = async (arr, titulo, alquilado) => {
    if (!arr.length) return;
    const h = document.createElement('div'); h.className = 'sep'; h.textContent = titulo; cont.appendChild(h);
    for (const i of arr) cont.appendChild(tarjeta(i, await firmar(i.fotos), wa, alquilado));
  };
  if (disp.length) {
    const ok = disp.filter(coincide), resto = disp.filter((i) => !coincide(i));
    aviso('¡Gracias, ' + (v('nombre').split(' ')[0] || '') + '!', 'Recibimos tus datos. Estas son las opciones disponibles ahora; te contactaremos si aparece algo que se ajuste mejor.');
    await pintar(ok, '✅ Se ajustan a lo que buscas', false);
    await pintar(resto, ok.length ? 'Otras opciones disponibles' : 'Opciones disponibles', false);
  } else {
    aviso('¡Gracias, ' + (v('nombre').split(' ')[0] || '') + '!', 'Por ahora no tenemos inmuebles disponibles. Guardamos lo que buscas y te avisaremos apenas se libere uno. Mientras tanto, mira lo que tenemos alquilado:');
    await pintar(alq, 'Inmuebles ya alquilados (referencia)', true);
  }
}
mostrar();
