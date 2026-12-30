// leer-uri.js — convierte cualquier URI (file://, content://, https://) a base64.
//
// `expo-file-system` solo permite leer dentro de la carpeta asignada al proyecto.
// En Expo Go esa carpeta es .../ExperienceData/<proyecto>/, así que un archivo
// dejado por DocumentPicker en la caché compartida de Expo Go queda fuera y se
// rechaza con "Missing 'READ' permission" o "isn't readable" según la API.
// XMLHttpRequest no consulta esa capa: va por el stack nativo y lee igual un
// archivo local que una URL firmada, en Expo Go y en una build propia.
export function base64DesdeUri(uri) {
  return new Promise((ok, fallar) => {
    const req = new XMLHttpRequest();
    req.open('GET', uri, true);
    req.responseType = 'blob';
    req.onerror = () => fallar(new Error('No se pudo abrir el archivo.'));
    req.onload = () => {
      if (req.status && (req.status < 200 || req.status >= 300)) return fallar(new Error(`El servidor respondió ${req.status}.`));
      if (!req.response) return fallar(new Error('El archivo llegó vacío.'));
      const lector = new FileReader();
      lector.onerror = () => fallar(lector.error ?? new Error('No se pudo leer el archivo.'));
      lector.onload = () => {
        const txt = String(lector.result);
        const coma = txt.indexOf(',');                // llega como data:<mime>;base64,<contenido>
        coma < 0 ? fallar(new Error('El archivo no se pudo convertir.')) : ok(txt.slice(coma + 1));
      };
      lector.readAsDataURL(req.response);
    };
    req.send();
  });
}
