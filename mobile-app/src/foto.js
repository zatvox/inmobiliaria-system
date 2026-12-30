import React, { useState } from 'react';
import { View, Image, TouchableOpacity, Modal } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { base64DesdeUri } from './leer-uri';
import { Btn, avisar, C, s, Text } from './ui';

const MAX_MB = 15;

/**
 * Lee el archivo elegido y lo devuelve listo para subir.
 *
 * `expo-file-system` (API nueva y antigua) solo permite leer dentro de la carpeta
 * asignada al proyecto. En Expo Go esa carpeta es .../ExperienceData/<proyecto>/,
 * pero DocumentPicker deja su copia en la caché COMPARTIDA de Expo Go
 * (host.exp.exponent/cache/DocumentPicker/), que queda fuera. De ahí los dos
 * errores que da según la API: "Missing 'READ' permission" e "isn't readable".
 * No es un permiso de Android y no depende de dónde venga el archivo.
 *
 * `fetch` no consulta esa capa: lee la URI por el stack nativo y funciona igual
 * con file:// y content://, en Expo Go y en una build propia. Por eso es el
 * camino principal y expo-file-system queda solo como atajo cuando sí está
 * permitido (ahí evita cargar el archivo entero en memoria como base64).
 */
async function leerArchivo(a) {
  if (String(a.uri || '').startsWith('file://')) {
    try { return { bytes: await new File(a.uri).bytes() }; } catch { /* esperado en Expo Go: sigue por fetch */ }
  }
  return { base64: await base64DesdeUri(a.uri) };
}

const esImagen = (a) => (a?.mimeType || '').startsWith('image/') || /\.(jpe?g|png|webp|gif|heic)$/i.test(a?.name || a?.uri || '');

// ADJUNTAR (patrón genérico): 1 solo botón → opciones "Cámara" o "Archivos" (PDF, imágenes, Word, Excel…).
// value = { uri, name, mimeType, base64? | bytes? } | null   (lo recibe subirFoto en api.js)
export default function FotoPicker({ value, onChange, label = 'Adjunto (opcional)' }) {
  const [abierto, setAbierto] = useState(false);
  const [leyendo, setLeyendo] = useState(false);

  const camara = async () => {
    setAbierto(false);
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) return avisar('Permiso', 'Activa el permiso de cámara para tomar la foto.');
    const r = await ImagePicker.launchCameraAsync({ quality: 0.5, base64: true, allowsEditing: false });
    if (!r.canceled) { const a = r.assets[0]; onChange({ uri: a.uri, name: a.fileName || 'foto.jpg', mimeType: a.mimeType || 'image/jpeg', base64: a.base64 }); }
  };
  const archivos = async () => {
    setAbierto(false);
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
      if (r.canceled) return;
      const a = r.assets[0];
      if (a.size && a.size > MAX_MB * 1024 * 1024) return avisar('Archivo muy pesado', `El máximo es ${MAX_MB} MB.`);
      setLeyendo(true);
      const leido = await leerArchivo(a);
      onChange({ uri: a.uri, name: a.name, mimeType: a.mimeType || 'application/octet-stream', ...leido });
    } catch (e) { console.error(e); avisar('No se pudo leer el archivo', e?.message ?? 'Intenta de nuevo o elige otro archivo.'); } finally { setLeyendo(false); }
  };

  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ fontSize: 17, fontWeight: '700', color: C.text, marginBottom: 6 }}>{label}</Text>
      {value ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3F4F6', borderRadius: 12, padding: 8, marginBottom: 8 }}>
          {esImagen(value) ? <Image source={{ uri: value.uri }} style={{ width: 64, height: 64, borderRadius: 8 }} resizeMode="cover" /> : <View style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: '#E5E7EB', alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 30 }}>📄</Text></View>}
          <Text style={{ flex: 1, marginHorizontal: 10, fontSize: 15 }} numberOfLines={2}>{value.name || 'Archivo adjunto'}</Text>
          <TouchableOpacity onPress={() => onChange(null)} style={{ padding: 10 }}><Text style={{ fontSize: 20, color: C.mute }}>✕</Text></TouchableOpacity>
        </View>
      ) : null}
      <Btn kind="ghost" small label={leyendo ? 'Leyendo archivo…' : value ? '📎 Cambiar adjunto' : '📎 Adjuntar'} onPress={() => setAbierto(true)} />

      <Modal visible={abierto} transparent animationType="fade" onRequestClose={() => setAbierto(false)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setAbierto(false)} style={s.overlay}>
          <TouchableOpacity activeOpacity={1} style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 28 }}>
            <Text style={{ fontSize: 20, fontWeight: '800', marginBottom: 12 }}>Adjuntar</Text>
            <Btn label="📷 Cámara" onPress={camara} />
            <Btn kind="ghost" label="📁 Archivos (PDF, imagen…)" onPress={archivos} />
            <Btn kind="ghost" small label="Cancelar" onPress={() => setAbierto(false)} />
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}
