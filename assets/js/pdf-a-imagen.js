/**
 * pdf-a-imagen.js — convierte un PDF en imágenes JPEG, en el navegador.
 *
 * Por qué existe: los inquilinos y avales casi siempre mandan su DNI en PDF,
 * pero el contrato los inserta como imagen (igual que las fotos del inmueble).
 * Se convierte UNA vez, al subir el archivo, y se guarda el resultado; así
 * generar un contrato no depende de volver a procesar el PDF.
 *
 * pdf.js se carga desde CDN y solo cuando hace falta (import dinámico): una
 * ficha de persona que sube una foto nunca descarga la librería.
 */

const CDN = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.7.76/build';
let libPromise = null;

function cargarPdfJs() {
  if (!libPromise) {
    libPromise = import(/* @vite-ignore */ `${CDN}/pdf.min.mjs`).then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = `${CDN}/pdf.worker.min.mjs`;
      return lib;
    });
  }
  return libPromise;
}

export const esPdf = (file) => (file?.type === 'application/pdf') || /\.pdf$/i.test(file?.name ?? '');

/**
 * Convierte las páginas de un PDF en archivos JPEG.
 * @param {File|Blob} file  el PDF
 * @param {object} opc      { maxPaginas = 4, anchoMax = 1400, calidad = 0.85 }
 * @returns {Promise<File[]>} una imagen por página
 */
export async function pdfAImagenes(file, { maxPaginas = 4, anchoMax = 1400, calidad = 0.85 } = {}) {
  const pdfjs = await cargarPdfJs();
  const datos = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data: datos }).promise;
  const total = Math.min(pdf.numPages, maxPaginas);
  const base = (file.name || 'documento').replace(/\.pdf$/i, '');
  const salida = [];

  for (let n = 1; n <= total; n++) {
    const page = await pdf.getPage(n);
    // Se renderiza a un ancho fijo para que el DNI se lea bien en el contrato
    // sin que el archivo pese de más.
    const base1 = page.getViewport({ scale: 1 });
    const escala = Math.min(anchoMax / base1.width, 3);
    const viewport = page.getViewport({ scale: escala });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';                        // los PDF sin fondo salen negros en JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;

    const util = recortarBlanco(canvas, ctx);      // un DNI escaneado trae media hoja en blanco
    const blob = await new Promise((res) => util.toBlob(res, 'image/jpeg', calidad));
    if (util !== canvas) { util.width = util.height = 0; }
    canvas.width = canvas.height = 0;              // liberar memoria del canvas
    if (blob) salida.push(new File([blob], `${base}${total > 1 ? `-p${n}` : ''}.jpg`, { type: 'image/jpeg' }));
  }

  await pdf.destroy();
  if (!salida.length) throw new Error('El PDF no tiene páginas que se puedan convertir.');
  return salida;
}

/**
 * Recorta los márgenes blancos de un render.
 *
 * Un DNI escaneado a PDF suele ocupar un tercio de una hoja A4: sin recortar,
 * en el contrato sale una estampilla rodeada de blanco. Se busca el recuadro
 * con contenido y se devuelve solo esa parte, con un margen mínimo.
 * Si la página es casi toda contenido (o casi toda blanca), se deja igual.
 */
function recortarBlanco(canvas, ctx, { umbral = 243, margen = 8 } = {}) {
  const { width: W, height: H } = canvas;
  let datos;
  try { datos = ctx.getImageData(0, 0, W, H).data; } catch { return canvas; }

  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  const paso = Math.max(1, Math.floor(Math.min(W, H) / 700));   // submuestreo: basta para hallar el borde
  for (let y = 0; y < H; y += paso) {
    for (let x = 0; x < W; x += paso) {
      const i = (y * W + x) * 4;
      if (datos[i] < umbral || datos[i + 1] < umbral || datos[i + 2] < umbral) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0 || y1 < 0) return canvas;                           // página en blanco: no tocar

  x0 = Math.max(0, x0 - margen); y0 = Math.max(0, y0 - margen);
  x1 = Math.min(W - 1, x1 + margen); y1 = Math.min(H - 1, y1 + margen);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  if (w >= W * 0.95 && h >= H * 0.95) return canvas;             // ya estaba ajustada

  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const octx = out.getContext('2d');
  octx.fillStyle = '#fff'; octx.fillRect(0, 0, w, h);
  octx.drawImage(canvas, x0, y0, w, h, 0, 0, w, h);
  return out;
}
