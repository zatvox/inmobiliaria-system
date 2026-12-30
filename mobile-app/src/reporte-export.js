// reporte-export.js — arma el reporte con el MISMO formato que la web y lo exporta a PDF / Excel / PNG.
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import * as LegacyFS from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Platform } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as XLSX from 'xlsx';
import { soles, hoyISO } from './api';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—');
const money = (n) => `S/ ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const rgba = (hex, a) => { const h = hex.replace('#', ''); return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`; };

function estadoDe(f) {
  if (f.saldo <= 0.009) return { txt: 'Pagada', tono: 'ok' };
  if (f.fechaVencimiento && f.fechaVencimiento < hoyISO()) {
    const dias = Math.round((Date.parse(hoyISO()) - Date.parse(f.fechaVencimiento)) / 86400000);
    return { txt: `Vencida · ${dias} d`, tono: 'bad' };
  }
  return { txt: 'Por vencer', tono: 'mute' };
}
const pagosFechas = (f) => (f.pagos.length ? f.pagos.map((p) => dmy(p.fechaPago)).join('\n') : '');
const pagosRecibo = (f) => (f.pagos.length ? f.pagos.map((p) => `${p.medioPago}${p.nOperacion ? ' · Op: ' + p.nOperacion : ''} — ${money(p.monto)}`).join('\n') : '');

/**
 * Modelo común. tipo: 'agrupado' (Servicios/Alquiler, por inmueble) | 'inquilino' (lista plana).
 * Cada fila: { k:'grupo'|'fila'|'subtotal'|'total', celdas:[{v, num?, tono?}], span? }
 */
export function modeloReporte(tipo, filas, { titulo, etiqueta, alcance, periodoTxt, detalleLabel = 'Concepto', acento, ocultas = [], col0 = 'Inquilino', col1 = 'Sección' }) {
  const generado = `Generado: ${dmy(hoyISO())}`;
  const suma = (arr, k) => arr.reduce((s, f) => s + f[k], 0);
  const rows = [];
  let cols;
  if (tipo === 'agrupado') {
    cols = [col0, col1, detalleLabel, 'Vencimiento', 'Estado', 'Importe', 'Saldo', 'Fch. pago', 'Recibo / método'];
    const mapa = new Map();
    filas.forEach((f) => { const k = f.propiedadId ?? f.propiedadNombre; if (!mapa.has(k)) mapa.set(k, { nombre: f.propiedadNombre, filas: [] }); mapa.get(k).filas.push(f); });
    [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre)).forEach((g) => {
      rows.push({ k: 'grupo', texto: `${g.nombre} — ${g.filas.length} cuota${g.filas.length === 1 ? '' : 's'}` });
      [...g.filas].sort((a, b) => (a.fechaVencimiento ?? '').localeCompare(b.fechaVencimiento ?? '') || a.inquilinoNombre.localeCompare(b.inquilinoNombre)).forEach((f) => {
        const e = estadoDe(f);
        rows.push({ k: 'fila', celdas: [{ v: f.inquilinoNombre }, { v: f.seccionNombre }, { v: f.tipoServicioNombre }, { v: dmy(f.fechaVencimiento), bold: true }, { v: e.txt, tono: e.tono, bold: true }, { v: f.importeTotal, num: true }, { v: f.saldo, num: true, tono: f.saldo > 0.009 ? 'bad' : 'ok' }, { v: pagosFechas(f) }, { v: pagosRecibo(f) }] });
      });
      rows.push({ k: 'subtotal', texto: `Subtotal — ${g.nombre}`, span: 5, imp: suma(g.filas, 'importeTotal'), sal: suma(g.filas, 'saldo'), resto: 2 });
    });
    rows.push({ k: 'total', texto: `TOTAL (${filas.length} cuota${filas.length === 1 ? '' : 's'})`, span: 5, imp: suma(filas, 'importeTotal'), sal: suma(filas, 'saldo'), resto: 2 });
  } else {
    const todas = [
      { k: 'vence', label: 'Vence', v: (f) => ({ v: dmy(f.fechaVencimiento) }) },
      { k: 'tipo', label: 'Tipo', v: (f) => ({ v: f.origen === 'alquiler' ? 'Alquiler' : f.tipoServicioNombre }) },
      { k: 'inmueble', label: 'Inmueble · Sección', v: (f) => ({ v: `${f.propiedadNombre} · ${f.seccionNombre}` }) },
      { k: 'concepto', label: 'Concepto', v: (f) => ({ v: f.concepto ?? '—' }) },
      { k: 'importe', label: 'Importe', dinero: true, v: (f) => ({ v: f.importeTotal, num: true }) },
      { k: 'saldo', label: 'Saldo', dinero: true, v: (f) => ({ v: f.saldo, num: true, tono: f.saldo > 0.009 ? 'bad' : 'ok' }) },
      { k: 'fchpago', label: 'Fch. pago', v: (f) => ({ v: pagosFechas(f) }) },
      { k: 'recibo', label: 'Recibo / método', v: (f) => ({ v: pagosRecibo(f) }) },
    ];
    const vis = todas.filter((c) => !ocultas.includes(c.k));
    cols = vis.map((c) => c.label);
    filas.forEach((f) => rows.push({ k: 'fila', celdas: vis.map((c) => c.v(f)) }));
    rows.push({ k: 'total-plano', texto: `TOTAL (${filas.length} cuota${filas.length === 1 ? '' : 's'})`, vis, totales: { importe: suma(filas, 'importeTotal'), saldo: suma(filas, 'saldo') } });
  }
  return { tipo, titulo, etiqueta, alcance, periodoTxt, generado, acento, cols, rows, nFilas: filas.length };
}

/* --------------------------------- HTML (PDF) --------------------------------- */
const TONO = { ok: '#15803D', bad: '#B91C1C', mute: '#4B5563' };
export function htmlReporte(m) {
  const td = (c) => `<td style="${c.num ? 'text-align:right;' : ''}${c.bold || c.num ? 'font-weight:600;' : ''}${c.tono ? `color:${TONO[c.tono]};` : ''}white-space:pre-line;">${c.num ? money(c.v) : esc(c.v)}</td>`;
  const body = m.rows.map((r) => {
    if (r.k === 'grupo') return `<tr style="border-left:4px solid ${m.acento};background:${rgba(m.acento, 0.06)}"><td colspan="9" style="color:${m.acento};font-weight:800;">${esc(r.texto)}</td></tr>`;
    if (r.k === 'fila') return `<tr style="border-left:4px solid ${rgba(m.acento, 0.35)}">${r.celdas.map(td).join('')}</tr>`;
    if (r.k === 'subtotal') return `<tr style="border-left:4px solid ${m.acento};background:${rgba(m.acento, 0.06)};font-weight:800"><td colspan="${r.span}">${esc(r.texto)}</td><td style="text-align:right">${money(r.imp)}</td><td style="text-align:right">${money(r.sal)}</td><td colspan="${r.resto}"></td></tr>`;
    if (r.k === 'total') return `<tr style="font-weight:800;border-top:2px solid #111;background:#F3F4F6"><td colspan="${r.span}">${esc(r.texto)}</td><td style="text-align:right">${money(r.imp)}</td><td style="text-align:right">${money(r.sal)}</td><td colspan="${r.resto}"></td></tr>`;
    // total-plano (estado de cuenta): etiqueta en las columnas previas al dinero, luego importe y saldo
    let pend = 0; let puesta = false; let out = '';
    r.vis.forEach((c) => {
      if (c.dinero) { if (pend) { out += `<td colspan="${pend}">${puesta ? '' : esc(r.texto)}</td>`; puesta = true; pend = 0; } out += `<td style="text-align:right">${money(r.totales[c.k])}</td>`; } else pend += 1;
    });
    if (pend) out += `<td colspan="${pend}">${puesta ? '' : esc(r.texto)}</td>`;
    return `<tr style="font-weight:800;border-top:2px solid #111;background:#F3F4F6">${out}</tr>`;
  }).join('');
  return `<html><head><meta charset="utf-8"><style>
    @page{margin:18px} body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:6px}
    table{width:100%;border-collapse:collapse;font-size:10px} th{background:#F3F4F6;text-align:left;padding:6px 5px;border-bottom:1px solid #D1D5DB}
    td{padding:6px 5px;border-bottom:1px solid #E5E7EB;vertical-align:top}
  </style></head><body>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px">
      <div><div style="font-size:20px;font-weight:800">${esc(m.titulo)}</div>
        <div style="color:#6B7280;margin-top:4px"><strong style="color:#1F2937">${esc(m.etiqueta)}</strong>${m.alcance ? ` · ${esc(m.alcance)}` : ''}</div>
        <div style="font-size:11px">${esc(m.generado)}</div></div>
      <div style="border:2px solid ${m.acento};border-radius:4px;padding:6px 14px;font-weight:800;font-size:15px;color:${m.acento};white-space:nowrap">${esc(m.periodoTxt)}</div>
    </div>
    <table><thead><tr>${m.cols.map((c, i) => `<th style="${/Importe|Saldo/.test(c) ? 'text-align:right' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>
  </body></html>`;
}

/* ------------------------------ descargar + compartir ------------------------------ */
const limpio = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
const KEY_DIR = 'inmobiliaria.carpetaDescargas';
export const olvidarCarpetaDescargas = () => AsyncStorage.removeItem(KEY_DIR);

// Guarda el archivo en una carpeta del celular. Android: la primera vez pide elegir la carpeta (queda recordada).
// Devuelve el nombre de la carpeta/uri o null si no se pudo (p. ej. iPhone o permiso denegado).
async function guardarEnCelular(base64, nombre, ext, mime) {
  if (Platform.OS !== 'android') return null;
  const SAF = LegacyFS.StorageAccessFramework;
  let dir = await AsyncStorage.getItem(KEY_DIR);
  const crear = async (d) => {
    const uri = await SAF.createFileAsync(d, `${limpio(nombre)}-${Date.now().toString().slice(-5)}`, mime);
    await LegacyFS.writeAsStringAsync(uri, base64, { encoding: LegacyFS.EncodingType.Base64 });
    return uri;
  };
  if (dir) { try { return await crear(dir); } catch { await AsyncStorage.removeItem(KEY_DIR); dir = null; } }
  const perm = await SAF.requestDirectoryPermissionsAsync(SAF.getUriForDirectoryInRoot('Documents'));
  if (!perm.granted) return null;
  await AsyncStorage.setItem(KEY_DIR, perm.directoryUri);
  return crear(perm.directoryUri);
}

// Archivo temporal legible por "Compartir" (API nueva de expo-file-system) a partir del base64.
async function compartirBase64(base64, nombre, ext, mime) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Este dispositivo no permite compartir archivos.');
  const f = new File(Paths.cache, `${limpio(nombre)}.${ext}`);
  if (f.exists) f.delete();
  f.create();
  f.write(base64, { encoding: 'base64' });
  await Sharing.shareAsync(f.uri, { mimeType: mime, dialogTitle: 'Enviar por WhatsApp, correo…', UTI: ext === 'pdf' ? 'com.adobe.pdf' : ext === 'png' ? 'public.png' : undefined });
}

// 1) descarga al celular  2) avisa dónde quedó y ofrece compartir (WhatsApp, correo, etc.).
// No espera la respuesta del aviso: el botón vuelve a quedar libre apenas se guarda el archivo.
export async function descargarYOfrecer(base64, nombre, ext, mime, progreso = () => {}) {
  let guardado = null;
  progreso('Guardando en el celular…');
  try { guardado = await conTiempo(guardarEnCelular(base64, nombre, ext, mime), 90000, 'Guardar en la carpeta tardó demasiado.'); } catch (e) { console.warn('No se pudo guardar en carpeta', e); }
  if (!guardado) { progreso('Abriendo opciones…'); await compartirBase64(base64, nombre, ext, mime); return; } // iPhone / sin permiso: abre Compartir (incluye "Guardar en Archivos")
  Alert.alert('✅ Descargado', `El archivo ${limpio(nombre)}.${ext} se guardó en tu celular.\n\n¿Quieres enviarlo ahora?`, [
    { text: 'Listo', style: 'cancel' },
    { text: '📤 Compartir', onPress: () => { compartirBase64(base64, nombre, ext, mime).catch((e) => Alert.alert('No se pudo compartir', e?.message ?? '')); } },
  ], { cancelable: true });
}

// Evita que un paso se quede colgado para siempre.
const conTiempo = (promesa, ms, mensaje) => Promise.race([promesa, new Promise((_, rej) => setTimeout(() => rej(new Error(mensaje)), ms))]);

export async function exportarPDF(modelo, nombre, progreso = () => {}) {
  progreso('Creando el PDF…');
  const { base64 } = await conTiempo(Print.printToFileAsync({ html: htmlReporte(modelo), width: 595, height: 842, base64: true }), 60000, 'Crear el PDF tardó demasiado. Intenta de nuevo.');
  await descargarYOfrecer(base64, nombre, 'pdf', 'application/pdf', progreso);
}

export async function exportarHtmlPDF(html, nombre, progreso = () => {}, { width = 612, height = 792 } = {}) {
  progreso('Creando el PDF…');
  const { base64 } = await conTiempo(Print.printToFileAsync({ html, width, height, base64: true }), 90000, 'Crear el PDF tardó demasiado. Intenta de nuevo.');
  await descargarYOfrecer(base64, nombre, 'pdf', 'application/pdf', progreso);
}

export async function exportarXLSX(modelo, nombre, progreso = () => {}) {
  progreso('Creando el Excel…');
  const aoa = [[modelo.titulo], [`${modelo.etiqueta}${modelo.alcance ? ' · ' + modelo.alcance : ''}`], [modelo.generado, modelo.periodoTxt], [], modelo.cols];
  modelo.rows.forEach((r) => {
    if (r.k === 'grupo') aoa.push([r.texto]);
    else if (r.k === 'fila') aoa.push(r.celdas.map((c) => c.v));
    else if (r.k === 'subtotal' || r.k === 'total') aoa.push([r.texto, ...Array(r.span - 1).fill(''), r.imp, r.sal]);
    else aoa.push(r.vis.map((c, i) => (i === 0 ? r.texto : c.dinero ? r.totales[c.k] : '')));
  });
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  Object.keys(ws).forEach((ref) => { if (ref[0] !== '!' && ws[ref].t === 'n') ws[ref].z = '#,##0.00'; });
  const anchos = []; aoa.forEach((f) => f.forEach((v, i) => { anchos[i] = Math.max(anchos[i] ?? 8, Math.min(String(v ?? '').length + 2, 42)); }));
  ws['!cols'] = anchos.map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Reporte');
  const b64 = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
  await descargarYOfrecer(b64, nombre, 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', progreso);
}

// Captura un View de React Native como PNG (cuadros de consumo) → descarga + compartir.
export async function compartirPNG(ref, nombre, progreso = () => {}) {
  progreso('Creando la imagen…');
  const base64 = await conTiempo(captureRef(ref, { format: 'png', quality: 1, result: 'base64' }), 40000, 'Crear la imagen tardó demasiado.');
  await descargarYOfrecer(base64, nombre, 'png', 'image/png', progreso);
}
export { limpio, soles };
