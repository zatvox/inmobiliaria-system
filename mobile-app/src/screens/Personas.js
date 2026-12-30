import React, { useEffect, useState, useCallback } from 'react';
import { View, Linking } from 'react-native';
import { Screen, Card, Chips, Btn, Field, Sheet, Pill, Empty, Loading, C, s, avisar, Text, TextInput } from '../ui';
import { listPersonas, guardarPersona, ROLES } from '../api';

const ROL_LABEL = { inquilino: 'Inquilino', propietario: 'Propietario', comprador: 'Comprador', lead: 'Interesado', agente: 'Agente', proveedor: 'Proveedor', prestamista: 'Prestamista', prestatario: 'Prestatario' };
const DOCS = ['DNI', 'RUC', 'CE', 'PASAPORTE', 'OTRO'];

export default function Personas({ volver }) {
  const [lista, setLista] = useState(null);
  const [buscar, setBuscar] = useState('');
  const [sheet, setSheet] = useState(null); // { persona|null }

  const cargar = useCallback(async () => { try { setLista(await listPersonas(buscar.trim())); } catch (e) { console.error(e); avisar('Error', 'No se pudieron cargar las personas.'); setLista([]); } }, [buscar]);
  useEffect(() => { const t = setTimeout(cargar, 300); return () => clearTimeout(t); }, [cargar]);

  return (
    <Screen title="👥 Personas" onBack={volver}>
      <Btn label="＋ Agregar persona" onPress={() => setSheet({ persona: null })} />
      <TextInput style={[s.input, { marginBottom: 12 }]} placeholder="🔍 Buscar por nombre, DNI o teléfono…" placeholderTextColor="#9CA3AF" value={buscar} onChangeText={setBuscar} />
      {lista === null ? <Loading /> : !lista.length ? <Empty text="No se encontraron personas." /> : lista.map((p) => (
        <Card key={p.id} onPress={() => setSheet({ persona: p })}>
          <Text style={{ fontSize: 20, fontWeight: '800' }}>{p.nombre}</Text>
          <Text style={{ fontSize: 16, color: C.mute }}>{[p.dni_ruc && `${p.tipo_documento ?? ''} ${p.dni_ruc}`, p.telefono].filter(Boolean).join(' · ') || 'Sin datos de contacto'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>{(p.personas_roles ?? []).map((r) => <Pill key={r.rol} tone="info" text={ROL_LABEL[r.rol] ?? r.rol} />)}</View>
        </Card>
      ))}
      {sheet ? <PersonaSheet persona={sheet.persona} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); cargar(); }} /> : null}
    </Screen>
  );
}

function PersonaSheet({ persona: p, onClose, onSaved }) {
  const [f, setF] = useState({ nombre: p?.nombre ?? '', tipo_documento: p?.tipo_documento ?? 'DNI', dni_ruc: p?.dni_ruc ?? '', telefono: p?.telefono ?? '', email: p?.email ?? '', direccion: p?.direccion ?? '', notas: p?.notas ?? '' });
  const [roles, setRoles] = useState((p?.personas_roles ?? []).map((r) => r.rol));
  const [guardando, setGuardando] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  const guardar = async () => {
    if (!f.nombre.trim()) return avisar('Falta un dato', 'Escribe el nombre de la persona.');
    setGuardando(true);
    try {
      const t = (v) => (v ?? '').trim() || null;
      await guardarPersona(p?.id ?? null, { nombre: f.nombre.trim(), tipo_documento: f.dni_ruc.trim() ? f.tipo_documento : null, dni_ruc: t(f.dni_ruc), telefono: t(f.telefono), email: t(f.email), direccion: t(f.direccion), notas: t(f.notas) }, roles);
      avisar('✅ Listo', 'La persona quedó guardada.'); onSaved();
    } catch (e) { console.error(e); avisar('No se pudo guardar', 'Revisa los datos e intenta de nuevo.'); } finally { setGuardando(false); }
  };

  return (
    <Sheet visible title={p ? 'Editar persona' : 'Nueva persona'} onClose={onClose} footer={<Btn kind="ok" label={guardando ? 'Guardando…' : '✓ Guardar'} disabled={guardando} onPress={guardar} />}>
      {p?.telefono ? <Btn kind="ghost" small label={`📞 Llamar a ${p.telefono}`} onPress={() => Linking.openURL(`tel:${p.telefono}`)} /> : null}
      <Field label="Nombre completo *" value={f.nombre} onChangeText={set('nombre')} />
      <Text style={s.label}>Tipo de documento</Text>
      <Chips options={DOCS.map((d) => ({ value: d, label: d }))} value={f.tipo_documento} onChange={set('tipo_documento')} />
      <Field label="N° de documento" value={f.dni_ruc} onChangeText={set('dni_ruc')} keyboardType="number-pad" />
      <Field label="Teléfono" value={f.telefono} onChangeText={set('telefono')} keyboardType="phone-pad" />
      <Field label="Correo" value={f.email} onChangeText={set('email')} keyboardType="email-address" />
      <Field label="Dirección" value={f.direccion} onChangeText={set('direccion')} />
      <Text style={s.label}>¿Qué es esta persona? (puedes marcar varios)</Text>
      <Chips multi options={ROLES.map((r) => ({ value: r, label: ROL_LABEL[r] }))} value={roles} onChange={setRoles} />
      <Field label="Notas" value={f.notas} onChangeText={set('notas')} multiline />
    </Sheet>
  );
}
