// ui.js — componentes de la app.
//
// Lenguaje visual alineado con la app de Genko (rediseño 2026-12-11), pensando
// en que la Inmobiliaria entre como módulo: base neutra sobre #F7F8FA,
// superficies blancas con borde de 1px, radios chicos, Ionicons en vez de
// emojis y color solo para estados (verde/ámbar/rojo), nunca decorativo.
//
// Se conserva a propósito el tamaño de toque grande y la escala de letra de
// ⚙️ Ajustes: la app se usa a mano alzada y en la calle.
import React, { createContext, useContext, useState } from 'react';
import { View, Text as RNText, TouchableOpacity, TextInput as RNTextInput, ScrollView, Modal, ActivityIndicator, Alert, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

/* ---- Tamaño de letra global: todo texto de la app pasa por estos dos componentes ---- */
// escala = 0.9 (base) × porcentaje elegido en ⚙️ Ajustes.
let escala = 0.9;
export const setEscala = (v) => { escala = v; };
const esc = (n) => Math.round(n * escala * 10) / 10;
function escalarEstilo(style, inter) {
  const f = StyleSheet.flatten(style);
  if (!f) return style;
  const extra = {};
  if (f.fontSize) { extra.fontSize = esc(f.fontSize); if (f.lineHeight) extra.lineHeight = esc(f.lineHeight); }
  if (inter && !f.fontFamily) {
    const w = Number(f.fontWeight === 'bold' ? 700 : f.fontWeight) || 400;
    extra.fontFamily = w >= 800 ? 'Inter_800ExtraBold' : w >= 600 ? 'Inter_700Bold' : 'Inter_400Regular';
    extra.fontWeight = undefined;
  }
  return Object.keys(extra).length ? [style, extra] : style;
}
export function Text({ style, ...p }) { const { interListo } = useApp(); return <RNText {...p} style={escalarEstilo(style, interListo)} />; }
export function TextInput({ style, ...p }) { const { interListo } = useApp(); return <RNTextInput {...p} style={escalarEstilo(style, interListo)} />; }

export const AppCtx = createContext({ ir: () => {}, ajustes: { pct: 100, mesActual: true } });
export const useApp = () => useContext(AppCtx);

// Paleta Genko. Se mantienen los nombres de clave que ya usan las pantallas
// (primary, mute, line…) para no tocar las 10 pantallas; cambian los valores.
export const C = {
  bg: '#F7F8FA',          // fondo
  card: '#FFFFFF',        // superficie
  line: '#E3E6EA',        // borde
  text: '#0F1115',        // tinta
  mute: '#4B5563',        // texto secundario
  primary: '#0F1115',     // tinta: botones y chips activos (Genko usa negro, no azul)
  primaryDark: '#0F1115',
  accent: '#B4802B',      // latón
  info: '#2563EB', infoBg: '#EAF1FE',
  ok: '#1A7F46', okBg: '#E7F5EC',
  warn: '#B45309', warnBg: '#FEF3E2',
  bad: '#C0392B', badBg: '#FCEBEA',
  soft: '#F7F8FA',
};
export const R = { s: 8, m: 12, l: 16 };

export const avisar = (titulo, msg) => Alert.alert(titulo, msg);
export const confirmar = (titulo, msg, onSi, si = 'Sí') => Alert.alert(titulo, msg, [{ text: 'No', style: 'cancel' }, { text: si, onPress: onSi }]);

// Los emojis que ya usan las pantallas se traducen a Ionicons: así el rediseño
// no obliga a editar cada pantalla y, si aparece un emoji nuevo, se dibuja igual.
const ICONO = {
  '📷': 'camera-outline', '🧮': 'calculator-outline', '🧾': 'receipt-outline', '💰': 'cash-outline',
  '👥': 'people-outline', '📄': 'document-text-outline', '🛠️': 'construct-outline', '🛠': 'construct-outline',
  '📊': 'stats-chart-outline', '🏠': 'home-outline', '📭': 'file-tray-outline', '⚙️': 'settings-outline',
  '🏢': 'business-outline', '🔔': 'notifications-outline', '🔁': 'repeat-outline', '📁': 'folder-outline',
};
const esNombreIcono = (x) => typeof x === 'string' && /^[a-z][a-z0-9-]*$/.test(x);
/** Dibuja un Ionicon a partir de un nombre o de un emoji conocido. */
export function Icono({ name, size = 22, color = C.text, style }) {
  const n = esNombreIcono(name) ? name : ICONO[name];
  if (!n) return <RNText style={[{ fontSize: size }, style]}>{name}</RNText>;
  return <Ionicons name={n} size={size} color={color} style={style} />;
}

export function Screen({ title, onBack, right, children, scroll = true, sinTuerca }) {
  const Body = scroll ? ScrollView : View;
  const { ir } = useApp();
  return (
    <View style={s.screen}>
      <View style={s.header}>
        {onBack ? (
          <TouchableOpacity onPress={onBack} style={s.back} hitSlop={8} accessibilityLabel="Volver">
            <Ionicons name="chevron-back" size={24} color={C.text} />
          </TouchableOpacity>
        ) : <View style={{ width: 4 }} />}
        <Text style={s.title} numberOfLines={1}>{title}</Text>
        {right ?? null}
        {sinTuerca ? null : (
          <TouchableOpacity onPress={() => ir('Ajustes')} style={s.gear} hitSlop={8} accessibilityLabel="Ajustes">
            <Ionicons name="settings-outline" size={22} color={C.mute} />
          </TouchableOpacity>
        )}
      </View>
      <Body style={{ flex: 1 }} contentContainerStyle={scroll ? { padding: 12, paddingBottom: 60 } : undefined} keyboardShouldPersistTaps="handled">{children}</Body>
    </View>
  );
}

export function BigButton({ icon, label, sub, onPress, color = C.text, badge }) {
  return (
    <TouchableOpacity activeOpacity={0.7} onPress={onPress} style={s.big}>
      <View style={[s.bigIconBox, { backgroundColor: color + '14' }]}><Icono name={icon} size={22} color={color} /></View>
      <View style={{ flex: 1 }}>
        <Text style={s.bigLabel}>{label}</Text>
        {sub ? <Text style={s.bigSub} numberOfLines={2}>{sub}</Text> : null}
      </View>
      {badge ? <View style={s.badge}><Text style={s.badgeTxt}>{badge}</Text></View> : null}
      <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
    </TouchableOpacity>
  );
}

export function Btn({ label, onPress, kind = 'primary', disabled, small, icon }) {
  const bg = kind === 'primary' ? C.text : kind === 'ok' ? C.ok : kind === 'danger' ? C.bad : C.card;
  const fg = kind === 'ghost' ? C.text : '#fff';
  return (
    <TouchableOpacity disabled={disabled} onPress={onPress} activeOpacity={0.8}
      style={[s.btn, small && { paddingVertical: 11 }, { backgroundColor: bg, borderColor: kind === 'ghost' ? C.line : bg, opacity: disabled ? 0.45 : 1 }]}>
      {icon ? <Icono name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <Text style={[s.btnTxt, small && { fontSize: 15 }, { color: fg }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function Card({ children, onPress, tone, accent }) {
  const borde = accent || (tone === 'bad' ? C.bad : tone === 'warn' ? C.warn : tone === 'ok' ? C.ok : null);
  const st = [s.card, borde && { borderLeftColor: borde, borderLeftWidth: 4 }];
  return onPress ? <TouchableOpacity activeOpacity={0.75} onPress={onPress} style={st}>{children}</TouchableOpacity> : <View style={st}>{children}</View>;
}

export const H = ({ children }) => <Text style={s.h}>{children}</Text>;
export const P = ({ children, mute, style }) => <Text style={[s.p, mute && { color: C.mute }, style]}>{children}</Text>;
export const Empty = ({ icon = '📭', text }) => (
  <View style={{ alignItems: 'center', paddingVertical: 44 }}>
    <Icono name={icon} size={38} color={C.mute} />
    <Text style={[s.p, { color: C.mute, textAlign: 'center', marginTop: 8, maxWidth: 300 }]}>{text}</Text>
  </View>
);
export const Loading = ({ text = 'Cargando…' }) => <View style={{ alignItems: 'center', padding: 30 }}><ActivityIndicator size="large" color={C.text} /><Text style={[s.p, { color: C.mute, marginTop: 8 }]}>{text}</Text></View>;

export function Pill({ text, tone = 'mute' }) {
  const m = { ok: [C.okBg, C.ok], warn: [C.warnBg, C.warn], bad: [C.badBg, C.bad], mute: [C.bg, C.mute], info: [C.infoBg, C.info] }[tone];
  return <View style={{ backgroundColor: m[0], borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, alignSelf: 'flex-start' }}><Text style={{ color: m[1], fontSize: 13, fontWeight: '700' }}>{text}</Text></View>;
}

// En Android, un texto que empieza con emoji ("💳 Pagar") a veces pierde el texto
// al re-renderizar (el emoji fuerza otra fuente y el resto queda invisible).
// Se separan en dos <Text> para evitarlo.
function ChipTexto({ label, style }) {
  const m = /^([^A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ¿¡"'(\s]+)\s+(.+)$/.exec(String(label ?? ''));
  if (!m) return <Text style={style}>{label}</Text>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Text style={[style, { color: undefined }]}>{m[1]}</Text>
      <Text style={style}>{` ${m[2]}`}</Text>
    </View>
  );
}

export function Chips({ options, value, onChange, multi, small }) {
  const sel = (v) => (multi ? (value ?? []).includes(v) : value === v);
  const tap = (v) => (multi ? onChange(sel(v) ? value.filter((x) => x !== v) : [...(value ?? []), v]) : onChange(v));
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: small ? 6 : 8, marginBottom: small ? 8 : 12 }}>
      {options.map((o) => (
        <TouchableOpacity key={o.value} onPress={() => tap(o.value)}
          style={[s.chip, small && { paddingHorizontal: 11, paddingVertical: 6 }, sel(o.value) && { backgroundColor: o.color ?? C.text, borderColor: o.color ?? C.text }]}>
          <ChipTexto label={o.label} style={[s.chipTxt, small && { fontSize: 14 }, sel(o.value) && { color: '#fff' }]} />
        </TouchableOpacity>
      ))}
    </View>
  );
}

const MESES_L = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export function MesFiltro({ value, onChange, soloMes }) {
  const hoy = new Date(); const actual = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
  const mover = (d) => { const [y, m] = value.split('-').map(Number); const x = new Date(y, m - 1 + d, 1); onChange(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`); };
  return (
    <View style={{ marginBottom: 10 }}>
      {soloMes ? null : <Chips small options={[{ value: '', label: 'Todos los meses' }, { value: 'mes', label: 'Elegir mes' }]} value={value ? 'mes' : ''} onChange={(v) => onChange(v === 'mes' ? (value || actual) : '')} />}
      {value ? (
        <View style={s.mes}>
          <TouchableOpacity onPress={() => mover(-1)} style={{ padding: 8 }} hitSlop={8}><Ionicons name="chevron-back" size={22} color={C.text} /></TouchableOpacity>
          <Text style={{ fontSize: 18, fontWeight: '800' }}>{MESES_L[Number(value.slice(5, 7)) - 1]} {value.slice(0, 4)}</Text>
          <TouchableOpacity onPress={() => mover(1)} style={{ padding: 8 }} hitSlop={8}><Ionicons name="chevron-forward" size={22} color={C.text} /></TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

export function Field({ label, value, onChangeText, keyboardType, placeholder, multiline, hint, editable = true, secureTextEntry = false }) {
  const [verClave, setVerClave] = useState(false);   // ojito para revisar lo que se escribió
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={s.label}>{label}</Text>
      <View>
        <TextInput
          style={[s.input, multiline && { height: 90, textAlignVertical: 'top' }, !editable && { backgroundColor: C.bg, color: C.mute }, secureTextEntry && { paddingRight: 52 }]}
          value={value == null ? '' : String(value)} onChangeText={onChangeText} keyboardType={keyboardType}
          placeholder={placeholder} placeholderTextColor="#9CA3AF" multiline={multiline} editable={editable}
          secureTextEntry={secureTextEntry && !verClave}
          autoCapitalize={secureTextEntry || keyboardType === 'email-address' ? 'none' : 'sentences'} />
        {secureTextEntry ? (
          <TouchableOpacity
            onPress={() => setVerClave((v) => !v)}
            style={{ position: 'absolute', right: 4, top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 12 }}
            accessibilityRole="button"
            accessibilityLabel={verClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
            <Text style={{ fontSize: 19 }}>{verClave ? '🙈' : '👁️'}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Sheet({ visible, title, onClose, children, footer }) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.overlay}>
        <View style={s.sheet}>
          <View style={s.sheetHead}>
            <Text style={[s.title, { fontSize: 19 }]} numberOfLines={1}>{title}</Text>
            <TouchableOpacity onPress={onClose} style={s.x} hitSlop={8}><Ionicons name="close" size={20} color={C.mute} /></TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {footer ? <View style={s.sheetFoot}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Barra inferior de pestañas, igual que en Genko. */
export function TabBar({ actual, onIr, tabs }) {
  return (
    <View style={s.tabbar}>
      {tabs.map((t) => {
        const on = t.key === actual;
        return (
          <TouchableOpacity key={t.key} onPress={() => onIr(t)} activeOpacity={0.7} style={s.tab} accessibilityLabel={t.label}>
            <View>
              <Ionicons name={on ? t.icon.replace('-outline', '') : t.icon} size={23} color={on ? C.text : '#6B7280'} />
              {t.badge ? <View style={s.tabBadge}><Text style={s.tabBadgeTxt}>{t.badge > 99 ? '99+' : t.badge}</Text></View> : null}
            </View>
            <Text style={[s.tabTxt, { color: on ? C.text : '#6B7280' }]} numberOfLines={1}>{t.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  header: { backgroundColor: C.card, paddingTop: Platform.OS === 'android' ? 38 : 54, paddingBottom: 12, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 4, borderBottomWidth: 1, borderBottomColor: C.line },
  back: { padding: 4 },
  gear: { padding: 6 },
  title: { color: C.text, fontSize: 20, fontWeight: '800', flex: 1, letterSpacing: -0.2 },
  big: { flexDirection: 'row', alignItems: 'center', borderRadius: R.m, padding: 12, marginBottom: 8, gap: 12, backgroundColor: C.card, borderWidth: 1, borderColor: C.line },
  bigIconBox: { width: 44, height: 44, borderRadius: R.s, alignItems: 'center', justifyContent: 'center' },
  bigLabel: { color: C.text, fontSize: 16, fontWeight: '700', letterSpacing: -0.1 },
  bigSub: { color: C.mute, fontSize: 13, marginTop: 1 },
  badge: { minWidth: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7, backgroundColor: C.bad },
  badgeTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },
  btn: { flexDirection: 'row', gap: 8, borderRadius: R.m, borderWidth: 1, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  btnTxt: { fontSize: 16, fontWeight: '700', letterSpacing: -0.1 },
  card: { backgroundColor: C.card, borderRadius: R.m, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.line },
  h: { fontSize: 13, fontWeight: '700', color: C.mute, marginTop: 14, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.6 },
  p: { fontSize: 15, color: C.text },
  label: { fontSize: 13, fontWeight: '700', color: C.mute, marginBottom: 5 },
  input: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: R.s, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, color: C.text },
  hint: { fontSize: 12, color: C.mute, marginTop: 4 },
  chip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.card, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipTxt: { fontSize: 14, fontWeight: '600', color: C.text },
  mes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: R.m, paddingHorizontal: 4 },
  overlay: { flex: 1, backgroundColor: 'rgba(15,17,21,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '94%', minHeight: '55%' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: C.card, borderBottomWidth: 1, borderBottomColor: C.line, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  sheetFoot: { padding: 12, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.card },
  x: { padding: 7, backgroundColor: C.bg, borderRadius: 999 },
  tabbar: { flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 7, paddingBottom: Platform.OS === 'ios' ? 24 : 9 },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  tabTxt: { fontSize: 11, fontWeight: '600' },
  tabBadge: { position: 'absolute', top: -5, right: -11, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: C.bad, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  tabBadgeTxt: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
