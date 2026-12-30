// cobertura-api.js — ¿Lo que se cobra a los inquilinos cubre lo que se paga en los recibos generales?
// Por mes: cada recibo general (luz, agua) vs lo facturado y cobrado a los inquilinos de sus medidores.
import { supabase } from './api';

const chk = ({ data, error }) => { if (error) throw error; return data; };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export async function coberturaMes(periodo) {
  const recibos = chk(await supabase.from('recibos_generales_servicio')
    .select('id, propiedad_id, tipo_servicio_id, cuenta_servicio_id, periodo, monto_total_recibo, consumo_total_recibo, estado_pago, propiedad:propiedad_id(nombre_referencial), tipo_servicio:tipo_servicio_id(nombre, prorrateable_por_consumo), cuenta_servicio:cuenta_servicio_id(codigo, nombre)')
    .eq('periodo', periodo)).filter((r) => r.tipo_servicio?.prorrateable_por_consumo !== false);

  const detalles = chk(await supabase.from('calculo_servicios_detalle')
    .select('id, monto_calculado, seccion:seccion_id(nombre), contrato_alquiler:contrato_alquiler_id(inquilino:inquilino_id(nombre)), cuota:cuota_id(monto, estado, pagos(monto, estado)), lectura:lectura_id(medidor:medidor_id(cuenta_servicio_id)), calculo:calculo_periodo_id!inner(periodo, propiedad_id, tipo_servicio_id)')
    .eq('calculo.periodo', periodo));

  const grupo = (propiedad, tipo) => `${propiedad}|${tipo}`;
  const porGrupo = new Map();
  recibos.forEach((r) => { const k = grupo(r.propiedad_id, r.tipo_servicio_id); porGrupo.set(k, [...(porGrupo.get(k) ?? []), r]); });

  // Reparte cada detalle al recibo de su cuenta (si el grupo tiene un solo recibo, a ese).
  const filasPorRecibo = new Map(recibos.map((r) => [r.id, []]));
  const huerfanos = [];
  detalles.forEach((d) => {
    const c = d.calculo; if (!c || d.cuota?.estado === 'anulada') return;
    const lista = porGrupo.get(grupo(c.propiedad_id, c.tipo_servicio_id)) ?? [];
    const cuentaId = d.lectura?.medidor?.cuenta_servicio_id ?? null;
    const rec = (cuentaId && lista.find((r) => r.cuenta_servicio_id === cuentaId)) || (lista.length === 1 ? lista[0] : null);
    const fila = {
      inquilino: d.contrato_alquiler?.inquilino?.nombre ?? '—', seccion: d.seccion?.nombre ?? '—',
      importe: r2(d.monto_calculado),
      cobrado: r2((d.cuota?.pagos ?? []).filter((p) => p.estado !== 'anulado').reduce((s, p) => s + Number(p.monto), 0)),
    };
    if (rec) filasPorRecibo.get(rec.id).push(fila); else huerfanos.push(fila);
  });

  const items = recibos.map((r) => {
    const filas = filasPorRecibo.get(r.id).sort((a, b) => a.inquilino.localeCompare(b.inquilino));
    const facturado = r2(filas.reduce((s, f) => s + f.importe, 0));
    const cobrado = r2(filas.reduce((s, f) => s + f.cobrado, 0));
    const recibo = r2(r.monto_total_recibo);
    return {
      id: r.id, servicio: r.tipo_servicio?.nombre ?? '—', inmueble: r.propiedad?.nombre_referencial ?? '—',
      cuenta: r.cuenta_servicio?.nombre || r.cuenta_servicio?.codigo || '', estadoPago: r.estado_pago,
      recibo, facturado, cobrado, dif: r2(recibo - facturado), // + = lo asume el propietario; − = se cobró de más
      cobertura: recibo > 0 ? Math.round((facturado / recibo) * 100) : null,
      calculado: filas.length > 0, filas,
    };
  }).sort((a, b) => a.inmueble.localeCompare(b.inmueble) || a.servicio.localeCompare(b.servicio));

  const suma = (k) => r2(items.reduce((s, x) => s + x[k], 0));
  const total = { recibo: suma('recibo'), facturado: suma('facturado'), cobrado: suma('cobrado'), dif: suma('dif') };
  total.cobertura = total.recibo > 0 ? Math.round((total.facturado / total.recibo) * 100) : null;
  // Totales por servicio (Luz, Agua…)
  const porServicio = [...new Set(items.map((x) => x.servicio))].map((s) => {
    const l = items.filter((x) => x.servicio === s); const t = (k) => r2(l.reduce((a, x) => a + x[k], 0));
    return { servicio: s, recibo: t('recibo'), facturado: t('facturado'), cobrado: t('cobrado'), dif: t('dif') };
  });
  return { periodo, items, total, porServicio, huerfanos };
}
