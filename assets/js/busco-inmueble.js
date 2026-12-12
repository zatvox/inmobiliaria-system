/**
 * busco-inmueble.js — Formulario PÚBLICO de interesados (sin login).
 * Solo usa RPC public_*: no lee tablas. Ver assets/sql/41_*.sql y 42_*.sql
 *
 * Distrito: se elige de una lista (catálogo) con buscador en vivo, para que el
 * filtro de resultados no dependa de cómo lo escriba el interesado. Si su
 * distrito no está, puede agregarlo a mano como "extra".
 */
import { supabase } from './supabase-client.js';
import { activarZoom } from './lightbox.js';

const $ = (s) => document.querySelector(s);
const val = {};
let paso = 1;
const TOTAL = 3;

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Respaldo: 43 distritos de Lima Metropolitana (mismos del SQL 06). Se usa si
// la RPC public_distritos() aún no existe, para que el formulario nunca quede
// sin lista.
const DISTRITOS_BASE = ['Ancón', 'Ate', 'Barranco', 'Breña', 'Carabayllo', 'Chaclacayo', 'Chorrillos', 'Cieneguilla', 'Comas', 'El Agustino', 'Independencia', 'Jesús María', 'La Molina', 'La Victoria', 'Lima (Cercado)', 'Lince', 'Los Olivos', 'Lurigancho (Chosica)', 'Lurín', 'Magdalena del Mar', 'Miraflores', 'Pachacámac', 'Pucusana', 'Pueblo Libre', 'Puente Piedra', 'Punta Hermosa', 'Punta Negra', 'Rímac', 'San Bartolo', 'San Borja', 'San Isidro', 'San Juan de Lurigancho', 'San Juan de Miraflores', 'San Luis', 'San Martín de Porres', 'San Miguel', 'Santa Anita', 'Santa María del Mar', 'Santa Rosa', 'Santiago de Surco', 'Surquillo', 'Villa El Salvador', 'Villa María del Triunfo'];
let DISTRITOS = DISTRITOS_BASE;

(async () => {
  try {
    const { data } = await supabase.rpc('public_distritos');
    if (Array.isArray(data) && data.length) DISTRITOS = data;
  } catch { /* se queda con la lista base */ }
})();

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

// ---------------------------------------------------------------------------
// Combobox de distrito: filtra en vivo y permite agregar uno que no esté
// ---------------------------------------------------------------------------
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const inp = $('#distrito_q');
const lista = $('#distrito_list');
let marcado = -1;

function opciones() {
  const q = norm(inp.value.trim());
  const ya = (d) => (val.distritos ?? []).some((x) => norm(x) === norm(d));
  const hit = DISTRITOS.filter((d) => norm(d).includes(q) && !ya(d)).slice(0, 60);
  const exacto = DISTRITOS.some((d) => norm(d) === q);
  const ops = hit.map((d) => ({ v: d, nuevo: false }));
  if (q.length >= 3 && !exacto && !ya(inp.value.trim())) ops.push({ v: inp.value.trim(), nuevo: true });
  return ops;
}

function pintarLista() {
  const ops = opciones();
  marcado = ops.length ? 0 : -1;
  lista.innerHTML = ops.length
    ? ops.map((o, i) => `<div class="combo-op${o.nuevo ? ' nuevo' : ''}${i === 0 ? ' sel' : ''}" role="option" data-v="${esc(o.v)}">${o.nuevo ? `➕ Usar “${esc(o.v)}”` : esc(o.v)}</div>`).join('')
    : '<div class="combo-vacio">Escribe al menos 3 letras para agregarlo.</div>';
  lista.hidden = false;
  inp.setAttribute('aria-expanded', 'true');
}

function cerrarLista() { lista.hidden = true; inp.setAttribute('aria-expanded', 'false'); }

// Los distritos elegidos se muestran como fichas; la ✕ quita uno.
function pintarElegidos() {
  const ds = val.distritos ?? [];
  $('#distrito_sel').innerHTML = ds
    .map((d, i) => `<span class="elegido">📍 ${esc(d)} <button type="button" data-i="${i}" aria-label="Quitar ${esc(d)}">✕</button></span>`)
    .join('');
  inp.placeholder = ds.length ? 'Agregar otro distrito…' : 'Escribe para buscar: Ate, Santa Anita…';
}
$('#distrito_sel').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-i]'); if (!b) return;
  val.distritos.splice(Number(b.dataset.i), 1);
  pintarElegidos();
});

function elegir(d) {
  val.distritos = val.distritos ?? [];
  if (!val.distritos.some((x) => norm(x) === norm(d)) && val.distritos.length < 10) val.distritos.push(d);
  inp.value = '';
  cerrarLista();
  pintarElegidos();
  inp.focus();
  $('#err').textContent = '';
}

inp.addEventListener('input', pintarLista);
inp.addEventListener('focus', pintarLista);
inp.addEventListener('blur', () => setTimeout(cerrarLista, 150));
inp.addEventListener('keydown', (e) => {
  const ops = [...lista.querySelectorAll('.combo-op')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!ops.length) return;
    marcado = (marcado + (e.key === 'ArrowDown' ? 1 : -1) + ops.length) % ops.length;
    ops.forEach((o, i) => o.classList.toggle('sel', i === marcado));
    ops[marcado].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (ops[marcado]) elegir(ops[marcado].dataset.v);
  } else if (e.key === 'Backspace' && !inp.value && (val.distritos ?? []).length) {
    val.distritos.pop(); pintarElegidos();
  } else if (e.key === 'Escape') cerrarLista();
});
lista.addEventListener('mousedown', (e) => {
  const o = e.target.closest('.combo-op'); if (!o) return;
  e.preventDefault(); elegir(o.dataset.v);
});

const v = (id) => ($('#' + id)?.value ?? '').trim();

function validar(p) {
  if (p === 1) {
    if (v('nombre').length < 3) return 'Escribe tu nombre completo.';
    if (v('celular').replace(/\D/g, '').length < 7) return 'Escribe un celular válido.';
    const e = Number(v('edad')); if (v('edad') && (e < 18 || e > 99)) return 'Revisa tu edad.';
    if (!(Number(v('n_personas')) >= 1)) return 'Indica cuántas personas serán.';
  }
  if (p === 2) {
    if (!val.tipo_inmueble) return 'Elige el tipo de inmueble.';
    if (!val.uso) return 'Indica si es vivienda o negocio.';
    if (!(Number(v('presupuesto_max')) > 0)) return 'Indica tu presupuesto máximo.';
  }
  if (p === 3 && !(val.distritos ?? []).length) return 'Elige al menos un distrito (o escríbelo y pulsa “Usar …”).';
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
  // zona_preferida lleva distrito + referencia por compatibilidad: si el SQL 42
  // todavía no se corrió, la columna `distrito` se ignora y el dato no se pierde.
  const zona = [(val.distritos ?? [])[0], v('zona_detalle')].filter(Boolean).join(' · ');
  const payload = {
    nombre: v('nombre'), edad: v('edad'), celular: v('celular'),
    n_personas: v('n_personas'),
    mascotas: val.mascotas ?? '', mascotas_detalle: v('mascotas_detalle'),
    tipo_inmueble: val.tipo_inmueble, uso: val.uso, rubro: v('rubro'),
    presupuesto_max: v('presupuesto_max'),
    distrito: (val.distritos ?? [])[0] ?? '', distritos: val.distritos ?? [], zona_preferida: zona,
    fecha_mudanza: v('fecha_mudanza'), comentario: v('comentario'),
    website: v('website'),
    origen: new URLSearchParams(location.search).get('o') || 'facebook',
  };
  const { error } = await supabase.rpc('public_registrar_interesado', { p: payload });
  if (error) { $('#err').textContent = 'No pudimos guardar tus datos. Intenta de nuevo.'; btn.disabled = false; btn.textContent = 'Ver inmuebles disponibles'; return; }
  await mostrarResultados();
}

const money = (n) => `S/ ${Number(n).toLocaleString('es-PE', { maximumFractionDigits: 0 })}`;
const GRUPO = { departamento: ['piso', 'departamento', 'duplex'], local: ['local', 'almacen'], oficina: ['oficina'], otro: ['lote', 'otro'] };

// Distrito: filtro primario, aparte del resto de criterios.
// `activos` es el subconjunto que el interesado deja encendido en los chips de
// la pantalla de resultados; arranca igual a lo que eligió en el formulario.
let activos = [];
const mismoDistrito = (i) => !activos.length || activos.some((d) => norm(d) === norm(i.distrito));

function calza(i) {
  const tipoOk = !val.tipo_inmueble || (GRUPO[val.tipo_inmueble] ?? []).includes(i.tipo_seccion);
  const presu = Number(v('presupuesto_max'));
  const precioOk = !presu || Number(i.precio) <= presu * 1.1;
  return tipoOk && precioOk;
}

async function firmar(fotos) {
  if (!fotos?.length) return [];
  const { data } = await supabase.storage.from('inmuebles').createSignedUrls(fotos, 3600);
  return (data ?? []).map((d) => d.signedUrl).filter(Boolean);
}

// ---------------------------------------------------------------------------
// Placeholder cuando el inmueble aún no tiene fotos cargadas.
// Es SVG en línea (no consume storage ni egress) y se ve diseñado, a
// diferencia del emoji. Apenas se suban fotos reales, estas lo reemplazan.
// ---------------------------------------------------------------------------
const FAMILIA = { piso: 'vivienda', departamento: 'vivienda', duplex: 'vivienda', local: 'comercio', almacen: 'comercio', oficina: 'oficina', lote: 'terreno' };

function placeholder(tipo) {
  const fam = FAMILIA[tipo] || 'vivienda';
  const dibujo = {
    vivienda: `<rect x="196" y="96" width="168" height="134" rx="6" fill="#1B3A5C"/>
      <path d="M180 100 L280 44 L380 100 Z" fill="#142C46"/>
      <g fill="#8FB3D9">
        <rect x="216" y="120" width="30" height="30" rx="3"/><rect x="265" y="120" width="30" height="30" rx="3"/><rect x="314" y="120" width="30" height="30" rx="3"/>
        <rect x="216" y="166" width="30" height="30" rx="3"/><rect x="314" y="166" width="30" height="30" rx="3"/>
      </g>
      <rect x="265" y="172" width="30" height="58" rx="3" fill="#F2B544"/>`,
    comercio: `<rect x="182" y="120" width="196" height="110" rx="6" fill="#1B3A5C"/>
      <path d="M172 90 h216 l-14 32 H186 Z" fill="#142C46"/>
      <g fill="#F2B544"><path d="M186 122 h36 l-6 22 h-36z"/><path d="M258 122 h36 l-6 22 h-36z"/><path d="M330 122 h36 l-6 22 h-36z"/></g>
      <rect x="206" y="160" width="68" height="70" rx="4" fill="#8FB3D9"/>
      <rect x="292" y="160" width="62" height="70" rx="4" fill="#355E8A"/>`,
    oficina: `<rect x="206" y="52" width="148" height="178" rx="6" fill="#1B3A5C"/>
      <g fill="#8FB3D9">
        <rect x="226" y="74" width="26" height="22" rx="2"/><rect x="267" y="74" width="26" height="22" rx="2"/><rect x="308" y="74" width="26" height="22" rx="2"/>
        <rect x="226" y="110" width="26" height="22" rx="2"/><rect x="267" y="110" width="26" height="22" rx="2"/><rect x="308" y="110" width="26" height="22" rx="2"/>
        <rect x="226" y="146" width="26" height="22" rx="2"/><rect x="267" y="146" width="26" height="22" rx="2"/><rect x="308" y="146" width="26" height="22" rx="2"/>
      </g>
      <rect x="262" y="186" width="36" height="44" rx="3" fill="#F2B544"/>`,
    terreno: `<path d="M150 198 L240 150 L330 186 L410 146 L410 230 L150 230 Z" fill="#1B3A5C"/>
      <circle cx="356" cy="86" r="24" fill="#F2B544"/>
      <g stroke="#8FB3D9" stroke-width="5" stroke-linecap="round"><path d="M176 196 v-34"/><path d="M236 166 v-30"/><path d="M300 190 v-28"/></g>`,
  }[fam];
  return `<div class="nofoto"><svg viewBox="0 0 560 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Sin fotos por ahora">
    <defs><linearGradient id="g${fam}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EEF3F9"/><stop offset="1" stop-color="#D9E3EF"/></linearGradient></defs>
    <rect width="560" height="300" fill="url(#g${fam})"/>
    ${dibujo}
    <text x="280" y="268" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="17" font-weight="700" fill="#51708F">Fotos próximamente</text>
  </svg></div>`;
}

function tarjeta(i, urls, wa, alquilado) {
  const d = document.createElement('div'); d.className = 'inm';
  const fotos = urls.length
    ? `<div class="fotos">${urls.map((u) => `<img loading="lazy" src="${u}" alt="">`).join('')}</div>`
    : placeholder(i.tipo_seccion);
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
  const [{ data: lst }, { data: wa }] = await Promise.all([supabase.rpc('public_inmuebles_alquiler'), supabase.rpc('public_contacto')]);
  const todos = lst ?? [];
  activos = [...(val.distritos ?? [])];
  await pintarTodo(todos, wa);
}

/** Barra de filtros: el interesado puede prender/apagar distritos y ver el efecto al toque. */
function barraFiltros(onCambio) {
  const ds = val.distritos ?? [];
  const presu = Number(v('presupuesto_max'));
  const c = document.createElement('div');
  c.className = 'filtros';
  c.innerHTML = `<h3>Tu búsqueda</h3>
    <p class="nota">${ds.length > 1 ? 'Toca un distrito para quitarlo o volver a incluirlo.' : 'Estos son los filtros que aplicamos.'}</p>
    <div class="fchips">
      ${ds.map((d) => `<button type="button" class="fchip${activos.some((a) => norm(a) === norm(d)) ? ' on' : ''}" data-d="${esc(d)}">📍 ${esc(d)}</button>`).join('')}
      ${val.tipo_inmueble ? `<span class="fchip fijo">${esc(val.tipo_inmueble)}</span>` : ''}
      ${presu ? `<span class="fchip fijo">hasta ${money(presu)}</span>` : ''}
    </div>`;
  c.addEventListener('click', (e) => {
    const b = e.target.closest('.fchip[data-d]'); if (!b) return;
    const d = b.dataset.d;
    const i = activos.findIndex((a) => norm(a) === norm(d));
    if (i >= 0) { if (activos.length === 1) return; activos.splice(i, 1); } else activos.push(d);
    onCambio();
  });
  return c;
}

async function pintarTodo(todos, wa) {
  const cont = $('#resultados');
  const disp = todos.filter((i) => i.estado_pub === 'disponible');
  const alq = todos.filter((i) => i.estado_pub === 'alquilado');
  const D = activos.length ? activos.join(' y ') : 'tu zona';
  cont.innerHTML = '';

  const aviso = (t, s2) => { const c = document.createElement('div'); c.className = 'card'; c.innerHTML = `<h1>${esc(t)}</h1><p class="sub" style="margin:0">${esc(s2)}</p>`; cont.appendChild(c); };
  const pintar = async (arr, titulo, alquilado) => {
    if (!arr.length) return;
    const h = document.createElement('div'); h.className = 'sep'; h.textContent = titulo; cont.appendChild(h);
    for (const i of arr) cont.appendChild(tarjeta(i, await firmar(i.fotos), wa, alquilado));
  };

  const aqui = disp.filter(mismoDistrito);
  const fuera = disp.filter((i) => !mismoDistrito(i));
  const nombre = v('nombre').split(' ')[0] || '';

  if (aqui.length) {
    const ok = aqui.filter(calza), resto = aqui.filter((i) => !calza(i));
    aviso(`¡Gracias, ${nombre}!`, `Esto es lo que tenemos disponible en ${D} ahora mismo. Si aparece algo que se ajuste mejor, te contactamos.`);
    cont.appendChild(barraFiltros(() => pintarTodo(todos, wa)));
    await pintar(ok, `✅ En ${D}, se ajustan a lo que buscas`, false);
    await pintar(resto, ok.length ? `Otras opciones en ${D}` : `Opciones en ${D}`, false);
  } else if (disp.length) {
    aviso(`¡Gracias, ${nombre}!`, `Por ahora no tenemos nada disponible en ${D}. Guardamos tu búsqueda y te avisamos apenas se libere uno.`);
    cont.appendChild(barraFiltros(() => pintarTodo(todos, wa)));
  } else {
    aviso(`¡Gracias, ${nombre}!`, 'Por ahora no tenemos inmuebles disponibles. Guardamos lo que buscas y te avisaremos apenas se libere uno. Mientras tanto, mira lo que tenemos alquilado:');
    cont.appendChild(barraFiltros(() => pintarTodo(todos, wa)));
    await pintar(alq, 'Inmuebles ya alquilados', true);
  }

  if (fuera.length) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'mas';
    btn.textContent = `Ver ${fuera.length} opción(es) en otros distritos`;
    btn.onclick = async () => { btn.remove(); await pintar(fuera, 'Disponibles en otros distritos', false); };
    cont.appendChild(btn);
  }
}
mostrar();

// Clic en cualquier foto de una tarjeta → se amplía; flechas para recorrerlas.
activarZoom('.inm .fotos img', '.inm .fotos');
