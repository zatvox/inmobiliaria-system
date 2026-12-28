/**
 * calce.js — Cruza interesados con secciones disponibles.
 *
 * Es la misma pregunta vista desde los dos lados: "¿a quién le sirve este
 * inmueble?" y "¿qué inmueble le sirve a este interesado?". Por eso vive aparte
 * y lo usan tanto Interesados como Inmuebles.
 */
import { supabase } from './supabase-client.js';

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/** Tolerancia sobre el presupuesto: nadie descarta un inmueble por S/ 50. */
const MARGEN = 1.12;

/** Distritos que declaró el interesado, en cualquiera de los tres formatos que han existido. */
export function distritosDe(i) {
  if (Array.isArray(i.distritos) && i.distritos.length) return i.distritos;
  if (i.distrito) return [i.distrito];
  return i.zona_preferida ? [i.zona_preferida] : [];
}

/**
 * ¿Le sirve esta sección a este interesado?
 * Devuelve el motivo del calce o null. El motivo importa: saber POR QUÉ calza
 * es lo que permite escribirle algo con sentido en vez de un mensaje genérico.
 */
export function calza(seccion, interesado) {
  const distrito = norm(seccion.propiedades?.distrito ?? seccion.distrito);
  const suyos = distritosDe(interesado).map(norm);
  if (!distrito || !suyos.length) return null;
  if (!suyos.some((d) => d === distrito || d.includes(distrito) || distrito.includes(d))) return null;

  const precio = Number(seccion.precio_alquiler_referencial) || 0;
  const tope = Number(interesado.presupuesto_max) || 0;
  if (precio && tope && precio > tope * MARGEN) return null;

  const notas = [];
  if (precio && tope && precio <= tope) notas.push('dentro de presupuesto');
  else if (precio && tope) notas.push('un poco sobre presupuesto');
  if (interesado.mascotas) notas.push('tiene mascotas');
  if (interesado.fecha_mudanza) notas.push(`se muda el ${String(interesado.fecha_mudanza).slice(8, 10)}/${String(interesado.fecha_mudanza).slice(5, 7)}`);
  return { distrito: seccion.propiedades?.distrito ?? seccion.distrito, notas };
}

/**
 * Secciones con su distrito, que es lo que el calce necesita.
 *
 * `todas: true` trae también las ocupadas. La alerta del tablero solo mira las
 * libres, pero al anotar una oportunidad sí hacen falta: un interesado puede
 * estar esperando que se desocupe un inmueble concreto, y hoy eso no se podía
 * registrar en ningún lado.
 */
export async function seccionesParaCalce({ todas = false } = {}) {
  const libres = ['disponible', 'en_alquiler'];
  let q = supabase
    .from('secciones')
    .select('id, nombre, tipo_seccion, estado, precio_alquiler_referencial, area_m2, habitaciones, propiedad_id, propiedades(nombre_referencial, distrito)')
    .order('nombre');
  q = todas ? q.neq('estado', 'inactivo') : q.in('estado', libres);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export const estaLibre = (s) => ['disponible', 'en_alquiler'].includes(s.estado);

/** Interesados todavía en juego: los cerrados y descartados ya no cuentan. */
export async function interesadosActivos() {
  const { data, error } = await supabase
    .from('interesados')
    .select('*')
    .not('estado', 'in', '("descartado","cerrado")')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Para una sección: qué interesados le calzan. */
export const interesadosQueCalzan = (seccion, interesados) =>
  interesados.map((i) => ({ interesado: i, motivo: calza(seccion, i) })).filter((x) => x.motivo);

/** Para un interesado: qué secciones le calzan. */
export const seccionesQueCalzan = (interesado, secciones) =>
  secciones.map((s) => ({ seccion: s, motivo: calza(s, interesado) })).filter((x) => x.motivo);
