import React, { useState } from 'react';
import { View, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { Btn, Field, C, Text, avisar } from '../ui';
import { iniciarSesion, supabase } from '../api';

/**
 * Pantalla de ingreso de la app.
 *
 * Existe desde que se cerró el acceso anónimo en Supabase (SQL 47): antes la
 * app hablaba con la base usando solo la clave pública, lo que significaba que
 * cualquiera con esa clave podía leer cobranzas y contratos.
 */
export default function Login() {
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [cargando, setCargando] = useState(false);

  const entrar = async () => {
    if (!email.trim() || !clave) return avisar('Faltan datos', 'Escribe tu correo y tu contraseña.');
    setCargando(true);
    try {
      await iniciarSesion(email, clave);     // App.js escucha el cambio de sesión y entra solo
    } catch (e) {
      // Una contraseña errada es un caso esperado, no una falla del programa:
      // con console.error, Expo Go levanta su aviso rojo y se queda pegado
      // encima de la app aunque ya hayas entrado. console.warn no lo hace.
      const esClaveMala = /invalid/i.test(e?.message ?? '');
      esClaveMala ? console.warn('Login rechazado') : console.error(e);
      // Supabase responde igual para correo inexistente y clave errada: no delata qué correos existen.
      avisar('No se pudo ingresar', esClaveMala ? 'Correo o contraseña incorrectos.' : 'Revisa tu conexión e intenta de nuevo.');
      setCargando(false);
    }
  };

  const recuperar = async () => {
    if (!email.trim()) return avisar('Falta el correo', 'Escribe tu correo para enviarte el enlace.');
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
      if (error) throw error;
      avisar('Revisa tu correo', 'Te enviamos un enlace para crear una contraseña nueva.');
    } catch (e) { console.error(e); avisar('No se pudo enviar', 'Intenta de nuevo en un momento.'); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', marginBottom: 28 }}>
          <View style={{ width: 64, height: 64, borderRadius: 18, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
            <Text style={{ color: '#fff', fontSize: 26, fontWeight: '800' }}>GI</Text>
          </View>
          <Text style={{ fontSize: 22, fontWeight: '800', color: C.text }}>Gestión Inmobiliaria</Text>
          <Text style={{ fontSize: 15, color: C.mute, marginTop: 4 }}>Ingresa para continuar</Text>
        </View>

        <View style={{ backgroundColor: C.card, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: C.line }}>
          <Field label="Correo" value={email} onChangeText={setEmail} keyboardType="email-address" placeholder="tucorreo@ejemplo.com" editable={!cargando} />
          <Field label="Contraseña" value={clave} onChangeText={setClave} placeholder="••••••••" secureTextEntry editable={!cargando} />
          <Btn label={cargando ? 'Ingresando…' : 'Ingresar'} onPress={entrar} disabled={cargando} />
          <Btn kind="ghost" small label="Olvidé mi contraseña" onPress={recuperar} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
