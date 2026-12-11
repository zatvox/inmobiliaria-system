/**
 * lightbox.js — Ampliar una foto sin descargarla.
 *
 * Clic en la foto → se abre a pantalla completa. Clic afuera, la ✕ o Esc → cierra.
 * Trae su propio CSS para poder usarse igual en el sistema (que carga
 * components.css) y en el formulario público (que no lo carga).
 *
 *   import { activarZoom } from './lightbox.js';
 *   activarZoom('.sf-item img');   // delegado: sirve para fotos que se
 *                                  // agreguen después de llamarlo
 */

let cssListo = false;
function inyectarCss() {
  if (cssListo) return;
  cssListo = true;
  const st = document.createElement('style');
  st.textContent = `
  .lbox{position:fixed;inset:0;z-index:900;background:rgba(10,16,24,.92);display:flex;align-items:center;justify-content:center;padding:16px;cursor:zoom-out;animation:lboxIn .14s ease-out}
  @keyframes lboxIn{from{opacity:0}to{opacity:1}}
  .lbox img{max-width:100%;max-height:100%;border-radius:10px;cursor:default;box-shadow:0 20px 60px rgba(0,0,0,.5)}
  .lbox .lbox-x{position:absolute;top:12px;right:16px;border:0;background:rgba(255,255,255,.16);color:#fff;font-size:1.5rem;line-height:1;width:42px;height:42px;border-radius:50%;cursor:pointer}
  .lbox .lbox-x:hover{background:rgba(255,255,255,.3)}
  .lbox .lbox-nav{position:absolute;top:50%;transform:translateY(-50%);border:0;background:rgba(255,255,255,.16);color:#fff;font-size:1.6rem;line-height:1;width:46px;height:46px;border-radius:50%;cursor:pointer}
  .lbox .lbox-nav:hover{background:rgba(255,255,255,.3)}
  .lbox .lbox-prev{left:12px} .lbox .lbox-next{right:12px}
  .lbox .lbox-pie{position:absolute;bottom:16px;left:0;right:0;text-align:center;color:#fff;font-size:.85rem;opacity:.75}
  .zoomable{cursor:zoom-in}
  @media (max-width:560px){ .lbox .lbox-nav{width:38px;height:38px;font-size:1.2rem} }`;
  document.head.appendChild(st);
}

/** Abre el visor. `fotos` es una lista de src; `i` el índice inicial. */
export function abrirZoom(fotos, i = 0) {
  const lista = [].concat(fotos).filter(Boolean);
  if (!lista.length) return;
  inyectarCss();
  let idx = Math.max(0, Math.min(i, lista.length - 1));

  const box = document.createElement('div');
  box.className = 'lbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Foto ampliada');
  const varias = lista.length > 1;
  box.innerHTML = `<button type="button" class="lbox-x" aria-label="Cerrar">✕</button>
    ${varias ? '<button type="button" class="lbox-nav lbox-prev" aria-label="Anterior">‹</button><button type="button" class="lbox-nav lbox-next" aria-label="Siguiente">›</button>' : ''}
    <img src="${lista[idx]}" alt="">
    <div class="lbox-pie"></div>`;

  const img = box.querySelector('img');
  const pie = box.querySelector('.lbox-pie');
  const refrescar = () => {
    img.src = lista[idx];
    pie.textContent = varias ? `${idx + 1} de ${lista.length} · toca fuera para cerrar` : 'Toca fuera de la foto para cerrar';
  };
  const mover = (d) => { idx = (idx + d + lista.length) % lista.length; refrescar(); };

  const cerrar = () => {
    box.remove();
    document.removeEventListener('keydown', teclas);
    document.body.style.overflow = previo;
  };
  const teclas = (e) => {
    if (e.key === 'Escape') cerrar();
    else if (varias && e.key === 'ArrowRight') mover(1);
    else if (varias && e.key === 'ArrowLeft') mover(-1);
  };

  box.addEventListener('click', (e) => {
    if (e.target.closest('.lbox-x')) return cerrar();
    if (e.target.closest('.lbox-prev')) return mover(-1);
    if (e.target.closest('.lbox-next')) return mover(1);
    if (e.target === box) cerrar();            // clic afuera de la foto
  });
  document.addEventListener('keydown', teclas);

  const previo = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  document.body.appendChild(box);
  refrescar();
}

/**
 * Hace ampliables todas las imágenes que calcen con `selector`, ahora y en el
 * futuro (escucha en document, así no hay que re-enganchar al repintar).
 * Si `grupo` se indica, las fotos hermanas dentro de ese contenedor se pueden
 * recorrer con las flechas.
 */
export function activarZoom(selector, grupo = null) {
  inyectarCss();
  const st = document.createElement('style');
  st.textContent = `${selector}{cursor:zoom-in}`;
  document.head.appendChild(st);
  document.addEventListener('click', (e) => {
    const img = e.target.closest(selector);
    if (!img) return;
    e.preventDefault();
    const cont = grupo ? img.closest(grupo) : null;
    const hermanas = cont ? [...cont.querySelectorAll(selector)] : [img];
    abrirZoom(hermanas.map((n) => n.currentSrc || n.src), hermanas.indexOf(img));
  });
}
