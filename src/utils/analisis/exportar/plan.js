// Exportar a MP4 (etapa 6, docs/analisis-etapa6.md §Parte A): el plan de cuadros. Lógica pura.
// Para cada cuadro del MP4 dice qué momento del clip (tiempo de YouTube) va y con qué estado de animación: tramo
// normal, cámara lenta (avanza menos por cuadro) o pausa (el mismo cuadro repetido, con la animación de los dibujos
// siguiendo). También arma los tramos de sonido (solo a velocidad normal).
import { lentoEn } from '../dibujos/lentos.js'

export const FPS = 30
export const DURACION_PLACA = 2.5

const redondear = (t) => Math.round(t * 1e6) / 1e6

// Cuadros de un clip. clip: { inicio, fin, dibujo? (con pausas y lentos) }. Devuelve
// { cuadros: [{ t, pausa: null | { t, transcurrido }, lento: null | velocidad }], sonido: [{ desde, hasta, salida }] }
// donde salida es el segundo del clip exportado (desde 0) en que empieza ese tramo de sonido.
export function cuadrosDeClip(clip, { fps = FPS, conPausas = true, conLentos = true } = {}) {
  const inicio = Number(clip.inicio), fin = Number(clip.fin)
  const pausas = conPausas ? (clip.dibujo?.pausas || []).filter((p) => p.t >= inicio && p.t < fin).sort((a, b) => a.t - b.t) : []
  const lentos = conLentos ? clip.dibujo?.lentos || [] : []
  const cuadros = []
  const sonido = []
  let tramo = null // tramo de sonido en curso: { desde, salida }
  const cerrarTramo = (hasta) => {
    if (tramo && hasta - tramo.desde > 1e-6) sonido.push({ desde: tramo.desde, hasta: redondear(hasta), salida: tramo.salida })
    tramo = null
  }
  // El tiempo se cuenta en pasos enteros de 1/(4·fps) desde una base (así 30 cuadros de 1/30 dan justo 1 s, sin errores
  // de redondeo); al llegar a una pausa, la base pasa a ser el instante de la pausa.
  const PASOS = 4 * fps
  let base = inicio, k = 0
  let t = inicio
  let siguientePausa = 0
  let guardia = 0
  while (t < fin - 1e-9 && guardia++ < 200000) {
    // ¿Hay una pausa en este instante? Se repite el cuadro de la pausa durante su duración.
    const pausa = pausas[siguientePausa]
    if (pausa && pausa.t <= t + 1e-9) {
      cerrarTramo(pausa.t)
      const n = Math.max(1, Math.round(pausa.duracion * fps))
      for (let k = 0; k < n; k++) cuadros.push({ t: pausa.t, pausa: { t: pausa.t, transcurrido: redondear(k / fps) }, lento: null })
      siguientePausa++
      continue
    }
    const lento = lentoEn(lentos, t)
    if (lento) cerrarTramo(t)
    else if (!tramo) tramo = { desde: redondear(t), salida: redondear(cuadros.length / fps) }
    cuadros.push({ t: redondear(t), pausa: null, lento: lento ? lento.velocidad : null })
    k += Math.round((lento ? lento.velocidad : 1) * 4)
    t = base + k / PASOS
    // No saltear una pausa: si cae en el medio del paso, el próximo cuadro es el de la pausa.
    if (pausa && pausa.t < t - 1e-9) { base = pausa.t; k = 0; t = pausa.t }
  }
  cerrarTramo(Math.min(t, fin))
  return { cuadros, sonido }
}

// Plan de toda la exportación. clips: [{ inicio, fin, dibujo?, ... }]. opciones: { placa, fps, dibujos (si false, sin
// pausas ni cámara lenta ni dibujos) }. Devuelve { fps, total, duracion, placa (cuadros), clips: [{ desde (primer
// cuadro del MP4), cuadros, sonido (con salida en segundos del MP4) }] }.
export function planExportacion(clips, { placa = true, fps = FPS, dibujos = true } = {}) {
  const cuadrosPlaca = placa ? Math.round(DURACION_PLACA * fps) : 0
  let desde = cuadrosPlaca
  const salida = []
  for (const clip of clips || []) {
    const r = cuadrosDeClip(clip, { fps, conPausas: dibujos, conLentos: dibujos })
    salida.push({ desde, cuadros: r.cuadros, sonido: r.sonido.map((s) => ({ ...s, salida: redondear(desde / fps + s.salida) })) })
    desde += r.cuadros.length
  }
  return { fps, total: desde, duracion: redondear(desde / fps), placa: cuadrosPlaca, clips: salida }
}

// Tiempo restante estimado (segundos) con lo que se hizo hasta ahora.
export function tiempoRestante(hechos, total, segundosPasados) {
  if (!hechos || hechos >= total || segundosPasados <= 0) return hechos >= total ? 0 : null
  return Math.round((segundosPasados / hechos) * (total - hechos))
}

export function textoRestante(segundos) {
  if (segundos === null || segundos === undefined) return 'calculando…'
  if (segundos < 60) return `${Math.max(1, segundos)} s`
  const m = Math.floor(segundos / 60), s = segundos % 60
  return `${m} min ${String(s).padStart(2, '0')} s`
}

// ---------- Desfase entre el archivo del partido y YouTube ----------
// tiempo en el archivo = tiempo en YouTube + desfase. Se guarda en este navegador por partido y por archivo.
export const CLAVE_DESFASE = 'analisis_exportar_desfase_v1'
export const claveDesfase = (partidoId, archivo) => `${partidoId}|${archivo?.name || ''}|${archivo?.size || 0}`

export function moverDesfase(desfase, delta) {
  return Math.round((Number(desfase) + Number(delta)) * 10) / 10
}

export function leerDesfases(almacen = typeof window === 'undefined' ? null : window.localStorage) {
  try { const d = JSON.parse(almacen?.getItem(CLAVE_DESFASE) || '{}'); return d && typeof d === 'object' && !Array.isArray(d) ? d : {} } catch { return {} }
}

export function guardarDesfase(partidoId, archivo, desfase, almacen = typeof window === 'undefined' ? null : window.localStorage) {
  const todos = leerDesfases(almacen)
  delete todos[claveDesfase(partidoId, archivo)]
  todos[claveDesfase(partidoId, archivo)] = Math.round(Number(desfase) * 10) / 10
  // Se guardan como mucho los 50 últimos.
  const claves = Object.keys(todos)
  for (const c of claves.slice(0, Math.max(0, claves.length - 50))) delete todos[c]
  try { almacen?.setItem(CLAVE_DESFASE, JSON.stringify(todos)) } catch { /* Sin almacenamiento: la próxima vez se vuelve a ajustar. */ }
}

export function desfaseGuardado(partidoId, archivo, almacen = typeof window === 'undefined' ? null : window.localStorage) {
  const v = leerDesfases(almacen)[claveDesfase(partidoId, archivo)]
  return Number.isFinite(v) ? v : 0
}

// Nombre del archivo: «Salidas por abajo (2026-11-28).mp4», sin caracteres que Windows no acepta.
export function nombreArchivo(titulo, fecha = new Date()) {
  const limpio = String(titulo || 'Playlist').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Playlist'
  const dia = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
  return `${limpio} (${dia}).mp4`
}
