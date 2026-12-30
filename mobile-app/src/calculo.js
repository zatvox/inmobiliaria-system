// calculo.js — mismo cálculo de servicios que la pestaña "Cálculo" de la web (servicios.js), portado a la app.
// El dinero final lo calcula/guarda el servidor (RPC calcular_periodo_servicio y generar_cobranzas_servicio).
import { supabase, r2 } from './api';

const chk = ({ data, error }) => { if (error) throw error; return data; };
export const periodoAnterior = (p) => { const [y, m] = p.split('-').map(Number); const d = new Date(y, m - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

// Recibo generales del periodo + lecturas + contratos → listo para mostrar/confirmar.
export async function datosCalculo({ propiedadId, tipoServicioId, periodo }) {
  let [secciones, medidores, tipo, recibos, calculos, detTodos, contratos, cfg] = await Promise.all([
    supabase.from('secciones').select('id, nombre').eq('propiedad_id', propiedadId).order('orden').then(chk),
    supabase.from('medidores').select('id, codigo_medidor, es_general, es_compartido, seccion_id, cuenta_servicio_id, tipo_servicio_id, activo, medidores_reparto(seccion_id, porcentaje, seccion:seccion_id(nombre))').eq('propiedad_id', propiedadId).eq('tipo_servicio_id', tipoServicioId).then(chk),
    supabase.from('tipos_servicio').select('*').eq('id', tipoServicioId).single().then(chk),
    supabase.from('recibos_generales_servicio').select('*, cuenta_servicio:cuenta_servicio_id(id, codigo, nombre)').eq('propiedad_id', propiedadId).eq('tipo_servicio_id', tipoServicioId).eq('periodo', periodo).then(chk),
    supabase.from('calculo_servicios_periodo').select('id, recibo_general_id').eq('propiedad_id', propiedadId).eq('tipo_servicio_id', tipoServicioId).eq('periodo', periodo).then(chk),
    supabase.from('calculo_servicios_detalle').select('id, seccion_id, monto_calculado, cuota_id, calculo_periodo:calculo_periodo_id!inner(propiedad_id, tipo_servicio_id, periodo)').eq('calculo_periodo.propiedad_id', propiedadId).eq('calculo_periodo.tipo_servicio_id', tipoServicioId).eq('calculo_periodo.periodo', periodo).then(chk),
    supabase.from('contratos_alquiler').select('seccion_id, estado, inquilino:inquilino_id(nombre), secciones_contrato:contratos_alquiler_secciones(seccion_id)').in('estado', ['vigente', 'por_vencer']).order('fecha_inicio', { ascending: false }).then(chk),
    supabase.from('configuracion_sistema').select('*').eq('id', true).maybeSingle().then(chk).catch(() => null),
  ]);

  medidores = medidores.filter((m) => m.activo !== false); // desactivados: fuera del cálculo y de "falta lectura"

  // Sin recibo del mes: se ESTIMA con el recibo del mes anterior (solo para ver importes; no se puede confirmar).
  let estimado = false; const periodoPrev = periodoAnterior(periodo);
  if (!recibos.length) {
    const prev = chk(await supabase.from('recibos_generales_servicio').select('*, cuenta_servicio:cuenta_servicio_id(id, codigo, nombre)').eq('propiedad_id', propiedadId).eq('tipo_servicio_id', tipoServicioId).eq('periodo', periodoPrev));
    if (prev.length) { recibos = prev; estimado = true; }
  }

  // Inquilino actual por sección (recorre todas las secciones de cada contrato).
  const inquilinoPorSeccion = new Map();
  contratos.forEach((c) => {
    const ids = c.secciones_contrato?.length ? c.secciones_contrato.map((x) => x.seccion_id) : [c.seccion_id];
    ids.forEach((id) => { if (!inquilinoPorSeccion.has(id)) inquilinoPorSeccion.set(id, c.inquilino?.nombre ?? '—'); });
  });

  // Montos fijos por contrato (ej. locales sin medidor).
  let fijos = [];
  try {
    const enlaces = chk(await supabase.from('contratos_alquiler_secciones').select('contrato_alquiler_id, seccion_id, contrato:contrato_alquiler_id!inner(estado)').in('seccion_id', secciones.map((s) => s.id)).in('contrato.estado', ['vigente', 'por_vencer']));
    const ids = [...new Set(enlaces.map((e) => e.contrato_alquiler_id))];
    if (ids.length) {
      const [ts, sf] = await Promise.all([
        supabase.from('contratos_alquiler_secciones').select('contrato_alquiler_id, seccion_id').in('contrato_alquiler_id', ids).then(chk),
        supabase.from('contratos_alquiler_servicios_fijos').select('contrato_alquiler_id, tipo_servicio_id, monto_fijo').in('contrato_alquiler_id', ids).then(chk),
      ]);
      const por = new Map(ids.map((id) => [id, { seccionIds: [], serviciosFijos: new Map() }]));
      ts.forEach((r) => por.get(r.contrato_alquiler_id)?.seccionIds.push(r.seccion_id));
      sf.forEach((r) => por.get(r.contrato_alquiler_id)?.serviciosFijos.set(r.tipo_servicio_id, Number(r.monto_fijo)));
      fijos = [...por.values()];
    }
  } catch (e) { console.warn('Sin montos fijos', e); }
  const montoFijoSeccion = (seccionId) => {
    const c = fijos.find((x) => x.seccionIds.includes(seccionId) && x.serviciosFijos.has(tipoServicioId));
    if (!c) return null;
    const sinMedidor = c.seccionIds.filter((id) => !medidores.some((m) => !m.es_general && !m.es_compartido && m.seccion_id === id));
    return r2(c.serviciosFijos.get(tipoServicioId) / (sinMedidor.length || 1));
  };

  // Lecturas del periodo de estos medidores.
  const lecturas = medidores.length ? chk(await supabase.from('lecturas_medidores').select('id, medidor_id, consumo_calculado, lectura_anterior, lectura_actual, fecha_lectura').eq('periodo', periodo).in('medidor_id', medidores.map((m) => m.id))) : [];
  const lecturaDe = new Map(lecturas.map((l) => [l.medidor_id, l]));

  // Precio de piso por defecto (Configuración).
  const nombre = (tipo.nombre ?? '').toLowerCase();
  let precioConfig = null;
  if (nombre.includes('agua') && cfg?.precio_default_agua_m3 != null) precioConfig = Number(cfg.precio_default_agua_m3);
  else if (nombre.includes('luz') && cfg?.precio_default_luz_kwh != null) precioConfig = Number(cfg.precio_default_luz_kwh);

  const calculadosIds = new Set(calculos.map((c) => c.recibo_general_id));
  const cuentas = recibos.map((recibo) => {
    const cuentaId = recibo.cuenta_servicio_id ?? null;
    const detalle = []; const filas = []; const cubiertas = new Set();
    const inq = (id) => inquilinoPorSeccion.get(id) ?? '—';

    medidores.filter((m) => m.es_compartido && (m.cuenta_servicio_id ?? null) === cuentaId).forEach((m) => {
      const reparto = m.medidores_reparto ?? []; if (!reparto.length) return;
      const lec = lecturaDe.get(m.id);
      reparto.forEach((r) => cubiertas.add(r.seccion_id));
      reparto.forEach((r) => {
        const label = `Medidor compartido (${m.codigo_medidor || 'sin código'}, ${r.porcentaje}%)`;
        if (!lec) { filas.push({ seccionNombre: r.seccion?.nombre ?? '—', inquilino: inq(r.seccion_id), label, ok: false }); return; }
        const consumo = Number((Number(lec.consumo_calculado) * (Number(r.porcentaje) / 100)).toFixed(3));
        detalle.push({ seccion_id: r.seccion_id, metodo: 'medidor', lectura_id: lec.id, consumo });
        filas.push({ seccionNombre: r.seccion?.nombre ?? '—', inquilino: inq(r.seccion_id), label, ok: true, esMedidor: true, consumo, detalleIndex: detalle.length - 1, codigo: m.codigo_medidor || recibo.cuenta_servicio?.codigo || '—', lec });
      });
    });

    secciones.forEach((s) => {
      const propios = medidores.filter((m) => !m.es_general && !m.es_compartido && m.seccion_id === s.id);
      const deCuenta = propios.filter((m) => (m.cuenta_servicio_id ?? null) === cuentaId);
      if (propios.length) {
        if (!deCuenta.length) return;
        deCuenta.forEach((m) => {
          const label = `Medidor propio${deCuenta.length > 1 ? ` (${m.codigo_medidor || 'sin código'})` : ''}`;
          const lec = lecturaDe.get(m.id);
          if (!lec) { filas.push({ seccionNombre: s.nombre, inquilino: inq(s.id), label, ok: false }); return; }
          detalle.push({ seccion_id: s.id, metodo: 'medidor', lectura_id: lec.id, consumo: Number(lec.consumo_calculado) });
          filas.push({ seccionNombre: s.nombre, inquilino: inq(s.id), label, ok: true, esMedidor: true, consumo: Number(lec.consumo_calculado), detalleIndex: detalle.length - 1, codigo: m.codigo_medidor || recibo.cuenta_servicio?.codigo || '—', lec });
        });
      } else if (cubiertas.has(s.id)) {
        // ya recibió su parte de un medidor compartido
      } else if (montoFijoSeccion(s.id) != null) {
        const monto = montoFijoSeccion(s.id);
        detalle.push({ seccion_id: s.id, metodo: 'monto_fijo', n_personas: 1, tarifa_por_persona: monto });
        filas.push({ seccionNombre: s.nombre, inquilino: inq(s.id), label: 'Monto fijo (contrato)', ok: true, esMedidor: false, monto, detalleIndex: detalle.length - 1, codigo: recibo.cuenta_servicio?.codigo || '—' });
      } else if (!cuentaId && tipo.permite_tarifa_fija_por_persona) {
        const t = Number(tipo.tarifa_por_persona_default ?? 0);
        detalle.push({ seccion_id: s.id, metodo: 'tarifa_fija_por_persona', n_personas: 1, tarifa_por_persona: t });
        filas.push({ seccionNombre: s.nombre, inquilino: inq(s.id), label: 'Tarifa fija por persona', ok: true, esMedidor: false, monto: t, detalleIndex: detalle.length - 1 });
      } else if (!cuentaId) {
        filas.push({ seccionNombre: s.nombre, inquilino: inq(s.id), label: 'No prorrateable', ok: false, sinCobro: true });
      }
    });

    // Precio unitario del recibo; nunca por debajo del precio de Configuración (el mayor gana).
    const precioRecibo = recibo.precio_unitario != null ? Number(recibo.precio_unitario)
      : (Number(recibo.consumo_total_recibo) > 0 ? Math.round((recibo.monto_total_recibo / recibo.consumo_total_recibo) * 10000) / 10000 : 0);
    let precioDefault; let origen;
    if (precioConfig != null && precioConfig > precioRecibo) { precioDefault = precioConfig; origen = 'config'; }
    else if (precioRecibo > 0) { precioDefault = precioRecibo; origen = 'recibo'; }
    else { precioDefault = precioConfig ?? 0; origen = precioConfig != null ? 'config' : null; }
    // Una cuenta "solo control de pago" es la que no tiene a quién repartirle:
    // ninguna sección con medidor, monto fijo ni tarifa. Se registra únicamente
    // para llevar el pago del recibo general (caso LT07). No hay nada que
    // calcular, así que no puede frenar la cobranza de las demás cuentas.
    const soloControl = detalle.length === 0 && !filas.some((x) => x.ok);
    return { recibo, yaCalculado: !estimado && calculadosIds.has(recibo.id), soloControl, filas, detalle, precioRecibo, precioConfig, precioDefault, origen };
  });

  const pendientes = detTodos.filter((d) => !d.cuota_id);
  return {
    tipo, cuentas, estimado, periodoPrev,
    // Las cuentas de solo control no cuentan para el "todo listo".
    todasCalculadas: cuentas.some((c) => !c.soloControl) && cuentas.every((c) => c.soloControl || c.yaCalculado),
    cuentasSoloControl: cuentas.filter((c) => c.soloControl),
    yaFacturado: detTodos.length > 0 && pendientes.length === 0,
    seccionesPendientes: new Set(pendientes.map((d) => d.seccion_id)).size,
    // para el paso 1 (lecturas): medidores internos del servicio y cuántos ya tienen lectura
    medidoresInternos: medidores.filter((m) => !m.es_general && m.activo !== false),
    lecturasHechas: lecturas.length,
  };
}

export const montoFila = (f, detalle, precio) => (f.esMedidor ? r2(f.consumo * precio) : r2((detalle[f.detalleIndex]?.n_personas ?? 0) * (detalle[f.detalleIndex]?.tarifa_por_persona ?? 0)));

export async function confirmarCalculo({ propiedadId, tipoServicioId, periodo, cuenta, precio }) {
  const detalles = cuenta.detalle.map((d) => (d.metodo === 'medidor' ? { ...d, precio_unitario: precio } : d));
  const { error } = await supabase.rpc('calcular_periodo_servicio', { p_propiedad_id: propiedadId, p_tipo_servicio_id: tipoServicioId, p_periodo: periodo, p_recibo_general_id: cuenta.recibo.id, p_detalles: detalles, p_precio_unitario_override: precio });
  if (error) throw error;
}
export async function deshacerCalculo(reciboId) {
  const { error } = await supabase.rpc('deshacer_calculo_servicio', { p_recibo_general_id: reciboId });
  if (error) throw error;
}
export async function generarCuotas({ propiedadId, tipoServicioId, periodo }) {
  const { data, error } = await supabase.rpc('generar_cobranzas_servicio', { p_propiedad_id: propiedadId, p_tipo_servicio_id: tipoServicioId, p_periodo: periodo });
  if (error) throw error;
  return data;
}
