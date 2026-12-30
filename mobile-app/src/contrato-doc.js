// contrato-doc.js — datos y PDF del "Contrato de arrendamiento" en la app (usa el MISMO motor que la web: contrato-modelo.js).
import * as Print from 'expo-print';
import { supabase, getContratoAlquilerFull, listTiposServicio } from './api';
import { construirContrato, parseMd } from './contrato-modelo';
import { exportarHtmlPDF } from './reporte-export';

const PERSONA_COLS = 'id, nombre, tipo_documento, dni_ruc, telefono, email, direccion';
const NOMBRES_M_EN_A = new Set(['luca', 'joshua', 'noa', 'jonna']);
const fem = (nombre = '') => { const w = (nombre.trim().split(/\s+/)[0] ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); return /a$/.test(w) && !NOMBRES_M_EN_A.has(w); };
const esRuc = (p) => p?.tipo_documento === 'RUC' || /^(10|15|17|20)\d{9}$/.test(p?.dni_ruc ?? '');
export const merge = (base, extra) => {
  if (extra === undefined || extra === null) return base;
  if (Array.isArray(base) || Array.isArray(extra) || typeof base !== 'object' || typeof extra !== 'object' || base === null) return extra;
  const out = { ...base };
  Object.keys(extra).forEach((k) => { out[k] = merge(base[k], extra[k]); });
  return out;
};

/* ------------------------------ carga de datos ------------------------------ */
export async function cargarContextoContrato(contratoId) {
  const contrato = await getContratoAlquilerFull(contratoId);
  const seccionIds = [...new Set([contrato.seccion_id, ...(contrato.secciones_contrato ?? []).map((s) => s.seccion_id)].filter(Boolean))];
  const ch = ({ data, error }) => { if (error) throw error; return data; };
  const [propiedad, inquilino, aval, secciones, tipos] = await Promise.all([
    supabase.from('propiedades').select(`id, nombre_referencial, direccion, distrito, partida_registral, propietario:propietario_id(${PERSONA_COLS})`).eq('id', contrato.seccion?.propiedad_id).maybeSingle().then(ch),
    supabase.from('personas').select(PERSONA_COLS).eq('id', contrato.inquilino_id).maybeSingle().then(ch),
    contrato.aval_id ? supabase.from('personas').select(PERSONA_COLS).eq('id', contrato.aval_id).maybeSingle().then(ch) : Promise.resolve(null),
    supabase.from('secciones').select('id, nombre, area_m2, partida_registral').in('id', seccionIds).then(ch),
    listTiposServicio(),
  ]);
  let garantiaCuotas = [];
  try { garantiaCuotas = ch(await supabase.from('cuotas').select('numero_cuota, monto, fecha_vencimiento').eq('origen', 'garantia').eq('contrato_id', contratoId).neq('estado', 'anulada').order('fecha_vencimiento')) ?? []; } catch { /* sin SQL 40 */ }
  return { contrato, propiedad, inquilino, aval, secciones: secciones ?? [], tipos, garantiaCuotas };
}

/** Datos del formulario: lo que el sistema ya sabe + lo guardado antes en el contrato (igual que la web). */
export function datosIniciales(c) {
  const { contrato, propiedad, inquilino, aval, secciones, tipos } = c;
  const prop = propiedad?.propietario;
  const fijos = new Map((contrato.servicios_fijos ?? []).map((s) => [s.tipo_servicio_id, Number(s.monto_fijo)]));
  const areaTotal = secciones.reduce((s, x) => s + Number(x.area_m2 ?? 0), 0);
  const renta = Number(contrato.monto_renta ?? 0);
  const base = {
    ciudad: 'Lima', fechaFirma: '', uso: 'comercial', banco: 'BCP',
    renovacion: { es: false, fechaAnterior: '' },
    aumentoPct: 10, renovacionAuto: !!contrato.renovacion_automatica,
    prop: { tratamiento: fem(prop?.nombre) ? 'doña' : 'don', nombre: prop?.nombre ?? '', docTipo: prop?.tipo_documento || 'DNI', doc: prop?.dni_ruc ?? '', domicilio: prop?.direccion ?? '' },
    inq: { juridica: esRuc(inquilino), tratamiento: fem(inquilino?.nombre) ? 'doña' : 'don', nombre: inquilino?.nombre ?? '', docTipo: inquilino?.tipo_documento || 'DNI', doc: inquilino?.dni_ruc ?? '', domicilio: inquilino?.direccion ?? '', repTratamiento: 'el Sr.', repNombre: '', repCargo: 'Gerente General', partida: '', oficinaRegistral: 'Lima' },
    aval: { tiene: !!contrato.aval_id, tratamiento: fem(aval?.nombre) ? 'la señora' : 'el señor', nombre: aval?.nombre ?? '', docTipo: aval?.tipo_documento || 'DNI', doc: aval?.dni_ruc ?? '', domicilio: aval?.direccion ?? '' },
    inmueble: {
      direccion: [propiedad?.direccion, propiedad?.distrito].filter(Boolean).join(', '),
      partida: propiedad?.partida_registral || secciones.find((s) => s.partida_registral)?.partida_registral || '',
      oficinaRegistral: 'Lima',
      lineas: secciones.map((s) => `${s.nombre}${Number(s.area_m2) > 0 ? `: ${Number(s.area_m2)} m² aprox.` : ''}`),
      areaTotal: areaTotal > 0 ? areaTotal : '',
    },
    garantia: { monto: Number(contrato.deposito_garantia ?? 0) || '', modalidad: '', abonos: [] },
    penalidadDiaria: renta ? Math.round((renta / 30) * 1.5 * 100) / 100 : '',
    servicios: tipos.map((t) => { const monto = fijos.get(t.id); return { tipoId: t.id, nombre: t.nombre, incluir: monto != null || /^(luz|agua)$/i.test(t.nombre), modo: monto != null ? 'fijo' : 'medidor', monto: monto ?? '' }; }),
    llaves: { items: [{ desc: '', cant: 1 }], costoReposicion: 6 },
    contacto: { whatsapp: prop?.telefono ?? '', email: prop?.email ?? '' },
    anexos: { dni: true, recibos: true, fotos: false },
  };
  const guardado = contrato.datos_contrato && typeof contrato.datos_contrato === 'object' ? contrato.datos_contrato : {};
  const out = merge(base, guardado);
  out.garantia = { ...out.garantia, monto: Number(contrato.deposito_garantia ?? 0) || '' };
  const guardados = new Map((guardado.servicios ?? []).map((s) => [s.tipoId, s]));
  out.servicios = base.servicios.map((s) => ({ ...s, ...(guardados.get(s.tipoId) ?? {}) }));
  out.anexos = { ...out.anexos, fotos: false }; // las fotos del inmueble solo se anexan desde la web
  return out;
}

/** Datos finales para el motor: formulario + valores del contrato (siempre vigentes). */
export function datosParaMotor(f, c) {
  const k = c.contrato;
  const num = (x) => (x === '' || x === null || x === undefined ? null : Number(String(x).replace(',', '.')));
  return {
    ...f,
    moneda: k.moneda ?? 'PEN',
    fechaInicio: k.fecha_inicio, fechaFin: k.fecha_fin,
    renta: Number(k.monto_renta ?? 0),
    penalidadDiaria: num(f.penalidadDiaria) ?? 0,
    garantia: {
      ...f.garantia, monto: num(f.garantia?.monto) ?? 0, abonos: (f.garantia?.abonos ?? []).map((a) => ({ monto: num(a.monto), recibo: a.recibo })),
      plan: k.garantia_plan ? (c.garantiaCuotas ?? []).map((g) => ({ monto: Number(g.monto), fecha: g.fecha_vencimiento })) : [],
      modalidad: f.garantia?.modalidad || (k.garantia_plan ? `${Number(k.garantia_n) || 1}x1` : ''),
    },
    inmueble: { ...f.inmueble, areaTotal: num(f.inmueble?.areaTotal), lineas: Array.isArray(f.inmueble?.lineas) ? f.inmueble.lineas : String(f.inmueble?.lineas ?? '').split('\n').map((x) => x.trim()).filter(Boolean) },
    servicios: (f.servicios ?? []).map((s) => ({ ...s, monto: num(s.monto) ?? 0 })),
    llaves: { ...f.llaves, costoReposicion: num(f.llaves?.costoReposicion) ?? 6, items: (f.llaves?.items ?? []).map((l) => ({ desc: l.desc, cant: num(l.cant) ?? 1 })) },
    aumentoPct: num(f.aumentoPct) ?? 10,
  };
}

/* ----------------------------------- HTML ----------------------------------- */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Mismas medidas que la web (contrato-export.js).
const CSS = `
@page { size: 612pt 792pt; margin: 0.75in 0.85in; } html,body{margin:0;padding:0;background:#fff;}
.ct-page { font-family:Arial, Helvetica, sans-serif; font-size:10.5pt; line-height:1.18; color:#000; background:#fff; text-align:justify; }
:where(.ct-page) p { margin:0; }
.ct-title { text-align:center; font-weight:700; text-decoration:underline; font-size:16pt; margin:0 0 14pt; }
.ct-heading { font-weight:700; text-decoration:underline; font-size:12pt; margin:11pt 0 5pt; page-break-after:avoid; text-align:left; }
.ct-para { margin:0 0 6pt; } .ct-gap { margin-top:16pt; }
.ct-clause { margin:0 0 6pt 0.6in; text-indent:-0.46in; }
.ct-clause .ct-num { display:inline-block; width:0.46in; text-indent:0; text-align:left; }
.ct-sub { margin:0 0 6pt 0.6in; }
.ct-bullet { margin:0 0 4pt; position:relative; } .ct-bullet .ct-mk { position:absolute; text-indent:0; }
.ct-b0 { margin-left:1.05in; text-indent:0; } .ct-b0 .ct-mk { left:-0.22in; }
.ct-b1 { margin-left:1.35in; } .ct-b1 .ct-mk { left:-0.25in; }
.ct-sign { width:100%; border-collapse:collapse; margin-top:34pt; page-break-inside:avoid; }
.ct-sign td { width:50%; vertical-align:top; padding:0 12pt 26pt 0; text-align:left; }
.ct-sign .ct-line { margin-bottom:3pt; } .ct-sign .ct-name { font-weight:700; margin:0; }
.ct-annex { font-weight:700; margin:12pt 0 6pt; text-align:left; font-size:12pt; }
.ct-break { page-break-after:always; height:0; }
.ct-miss { background:#FFF3B0; }
.ct-tabla { width:100%; border-collapse:collapse; margin:6pt 0 10pt; font-size:10pt; text-align:right; }
.ct-tabla th, .ct-tabla td { border:1px solid #000; padding:3pt 6pt; } .ct-tabla th { background:#E5E7EB; text-align:center; font-weight:700; }
.ct-tabla tr { page-break-inside:avoid; } .ct-tabla .c { text-align:center; } .ct-tabla .r { text-align:right; }
.ct-tabla tfoot td { font-weight:700; background:#F3F4F6; }
`;
const runs = (md) => parseMd(md).map((r) => { const t = esc(r.t); const miss = /…{3,}/.test(r.t) ? ' class="ct-miss"' : ''; return r.b ? `<strong${miss}>${t}</strong>` : `<span${miss}>${t}</span>`; }).join('');

export function htmlContrato(blocks) {
  const out = blocks.map((b) => {
    switch (b.k) {
      case 'title': return `<p class="ct-title">${esc(b.text)}</p>`;
      case 'heading': return `<p class="ct-heading">${esc(b.text)}</p>`;
      case 'para': return `<p class="ct-para${b.gapBefore ? ' ct-gap' : ''}">${runs(b.md)}</p>`;
      case 'clause': return `<p class="ct-clause"><span class="ct-num">${esc(b.num)}</span>${runs(b.md)}</p>`;
      case 'sub': return `<p class="ct-sub">${runs(b.md)}</p>`;
      case 'bullet': return `<p class="ct-bullet ct-b${b.level ?? 0}"><span class="ct-mk">${esc(b.marker || '•')}</span>${runs(b.md)}</p>`;
      case 'sign': return `<table class="ct-sign">${b.filas.map((fila) => `<tr>${fila.map((cel) => `<td>${cel ? `<p class="ct-line">_________________________________</p>${cel.lines.map((ln) => `<p class="ct-name">${esc(ln)}</p>`).join('')}` : ''}</td>`).join('')}</tr>`).join('')}</table>`;
      case 'table': {
        const fila = (celdas, tag) => `<tr>${celdas.map((t, i) => `<${tag}${tag === 'td' ? ` class="${b.align?.[i] ?? 'r'}"` : ''}>${esc(t)}</${tag}>`).join('')}</tr>`;
        return `<table class="ct-tabla"><thead>${fila(b.head, 'th')}</thead><tbody>${b.rows.map((r) => fila(r, 'td')).join('')}</tbody>${b.foot ? `<tfoot>${fila(b.foot, 'td')}</tfoot>` : ''}</table>`;
      }
      case 'pagebreak': return '<div class="ct-break"></div>';
      case 'annex': return `<p class="ct-annex">${esc(b.text)}</p>`;
      default: return ''; // 'photos': las fotos se anexan desde la web
    }
  }).join('');
  return `<html><head><meta charset="utf-8"><style>${CSS}</style></head><body><div class="ct-page">${out}</div></body></html>`;
}

/* ------------------------------- armar / entregar ------------------------------- */
export function armarContrato(form, c) {
  const { blocks, faltantes } = construirContrato(datosParaMotor(form, c));
  return { html: htmlContrato(blocks), faltantes };
}
export const nombreArchivoContrato = (form, c) => `Contrato_Arrendamiento_${(form.inq.nombre || 'inquilino').replace(/[^\wÁÉÍÓÚÑáéíóúñ]+/g, '_')}_${(c.contrato.fecha_inicio ?? '').slice(0, 4)}`;
export const descargarContratoPDF = (html, nombre, progreso) => exportarHtmlPDF(html, nombre, progreso);
export const vistaPreviaContrato = (html) => Print.printAsync({ html }); // abre la vista previa del sistema (desde ahí también se puede imprimir)
