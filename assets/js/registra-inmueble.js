/**
 * registra-inmueble.js — Formulario PÚBLICO de PROPIETARIOS (sin login).
 *
 * Hermano de busco-inmueble.js, pero con un final distinto: al dueño NO se le
 * muestran los inmuebles disponibles (son de otros dueños y no le aportan
 * nada), solo el historial de lo ya alquilado como prueba de trabajo, más el
 * aviso de que su registro entra a revisión.
 *
 * Solo usa RPC public_*: no lee tablas. Ver assets/sql/46_*.sql
 */
import { supabase } from './supabase-client.js';
import { activarZoom } from './lightbox.js';

const $ = (s) => document.querySelector(s);
const val = {};
let paso = 1;
const TOTAL = 3;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const v = (id) => $(`#${id}`)?.value.trim() ?? '';
const money = (n) => `S/ ${Number(n || 0).toLocaleString('es-PE')}`;

// Respaldo si public_distritos() aún no existe, para que el form nunca quede sin lista.
const DISTRITOS_BASE = ['Ate', 'Barranco', 'Breña', 'Carabayllo', 'Cercado de Lima', 'Chaclacayo', 'Chorrillos', 'Cieneguilla',
  'Comas', 'El Agustino', 'Independencia', 'Jesús María', 'La Molina', 'La Victoria', 'Lince', 'Los Olivos', 'Lurigancho-Chosica',
  'Lurín', 'Magdalena del Mar', 'Miraflores', 'Pachacámac', 'Pueblo Libre', 'Puente Piedra', 'Rímac', 'San Borja', 'San Isidro',
  'San Juan de Lurigancho', 'San Juan de Miraflores', 'San Luis', 'San Martín de Porres', 'San Miguel', 'Santa Anita',
  'Santiago de Surco', 'Surquillo', 'Villa El Salvador', 'Villa María del Triunfo'];

const TIPOS = ['Departamento', 'Casa', 'Cuarto', 'Local comercial', 'Oficina', 'Terreno', 'Otro'];
const SERVICIOS = ['Agua', 'Luz', 'Internet', 'Gas', 'Cable', 'Mantenimiento'];

/* ------------------------------ grupos de chips ------------------------------ */
// `multi` guarda un array (servicios); el resto guarda un solo valor.
function chips(contId, opciones, campo, { multi = false } = {}) {
  const cont = $(`#${contId}`);
  if (!cont) return;
  cont.innerHTML = opciones.map(([valor, txt]) => `<button type="button" class="chip" data-v="${esc(valor)}">${esc(txt)}</button>`).join('');
  cont.addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    if (multi) {
      const lista = val[campo] ?? (val[campo] = []);
      const i = lista.indexOf(b.dataset.v);
      i >= 0 ? lista.splice(i, 1) : lista.push(b.dataset.v);
      b.classList.toggle('on', i < 0);
    } else {
      val[campo] = val[campo] === b.dataset.v ? undefined : b.dataset.v;
      cont.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.v === val[campo]));
    }
  });
}

async function cargarDistritos() {
  let lista = DISTRITOS_BASE;
  try {
    const { data } = await supabase.rpc('public_distritos');
    if (Array.isArray(data) && data.length) lista = data.map((d) => d.nombre ?? d).filter(Boolean);
  } catch (e) { console.warn('public_distritos no disponible, se usa la lista base', e); }
  $('#distrito').innerHTML = '<option value="">Elige el distrito…</option>'
    + lista.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')
    + '<option value="__otro">Otro (lo escribo)</option>';
  $('#distrito').addEventListener('change', (e) => {
    if (e.target.value !== '__otro') return;
    const txt = prompt('¿En qué distrito está el inmueble?');
    if (!txt?.trim()) { e.target.value = ''; return; }
    const o = document.createElement('option');
    o.value = o.textContent = txt.trim();
    e.target.insertBefore(o, e.target.lastElementChild);
    e.target.value = o.value;
  });
}

/* --------------------------------- pasos --------------------------------- */
function valida() {
  const err = $('#err');
  if (paso === 1) {
    if (v('nombre').length < 3) return (err.textContent = 'Escribe tu nombre.', false);
    if (v('celular').replace(/\D/g, '').length < 7) return (err.textContent = 'Escribe un celular válido.', false);
    const c = v('correo');
    if (c && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) return (err.textContent = 'Revisa el correo.', false);
  }
  if (paso === 2) {
    if (!v('distrito')) return (err.textContent = 'Elige el distrito.', false);
    if (!val.tipo_inmueble) return (err.textContent = 'Elige el tipo de inmueble.', false);
    if (!(Number(v('precio_esperado')) > 0)) return (err.textContent = 'Escribe cuánto esperas cobrar al mes.', false);
  }
  err.textContent = '';
  return true;
}

function pintarPaso() {
  document.querySelectorAll('[data-paso]').forEach((s) => s.classList.toggle('hide', s.dataset.paso !== String(paso)));
  $('#barra').style.width = `${(paso / TOTAL) * 100}%`;
  $('#atras').classList.toggle('hide', paso === 1);
  $('#sig').textContent = paso === TOTAL ? 'Registrar mi inmueble' : 'Siguiente';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function enviar() {
  const btn = $('#sig');
  btn.disabled = true; btn.textContent = 'Registrando…';
  const si = (x) => (x === 'Sí' ? true : x === 'No' ? false : null);
  const payload = {
    website: v('website'),                       // honeypot
    nombre: v('nombre'), celular: v('celular'), correo: v('correo'),
    distrito: v('distrito'), tipo_inmueble: val.tipo_inmueble, precio_esperado: v('precio_esperado'),
    referencia: v('referencia'), area_m2: v('area_m2'), habitaciones: v('habitaciones'),
    banos: v('banos'), piso: v('piso'), amoblado: val.amoblado ?? '',
    estacionamiento: si(val.estacionamiento), acepta_mascotas: si(val.mascotas),
    servicios: val.servicios ?? [], disponible_desde: v('disponible_desde'),
    descripcion: v('descripcion'), cantidad_inmuebles: v('cantidad_inmuebles'),
    origen: 'facebook',
  };
  const { error } = await supabase.rpc('public_registrar_propietario', { p: payload });
  if (error) {
    console.error(error);
    $('#err').textContent = 'No pudimos guardar tus datos. Intenta de nuevo.';
    btn.disabled = false; btn.textContent = 'Registrar mi inmueble';
    return;
  }
  await mostrarGracias();
}

/* -------------------------- pantalla final -------------------------- */
async function mostrarGracias() {
  $('#card-form').classList.add('hide');
  const cont = $('#resultados');
  cont.classList.remove('hide');
  cont.innerHTML = '<div class="card">Guardando tu registro…</div>';

  const canal = v('correo') ? `tu WhatsApp ${v('celular')} o tu correo` : `tu WhatsApp ${v('celular')}`;
  cont.innerHTML = `<div class="card ok">
      <h1>¡Gracias, ${esc(v('nombre').split(' ')[0])}!</h1>
      <p class="sub" style="margin:0 0 10px">Tu registro está <strong>en revisión por 24 h</strong>. Te notificaremos a ${esc(canal)} apenas lo revisemos.</p>
      <p class="sub" style="margin:0">Tu ${esc((val.tipo_inmueble || 'inmueble').toLowerCase())} en ${esc(v('distrito'))} por ${esc(money(v('precio_esperado')))} al mes queda anotado.</p>
    </div>`;

  // Historial de lo ya alquilado: es la prueba de trabajo que le interesa a un
  // dueño. Los disponibles son de otros dueños, así que no se le muestran.
  try {
    const { data } = await supabase.rpc('public_inmuebles_alquiler');
    const alq = (data ?? []).filter((i) => i.estado_pub === 'alquilado');
    if (!alq.length) return;
    const bloque = document.createElement('div');
    bloque.className = 'card';
    bloque.innerHTML = `<h2>Inmuebles que ya hemos alquilado</h2>
      <p class="sub">${alq.length} inmueble(s) colocados. El tuyo puede ser el siguiente.</p>`;
    cont.appendChild(bloque);
    for (const i of alq) bloque.appendChild(await tarjeta(i));
    activarZoom('.inm img', '.card');
  } catch (e) { console.warn('No se pudo cargar el historial', e); }
}

async function tarjeta(i) {
  const d = document.createElement('div');
  d.className = 'inm';
  const url = (await firmar(i.fotos))[0];
  d.innerHTML = `${url ? `<img src="${esc(url)}" alt="" loading="lazy" />` : ''}
    <div class="cuerpo">
      <span class="tag">Alquilado</span>
      <h3>${esc(i.titulo ?? i.nombre ?? 'Inmueble')}</h3>
      <p>${esc(i.distrito ?? '')}${i.area_m2 ? ` · ${esc(i.area_m2)} m²` : ''}</p>
    </div>`;
  return d;
}

/** Las fotos viven en un bucket privado: se piden URLs firmadas de corta vida. */
async function firmar(paths) {
  if (!paths?.length) return [];
  try {
    const { data } = await supabase.storage.from('inmuebles').createSignedUrls(paths.slice(0, 1), 3600);
    return (data ?? []).map((x) => x.signedUrl).filter(Boolean);
  } catch { return []; }
}

/* --------------------------------- inicio --------------------------------- */
chips('tipo', TIPOS.map((t) => [t, t]), 'tipo_inmueble');
chips('amoblado', [['no', 'No'], ['parcial', 'Parcialmente'], ['si', 'Sí, amoblado']], 'amoblado');
chips('servicios', SERVICIOS.map((s) => [s, s]), 'servicios', { multi: true });
chips('mascotas', [['Sí', 'Sí'], ['No', 'No']], 'mascotas');
chips('estacionamiento', [['Sí', 'Sí'], ['No', 'No']], 'estacionamiento');
cargarDistritos();

$('#sig').addEventListener('click', () => {
  if (!valida()) return;
  if (paso === TOTAL) { enviar(); return; }
  paso += 1; pintarPaso();
});
$('#atras').addEventListener('click', () => { if (paso > 1) { paso -= 1; pintarPaso(); } });
pintarPaso();
