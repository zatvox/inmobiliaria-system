import React, { useEffect, useState, useCallback } from 'react';
import { View } from 'react-native';
import { CampoFecha } from '../pickers';
import { Screen, Card, Chips, MesFiltro, Btn, Field, Sheet, Pill, P, Empty, Loading, C, s, avisar, Text, TextInput, useApp } from '../ui';
import FotoPicker from '../foto';
import { listCuotasPorCobrar, registrarPago, listMediosPago, subirFoto, hoyISO, diasPara, fechaCorta, soles, r2 } from '../api';

const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

export default function Cobrar({ volver, params }) {
  const [cuotas, setCuotas] = useState(null);
  const [tipo, setTipo] = useState('todos');
  const [servicio, setServicio] = useState('todos');   // subfiltro: Luz, Agua…
  const [buscar, setBuscar] = useState('');
  const { ajustes } = useApp();
  const [mes, setMes] = useState(params?.mes ?? (ajustes.mesActual ? hoyISO().slice(0, 7) : ''));
  const [sel, setSel] = useState(null);
  const [estado, setEstado] = useState('pendientes');

  // Consulta solo el mes elegido (rápido); "Todos los meses" trae todo lo del estado elegido.
  const cargar = useCallback(async () => { setCuotas(null); try { setCuotas(await listCuotasPorCobrar(mes, estado)); } catch (e) { console.error(e); avisar('Error', 'No se pudieron cargar las cuotas.'); setCuotas([]); } }, [mes, estado]);
  useEffect(() => { cargar(); }, [cargar]);

  const q = buscar.trim().toLowerCase();

  // El subfiltro se ve en "Todo" y en "Servicios": desde la vista general se
  // puede saltar directo a Luz sin pasar por Servicios primero. En Alquiler,
  // Garantías y Préstamos no aplica, así que ahí no se dibuja.
  // Los nombres salen de las cuotas cargadas: si mañana hay Internet o Gas,
  // aparece solo.
  const verServicios = tipo === 'todos' || tipo === 'servicio';
  const servicios = verServicios
    ? [...new Set((cuotas ?? []).filter((c) => c.origen === 'servicio' && c.servicio).map((c) => c.servicio))]
      .sort((a, b) => a.localeCompare(b, 'es'))
    : [];

  const vista = (cuotas ?? []).filter((c) =>
    (tipo === 'todos' || c.origen === tipo)
    && (!verServicios || servicio === 'todos' || c.servicio === servicio)
    && (!mes || (c.fecha_vencimiento ?? '').startsWith(mes))
    && (!q || `${c.deudor} ${c.detalle}`.toLowerCase().includes(q)));
  const total = vista.reduce((a, c) => a + (c.estado === 'pagada' ? c.pagado : c.saldo), 0);

  return (
    <Screen title="💰 Cobrar" onBack={volver}>
      <Chips
        options={[{ value: 'todos', label: 'Todo' }, { value: 'alquiler', label: 'Alquiler' }, { value: 'garantia', label: 'Garantías' }, { value: 'servicio', label: 'Servicios' }, { value: 'prestamo', label: 'Préstamos' }]}
        value={tipo}
        // Al salir de Servicios se vuelve a "Todos": si no, un subfiltro
        // escondido seguiría recortando la lista sin que se vea por qué.
        onChange={(v) => { setTipo(v); if (v !== 'servicio') setServicio('todos'); }} />
      {verServicios && servicios.length > 1 ? (
        <Chips small value={servicio}
          // Elegir un servicio concreto implica querer ver solo servicios:
          // se marca "Servicios" arriba para que la vista y los chips digan
          // lo mismo. Volver a "Todos los servicios" no toca nada más.
          onChange={(v) => { setServicio(v); if (v !== 'todos') setTipo('servicio'); }}
          options={[{ value: 'todos', label: 'Todos los servicios' }, ...servicios.map((n) => ({ value: n, label: n }))]} />
      ) : null}
      <Chips small options={[{ value: 'pendientes', label: '⏳ Pendientes' }, { value: 'pagadas', label: '✅ Pagadas' }, { value: 'todas', label: 'Todas' }]} value={estado} onChange={setEstado} />
      <MesFiltro value={mes} onChange={setMes} />
      <TextInput style={[s.input, { marginBottom: 12 }]} placeholder="🔍 Buscar por nombre…" placeholderTextColor="#9CA3AF" value={buscar} onChangeText={setBuscar} />
      {cuotas === null ? <Loading /> : !vista.length ? <Empty icon={verServicios && servicio !== 'todos' ? '🔍' : '🎉'}
          text={verServicios && servicio !== 'todos'
            ? `Ninguna cuota de ${servicio} en este periodo. Toca "Todos los servicios" para ver el resto.`
            : estado === 'pagadas' ? 'No hay cuotas pagadas.' : 'No hay cuotas por cobrar.'} /> : (
        <>
          <P mute>{vista.length} cuota(s) · {estado === 'pagadas' ? `cobrado ${soles(total)}` : estado === 'todas' ? `total ${soles(total)}` : `por cobrar ${soles(total)}`}</P>
          <View style={{ height: 8 }} />
          {vista.map((c) => {
            if (c.estado === 'pagada') {
              return (
                <Card key={c.id} tone="ok" onPress={() => setSel(c)}>
                  <Text style={{ fontSize: 20, fontWeight: '800' }}>{c.deudor}</Text>
                  <Text style={{ fontSize: 16, color: C.mute }}>{c.detalle}</Text>
                  <Text style={{ fontSize: 26, fontWeight: '800', marginVertical: 6 }}>{soles(c.total)}</Text>
                  <Pill tone="ok" text={`Pagada · vencía ${fechaCorta(c.fecha_vencimiento)}`} />
                </Card>
              );
            }
            const d = diasPara(c.fecha_vencimiento);
            const tone = d < 0 ? 'bad' : d <= 7 ? 'warn' : undefined;
            return (
              <Card key={c.id} tone={tone} onPress={() => setSel(c)}>
                <Text style={{ fontSize: 20, fontWeight: '800' }}>{c.deudor}</Text>
                <Text style={{ fontSize: 16, color: C.mute }}>{c.detalle}</Text>
                <Text style={{ fontSize: 26, fontWeight: '800', marginVertical: 6 }}>{soles(c.saldo)}</Text>
                <Pill tone={d < 0 ? 'bad' : d <= 7 ? 'warn' : 'info'} text={d < 0 ? `Vencida hace ${-d} día(s)` : d === 0 ? 'Vence hoy' : `Vence ${fechaCorta(c.fecha_vencimiento)}`} />
                {c.pagado > 0 ? <Text style={{ marginTop: 6, color: C.ok, fontSize: 15 }}>Ya abonó {soles(c.pagado)}</Text> : null}
              </Card>
            );
          })}
        </>
      )}
      {sel && sel.estado !== 'pagada' ? <PagoSheet cuota={sel} onClose={() => setSel(null)} onSaved={() => { setSel(null); cargar(); }} /> : null}
    </Screen>
  );
}

function PagoSheet({ cuota: c, onClose, onSaved }) {
  const [monto, setMonto] = useState(String(c.saldo));
  const [fecha, setFecha] = useState(hoyISO());
  const [medio, setMedio] = useState('Efectivo');
  const [medios, setMedios] = useState(['Efectivo', 'Transferencia', 'Yape', 'Plin', 'Depósito']);
  const [nop, setNop] = useState('');
  const [foto, setFoto] = useState(null);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { listMediosPago().then(setMedios).catch(() => {}); }, []);

  const m = num(monto);
  const queda = Number.isFinite(m) ? r2(c.saldo - m) : null;

  const guardar = async () => {
    if (!Number.isFinite(m) || m <= 0) return avisar('Falta un dato', 'Escribe cuánto te pagaron.');
    if (m > c.saldo + 0.005) return avisar('Revisa el monto', `Solo falta cobrar ${soles(c.saldo)}.`);
    setGuardando(true);
    try {
      const comprobante_url = foto ? await subirFoto(`cobranzas/${c.id}`, foto) : null;
      await registrarPago({ cuota_id: c.id, monto: m, fecha_pago: fecha, medio_pago: medio, n_operacion: nop.trim() || null, comprobante_url, estado: 'registrado' });
      avisar('✅ Cobro registrado', queda > 0.005 ? `Quedan ${soles(queda)} por cobrar.` : 'La cuota quedó pagada completa.');
      onSaved();
    } catch (e) { console.error(e); avisar('No se pudo guardar', 'Revisa los datos e intenta de nuevo.'); } finally { setGuardando(false); }
  };

  return (
    <Sheet visible title="Registrar cobro" onClose={onClose} footer={<Btn kind="ok" label={guardando ? 'Guardando…' : '✓ Guardar cobro'} disabled={guardando} onPress={guardar} />}>
      <Card><Text style={{ fontSize: 22, fontWeight: '800' }}>{c.deudor}</Text><Text style={{ fontSize: 16, color: C.mute }}>{c.detalle}</Text><Text style={{ color: C.mute }}>Vence: {fechaCorta(c.fecha_vencimiento)}</Text><Text style={{ fontSize: 30, fontWeight: '800', marginTop: 6 }}>{soles(c.saldo)}</Text></Card>
      <Field label="Monto que te pagaron" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" hint={queda === null ? '' : queda > 0.005 ? `Quedará pendiente ${soles(queda)}` : 'Con esto la cuota queda pagada.'} />
      <CampoFecha label="Fecha del pago" value={fecha} onChange={setFecha} />
      <P>¿Cómo pagó?</P><View style={{ height: 6 }} />
      <Chips options={medios.map((x) => ({ value: x, label: x }))} value={medio} onChange={setMedio} />
      <Field label="N° de operación (opcional)" value={nop} onChangeText={setNop} />
      <FotoPicker value={foto} onChange={setFoto} label="Voucher (foto o PDF, opcional)" />
    </Sheet>
  );
}
