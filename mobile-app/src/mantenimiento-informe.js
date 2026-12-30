// mantenimiento-informe.js — arma el informe PDF de un trabajo: cabecera, gastos, bitácora y fotos.
import { base64DesdeUri } from './leer-uri';
import { urlFirmada, soles, fechaCorta } from './api';

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ETQ_CAT = { material: 'Material', mano_obra: 'Mano de obra', repuesto: 'Repuesto', servicio_taller: 'Taller', transporte: 'Transporte', otro: 'Otro' };
const ETQ_TIPO = { nota: 'Nota', trabajo: 'Trabajo', visita: 'Visita', diagnostico: 'Diagnóstico', compra: 'Compra', traslado: 'Traslado', incidencia: 'Incidencia', pago: 'Pago', reporte: 'Reporte' };
const ETQ_ESTADO = { reportado: 'Reportado', en_proceso: 'En proceso', esperando_repuesto: 'Esperando repuesto', terminado: 'Terminado', informado: 'Informado', planificado: 'Planificado', finalizado: 'Finalizado' };

const MAX_FOTOS = 8;                    // un informe con 40 fotos pesa demasiado para enviarlo por WhatsApp
const esImagen = (p) => p && !/\.pdf$/i.test(p);

/**
 * Descarga una foto y la devuelve como data URI.
 *
 * Van incrustadas y no por URL porque el generador de PDF no espera a que
 * termine una descarga remota: con <img src="https://…"> el informe sale con
 * los recuadros vacíos. Se lee la URL firmada directamente, sin archivo
 * intermedio, para no depender de los permisos de carpeta de expo-file-system.
 */
async function fotoIncrustada(path) {
  try {
    const url = await urlFirmada(path);
    return url ? `data:image/jpeg;base64,${await base64DesdeUri(url)}` : null;
  } catch (e) { console.warn('No se pudo incrustar la foto', e); return null; }
}

export async function informeMantenimientoHTML({ m, gastos, eventos }, progreso = () => {}) {
  const total = gastos.reduce((t, x) => t + Number(x.monto || 0), 0);
  const estimado = gastos.filter((x) => x.estado === 'estimado').reduce((t, x) => t + Number(x.monto || 0), 0);

  // Gastos agrupados por categoría: es lo primero que se pregunta al revisar un trabajo.
  const porCat = {};
  gastos.forEach((x) => { const k = ETQ_CAT[x.categoria] ?? x.categoria ?? 'Otro'; porCat[k] = (porCat[k] ?? 0) + Number(x.monto || 0); });
  const resumen = Object.entries(porCat).sort((a, b) => b[1] - a[1]);

  progreso('Preparando las fotos…');
  const conFoto = [
    ...gastos.filter((x) => esImagen(x.comprobante_url)).map((x) => ({ path: x.comprobante_url, pie: `${x.descripcion} — ${soles(x.monto)}` })),
    ...eventos.filter((e) => esImagen(e.foto_url)).map((e) => ({ path: e.foto_url, pie: `${ETQ_TIPO[e.tipo] ?? e.tipo} · ${fechaCorta(e.fecha_hora)}` })),
  ].slice(0, MAX_FOTOS);
  const fotos = (await Promise.all(conFoto.map(async (f) => ({ ...f, src: await fotoIncrustada(f.path) })))).filter((f) => f.src);
  const ocultas = conFoto.length - fotos.length;

  progreso('Creando el PDF…');
  const filaGasto = (x) => `<tr>
    <td>${esc(fechaCorta(x.fecha))}</td>
    <td><b>${esc(x.descripcion)}</b>${x.proveedor ? `<br><span class=mute>${esc(x.proveedor)}</span>` : ''}${x.estado === 'estimado' ? ' <span class=tag>Estimado</span>' : ''}</td>
    <td>${esc(ETQ_CAT[x.categoria] ?? x.categoria ?? '—')}</td>
    <td>${x.comprobante_tipo ? esc(`${x.comprobante_tipo} ${x.comprobante_nro ?? ''}`.trim()) : '—'}</td>
    <td class=r><b>${esc(soles(x.monto))}</b></td></tr>`;

  const filaEvento = (e) => `<tr>
    <td>${esc(fechaCorta(e.fecha_hora))} ${esc(new Date(e.fecha_hora).toTimeString().slice(0, 5))}</td>
    <td>${esc(ETQ_TIPO[e.tipo] ?? e.tipo)}</td>
    <td>${esc(e.nota ?? '')}</td></tr>`;

  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { margin: 34pt 30pt; }
  body { font-family: Helvetica, Arial, sans-serif; color:#0F1115; font-size:10.5pt; }
  h1 { font-size:16pt; margin:0 0 2pt; }
  h2 { font-size:11.5pt; margin:18pt 0 6pt; padding-bottom:3pt; border-bottom:1.5px solid #0F1115; text-transform:uppercase; letter-spacing:.4px; }
  .mute { color:#6B7280; }
  .cab { color:#6B7280; font-size:10pt; margin-bottom:10pt; }
  .caja { background:#F7F8FA; border:1px solid #E3E6EA; border-radius:6px; padding:9pt 11pt; margin-bottom:4pt; }
  .tot { font-size:19pt; font-weight:800; }
  table { width:100%; border-collapse:collapse; margin-top:4pt; }
  th { background:#F0F2F5; text-align:left; font-size:9pt; text-transform:uppercase; letter-spacing:.3px; padding:5pt 6pt; border-bottom:1px solid #D7DBE0; }
  td { padding:5pt 6pt; border-bottom:1px solid #EDEFF2; vertical-align:top; }
  .r { text-align:right; white-space:nowrap; }
  tfoot td { border-top:1.5px solid #0F1115; border-bottom:none; font-weight:800; background:#F7F8FA; }
  .tag { background:#FEF3C7; color:#92400E; font-size:8pt; padding:1pt 4pt; border-radius:3px; }
  .fotos { display:flex; flex-wrap:wrap; gap:9pt; }
  .f { width:48%; }
  .f img { width:100%; height:150pt; object-fit:cover; border:1px solid #D7DBE0; border-radius:4px; }
  .f div { font-size:8.5pt; color:#6B7280; margin-top:2pt; }
  .pie { margin-top:20pt; font-size:8.5pt; color:#9CA3AF; text-align:center; }
  </style></head><body>

  <h1>${esc(m.titulo || m.descripcion || 'Trabajo de mantenimiento')}</h1>
  <div class=cab>${esc(m.propiedad?.nombre_referencial ?? '')}${m.seccion?.nombre ? ` · ${esc(m.seccion.nombre)}` : ''}
    · Inicio ${esc(fechaCorta(m.fecha))} · Estado: <b>${esc(ETQ_ESTADO[m.estado] ?? m.estado)}</b></div>
  ${m.problema ? `<div class=caja><b>Problema reportado:</b> ${esc(m.problema)}</div>` : ''}
  ${m.equipo ? `<div class=caja><b>Equipo:</b> ${esc(m.equipo)}</div>` : ''}
  <div class=caja><span class=mute>Total en gastos</span><br><span class=tot>${esc(soles(total))}</span>
    ${estimado > 0 ? `<br><span class=mute>Incluye ${esc(soles(estimado))} aún estimados (sin comprobante confirmado).</span>` : ''}</div>

  ${resumen.length > 1 ? `<h2>Resumen por categoría</h2><table><tbody>
    ${resumen.map(([k, v]) => `<tr><td>${esc(k)}</td><td class=r>${esc(soles(v))}</td></tr>`).join('')}
    </tbody><tfoot><tr><td>Total</td><td class=r>${esc(soles(total))}</td></tr></tfoot></table>` : ''}

  <h2>Gastos (${gastos.length})</h2>
  ${gastos.length ? `<table><thead><tr><th>Fecha</th><th>Detalle</th><th>Categoría</th><th>Comprobante</th><th class=r>Monto</th></tr></thead>
    <tbody>${gastos.map(filaGasto).join('')}</tbody>
    <tfoot><tr><td colspan=4>Total</td><td class=r>${esc(soles(total))}</td></tr></tfoot></table>`
    : '<p class=mute>Sin gastos registrados.</p>'}

  <h2>Bitácora (${eventos.length})</h2>
  ${eventos.length ? `<table><thead><tr><th style="width:80pt">Fecha</th><th style="width:70pt">Tipo</th><th>Detalle</th></tr></thead>
    <tbody>${eventos.map(filaEvento).join('')}</tbody></table>`
    : '<p class=mute>Sin registros en la bitácora.</p>'}

  ${fotos.length ? `<h2>Fotos y comprobantes</h2><div class=fotos>
    ${fotos.map((f) => `<div class=f><img src="${f.src}"><div>${esc(f.pie)}</div></div>`).join('')}</div>
    ${ocultas > 0 ? `<p class=mute>No se pudieron incluir ${ocultas} archivo(s); quedan disponibles en el sistema.</p>` : ''}` : ''}

  <div class=pie>Informe generado el ${esc(fechaCorta(new Date().toISOString()))} · Gestión Inmobiliaria</div>
  </body></html>`;
}
