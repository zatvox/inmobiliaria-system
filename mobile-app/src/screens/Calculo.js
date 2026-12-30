import React, { useEffect, useState, useCallback } from 'react';
import { View } from 'react-native';
import { Screen, Card, Chips, MesFiltro, Btn, Field, Pill, H, P, Empty, Loading, C, avisar, confirmar, Text } from '../ui';
import { listPropiedades, listTiposServicio, hoyISO, soles, r2 } from '../api';
import { datosCalculo, montoFila, confirmarCalculo, deshacerCalculo, generarCuotas } from '../calculo';
import { colorServicio } from './Lecturas';
import CuadroConsumo from '../CuadroConsumo';

const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

// Paso a paso: 1) lecturas  2) recibo  3) confirmar cálculo  4) generar cuotas  → ver cuadros.
export default function Calculo({ volver, ir, params }) {
  const [props, setProps] = useState([]); const [tipos, setTipos] = useState([]);
  const [propId, setPropId] = useState(params?.propId ?? ''); const [tipoId, setTipoId] = useState(params?.tipoId ?? '');
  const [periodo, setPeriodo] = useState(params?.periodo ?? hoyISO().slice(0, 7));
  const [datos, setDatos] = useState(null); const [cargando, setCargando] = useState(false);

  useEffect(() => { Promise.all([listPropiedades(), listTiposServicio()]).then(([p, t]) => { setProps(p); setTipos(t.filter((x) => x.prorrateable_por_consumo !== false)); if (!propId && p[0]) setPropId(p[0].id); }).catch(() => avisar('Error', 'No se pudieron cargar los datos.')); }, []);

  const cargar = useCallback(async () => {
    if (!propId || !tipoId) { setDatos(null); return; }
    setCargando(true);
    try { setDatos(await datosCalculo({ propiedadId: propId, tipoServicioId: tipoId, periodo })); } catch (e) { console.error(e); avisar('Error', 'No se pudo preparar el cálculo. Revisa tu internet.'); setDatos(null); } finally { setCargando(false); }
  }, [propId, tipoId, periodo]);
  useEffect(() => { cargar(); }, [cargar]);

  const unidad = datos?.tipo?.unidad_medida || 'u.';
  const faltanLect = datos ? datos.medidoresInternos.length - datos.lecturasHechas : 0;
  const estimado = !!datos?.estimado;
  const hayRecibo = !!datos?.cuentas.length && !estimado;
  const hayCuentas = !!datos?.cuentas.length;

  return (
    <Screen title="🧮 Calcular cuotas" onBack={volver}>
      <P mute>Sigue los pasos de arriba hacia abajo. Cada paso se marca solo cuando está listo.</P>
      <View style={{ height: 8 }} />
      <Text style={{ fontSize: 16, fontWeight: '800', marginBottom: 6 }}>Inmueble</Text>
      <Chips small options={props.map((p) => ({ value: p.id, label: p.nombre_referencial }))} value={propId} onChange={(v) => { setPropId(v); setDatos(null); }} />
      <Text style={{ fontSize: 16, fontWeight: '800', marginBottom: 6 }}>Servicio</Text>
      <Chips small options={tipos.map((t) => ({ value: t.id, label: t.nombre, color: colorServicio(t.nombre) }))} value={tipoId} onChange={setTipoId} />
      <MesFiltro value={periodo} onChange={(v) => setPeriodo(v || hoyISO().slice(0, 7))} soloMes />

      {!tipoId ? <Empty icon="👆" text="Elige el servicio (agua o luz) para empezar." /> : cargando || !datos ? <Loading text="Revisando lecturas y recibos…" /> : (
        <>
          {/* PASO 1 */}
          <Paso n={1} titulo="Lecturas de los medidores" ok={faltanLect <= 0 && datos.medidoresInternos.length > 0}
            texto={datos.medidoresInternos.length === 0 ? 'No hay medidores internos de este servicio.' : faltanLect <= 0 ? `✅ ${datos.lecturasHechas} de ${datos.medidoresInternos.length} lecturas registradas.` : `Faltan ${faltanLect} lectura(s) de ${datos.medidoresInternos.length}.`}
            boton={faltanLect > 0 ? { label: '📷 Registrar lecturas', onPress: () => ir('Lecturas', { propId, periodo }) } : null} />

          {/* PASO 2 */}
          <Paso n={2} titulo="Recibo general" ok={hayRecibo}
            texto={estimado ? `⚠️ Todavía no registraste el recibo de ${periodo}. Abajo ves un cálculo ESTIMADO con el recibo de ${datos.periodoPrev}.` : hayRecibo ? `✅ ${datos.cuentas.map((c) => `${soles(c.recibo.monto_total_recibo)}${c.precioDefault ? ` · ${soles(c.precioDefault).replace('S/ ', 'S/ ')} por ${unidad}` : ''}`).join(' | ')}` : 'Falta registrar el recibo de este mes (monto y consumo total del recibo).'}
            boton={!hayRecibo ? { label: '🧾 Registrar el recibo de este mes', onPress: () => ir('Recibos', { mes: periodo, nuevo: { propId, tipoId } }) } : null} />
          {estimado ? <Card tone="bad"><Text style={{ fontSize: 17, fontWeight: '800', color: C.bad }}>🔔 No olvides registrar el recibo general de {periodo}</Text><P>Este cálculo es solo referencial (usa el recibo de {datos.periodoPrev}). No se puede confirmar ni generar cuotas hasta registrar el recibo real del mes.</P></Card> : null}
          {hayCuentas && !estimado && datos.cuentas.some((c) => !c.precioRecibo) ? <Card tone="warn"><P>⚠️ El recibo no tiene el consumo total, así que no se puede sacar el precio por {unidad}. Toca el recibo en "Recibos de luz y agua" → Corregir datos y agrega el consumo total.</P></Card> : null}

          {/* PASO 3 */}
          {hayCuentas ? (
            <>
              <Paso n={3} titulo={estimado ? 'Cálculo estimado (solo para ver)' : 'Revisar y confirmar el cálculo'} ok={!estimado && datos.todasCalculadas}
                texto={estimado ? 'Importes aproximados con el recibo del mes anterior y las lecturas de este mes.' : datos.todasCalculadas ? '✅ Todas las cuentas están confirmadas.' : 'Revisa lo que paga cada inquilino y confirma.'} />
              {datos.cuentas.map((c) => <CuentaCalculo key={c.recibo.id} c={c} estimado={estimado} unidad={unidad} propiedadId={propId} tipoServicioId={tipoId} periodo={periodo} alCambiar={cargar} />)}
            </>
          ) : null}

          {estimado ? <CuadrosEstimados datos={datos} periodo={periodo} propNombre={props.find((p) => p.id === propId)?.nombre_referencial ?? '—'} /> : null}

          {/* PASO 4 */}
          {hayCuentas && !estimado ? <Paso4 datos={datos} propId={propId} tipoId={tipoId} periodo={periodo} ir={ir} alCambiar={cargar} /> : null}
        </>
      )}
    </Screen>
  );
}

// Cuadros de consumo ESTIMADOS (en memoria): lecturas del mes × precio del recibo anterior.
function CuadrosEstimados({ datos, periodo, propNombre }) {
  const grupos = new Map();
  datos.cuentas.forEach((c) => {
    c.filas.filter((f) => f.ok).forEach((f) => {
      const k = `${f.seccionNombre}|${f.inquilino}`;
      if (!grupos.has(k)) grupos.set(k, { key: k, seccionNombre: f.seccionNombre, propiedadNombre: propNombre, inquilinoNombre: f.inquilino !== '—' ? f.inquilino : null, tipoServicioNombre: datos.tipo.nombre, unidadMedida: datos.tipo.unidad_medida ?? '', periodo: `${periodo} (ESTIMADO)`, filas: [], total: 0 });
      const g = grupos.get(k); const sub = montoFila(f, c.detalle, c.precioDefault); const d = c.detalle[f.detalleIndex];
      g.filas.push(f.esMedidor ? { codigo: f.codigo, metodo: 'medidor', fechaAnt: f.lec?.fecha_lectura_anterior ?? null, fecha: f.lec?.fecha_lectura ?? null, lecAnt: f.lec?.lectura_anterior ?? null, lecAct: f.lec?.lectura_actual ?? null, consumo: f.consumo, precio: c.precioDefault, subtotal: sub } : { codigo: f.codigo, metodo: d?.metodo, nPersonas: d?.n_personas, tarifaPersona: d?.tarifa_por_persona, subtotal: sub });
      g.total += sub;
    });
  });
  const lista = [...grupos.values()];
  if (!lista.length) return null;
  return (
    <View>
      <H>Vista previa estimada de los cuadros</H>
      {lista.map((g) => <View key={g.key} style={{ marginBottom: 14 }}><CuadroConsumo grupo={g} /></View>)}
    </View>
  );
}

function Paso({ n, titulo, texto, ok, boton }) {
  return (
    <Card tone={ok ? 'ok' : 'warn'}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: ok ? C.ok : '#F59E0B', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 17 }}>{ok ? '✓' : n}</Text></View>
        <Text style={{ fontSize: 19, fontWeight: '800', flex: 1 }}>{titulo}</Text>
      </View>
      <P>{texto}</P>
      {boton ? <View style={{ marginTop: 10 }}><Btn small label={boton.label} onPress={boton.onPress} /></View> : null}
    </Card>
  );
}

function CuentaCalculo({ c, estimado, unidad, propiedadId, tipoServicioId, periodo, alCambiar }) {
  const [precioTxt, setPrecioTxt] = useState(String(c.precioDefault || ''));
  const [guardando, setGuardando] = useState(false);
  const precio = num(precioTxt);
  const p = Number.isFinite(precio) ? precio : 0;
  const total = c.filas.filter((f) => f.ok).reduce((s, f) => s + montoFila(f, c.detalle, p), 0);
  const nombre = c.recibo.cuenta_servicio ? (c.recibo.cuenta_servicio.nombre || c.recibo.cuenta_servicio.codigo) : 'Cuenta única';
  const faltan = c.filas.filter((f) => !f.ok && !f.sinCobro).length;

  const confirmarYa = () => {
    if (!c.detalle.length) return avisar('Sin datos', 'No hay lecturas ni montos para calcular en esta cuenta.');
    if (!(p > 0) && c.detalle.some((d) => d.metodo === 'medidor')) return avisar('Falta el precio', `Escribe el precio por ${unidad}.`);
    confirmar('Confirmar cálculo', `Se guardará el consumo de ${c.detalle.length} sección(es) con precio ${soles(p)} por ${unidad}.`, async () => {
      setGuardando(true);
      try { await confirmarCalculo({ propiedadId, tipoServicioId, periodo, cuenta: c, precio: p }); avisar('✅ Listo', 'Cálculo confirmado.'); alCambiar(); } catch (e) { console.error(e); avisar('No se pudo confirmar', /Ya existe/.test(e.message ?? '') ? 'Ya existe un cálculo para este recibo.' : (e.message ?? 'Intenta de nuevo.')); } finally { setGuardando(false); }
    }, 'Confirmar');
  };
  const deshacer = () => confirmar('Deshacer cálculo', 'Se borrará el cálculo guardado de esta cuenta para poder corregir lecturas y calcular otra vez. No se puede si ya se generaron las cuotas.', async () => {
    setGuardando(true);
    try { await deshacerCalculo(c.recibo.id); alCambiar(); } catch (e) { avisar('No se pudo deshacer', e.message ?? 'Intenta de nuevo.'); } finally { setGuardando(false); }
  }, 'Deshacer');

  return (
    <Card>
      <Text style={{ fontSize: 18, fontWeight: '800' }}>{nombre} · recibo {estimado ? `${c.recibo.periodo} (anterior) ` : ''}{soles(c.recibo.monto_total_recibo)}</Text>
      {c.yaCalculado ? <View style={{ marginVertical: 6 }}><Pill tone="ok" text="✓ Cálculo confirmado" /></View> : null}
      {!c.yaCalculado ? (
        <>
          <Field label={`Precio por ${unidad}`} value={precioTxt} onChangeText={setPrecioTxt} keyboardType="decimal-pad"
            hint={c.precioConfig != null ? `Recibo: ${c.precioRecibo.toFixed(4)} · Mínimo configurado: ${c.precioConfig.toFixed(4)} → se usa el mayor (${c.origen === 'config' ? 'configuración' : 'recibo'}).` : `Sale del recibo: monto ÷ consumo total.`} />
        </>
      ) : null}
      {c.filas.map((f, i) => (
        <View key={i} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 8 }}>
          <Text style={{ fontSize: 17, fontWeight: '700' }}>{f.seccionNombre} <Text style={{ fontSize: 15, fontWeight: '400', color: C.mute }}>· {f.inquilino}</Text></Text>
          <Text style={{ fontSize: 14, color: C.mute }}>{f.label}</Text>
          {f.ok ? (
            <Text style={{ fontSize: 17, marginTop: 2 }}>{f.esMedidor ? `${f.consumo} ${unidad} × ${soles(p).replace('S/ ', 'S/ ')} = ` : ''}<Text style={{ fontWeight: '800' }}>{soles(montoFila(f, c.detalle, p))}</Text></Text>
          ) : <Text style={{ fontSize: 15, color: f.sinCobro ? C.mute : C.bad, fontWeight: '700' }}>{f.sinCobro ? 'No se cobra' : 'Falta la lectura del mes'}</Text>}
        </View>
      ))}
      {c.soloControl ? (
        <P mute style={{ fontSize: 15 }}>
          Ninguna sección tiene medidor en esta cuenta, así que no hay nada que repartir.
          Se registra solo para controlar el pago del recibo y no frena la cobranza del periodo.
          Si debería repartirse, asígnale medidores desde la web.
        </P>
      ) : c.filas.length === 0 ? <P mute>Ninguna sección tiene medidor en esta cuenta.</P> : null}
      {c.soloControl ? null : (
        <View style={{ borderTopWidth: 2, borderTopColor: C.primary, marginTop: 6, paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 17, fontWeight: '800' }}>Total a cobrar</Text><Text style={{ fontSize: 20, fontWeight: '800', color: C.primary }}>{soles(r2(total))}</Text>
        </View>
      )}
      {!c.yaCalculado && faltan > 0 ? <P mute style={{ fontSize: 14, marginTop: 6 }}>⚠️ Faltan {faltan} lectura(s): esas secciones no se incluirán.</P> : null}
      <View style={{ height: 10 }} />
      {/* Sin nada que repartir no se ofrece confirmar: el botón abría un aviso
          de "sin datos" y no hacía nada, que es peor que no estar. */}
      {c.soloControl ? <Pill tone="mute" text="Solo control de pago" />
        : estimado ? <P mute style={{ fontSize: 14 }}>🔒 Estimado: no se puede confirmar hasta registrar el recibo del mes.</P>
        : c.yaCalculado ? <Btn kind="ghost" small label="↩ Deshacer cálculo" disabled={guardando} onPress={deshacer} />
        : <Btn kind="ok" label={guardando ? 'Guardando…' : '✓ Confirmar cálculo de esta cuenta'} disabled={guardando} onPress={confirmarYa} />}
    </Card>
  );
}

function Paso4({ datos, propId, tipoId, periodo, ir, alCambiar }) {
  const [guardando, setGuardando] = useState(false);
  const listo = datos.yaFacturado;
  const generar = () => confirmar('Generar cuotas por cobrar', `Se creará 1 cuota de ${datos.tipo.nombre} por cada una de las ${datos.seccionesPendientes} sección(es). Después aparecerán en "Cobrar".`, async () => {
    setGuardando(true);
    try { const n = await generarCuotas({ propiedadId: propId, tipoServicioId: tipoId, periodo }); avisar('✅ Cuotas generadas', `${n} cuota(s) lista(s) en "Cobrar".`); alCambiar(); } catch (e) { console.error(e); avisar('No se pudo generar', e.message ?? 'Intenta de nuevo.'); } finally { setGuardando(false); }
  }, 'Generar');
  const verCuadros = () => ir('Reportes', { tab: 'cuadros', propId, tipoId, periodo });
  return (
    <Card tone={listo ? 'ok' : 'warn'}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: listo ? C.ok : '#F59E0B', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 17 }}>{listo ? '✓' : 4}</Text></View>
        <Text style={{ fontSize: 19, fontWeight: '800', flex: 1 }}>Generar cuotas por cobrar</Text>
      </View>
      {listo ? (
        <>
          <P>✅ Las cuotas de este mes ya están generadas y aparecen en "Cobrar".</P>
          <View style={{ height: 10 }} />
          <Btn label="📊 Ver cuadros de consumo" onPress={verCuadros} />
          <Btn kind="ghost" small label="💰 Ir a Cobrar" onPress={() => ir('Cobrar', { mes: periodo })} />
        </>
      ) : !datos.todasCalculadas ? <P mute>Primero confirma el cálculo de todas las cuentas (paso 3).</P>
        : datos.seccionesPendientes === 0 ? <P mute>No hay consumo para generar cuotas (revisa que existan las lecturas).</P>
          : (
            <>
              <P>Todo está confirmado. Se generará 1 cuota por inquilino/sección ({datos.seccionesPendientes}).</P>
              {datos.cuentasSoloControl?.length ? (
                <P mute style={{ fontSize: 14 }}>
                  No se reparte{datos.cuentasSoloControl.length === 1 ? '' : 'n'} {datos.cuentasSoloControl.length} cuenta
                  {datos.cuentasSoloControl.length === 1 ? '' : 's'} ({datos.cuentasSoloControl.map((c) => c.recibo.cuenta_servicio?.codigo ?? '—').join(', ')}): sin medidores asignados.
                </P>
              ) : null}
              <View style={{ height: 10 }} />
              <Btn kind="ok" label={guardando ? 'Generando…' : '✓ Generar cuotas por cobrar'} disabled={guardando} onPress={generar} />
              {datos.todasCalculadas ? <Btn kind="ghost" small label="👀 Ver cuadros antes de generar" onPress={verCuadros} /> : null}
            </>
          )}
    </Card>
  );
}
