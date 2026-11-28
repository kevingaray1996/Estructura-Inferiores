// Compartir playlists con las jugadoras (etapa 6, docs/analisis-etapa6.md §Parte B). Lógica pura: vencimientos (hora
// de Argentina), grupos por posición, qué se manda a la base, textos para la jugadora y la marca de agua.
import { puestoPlantel } from '../../components/plantel/posicionesPlantel.js'

export const ZONA = 'America/Argentina/Buenos_Aires'
export const PLAZOS = Object.freeze([3, 7, 14, 30])
export const PLAZO_POR_DEFECTO = 7
export const MAXIMO_DIAS = 60
export const MAXIMO_MENSAJE = 200
// Grupos del plantel (las mismas equivalencias de posición que la pantalla Plantel).
export const GRUPOS = Object.freeze([
  { id: 'arqueras', nombre: 'Arqueras' }, { id: 'defensoras', nombre: 'Defensoras' },
  { id: 'mediocampistas', nombre: 'Volantes' }, { id: 'delanteras', nombre: 'Delanteras' },
])

const formatoFecha = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' })

// «2026-11-28» en Argentina.
export const fechaArgentina = (ahora = new Date()) => formatoFecha.format(ahora)

export function sumarDias(fecha, dias) {
  const [a, m, d] = fecha.split('-').map(Number)
  const f = new Date(Date.UTC(a, m - 1, d + dias))
  return f.toISOString().slice(0, 10)
}

// Vence al final del día elegido en Argentina (23:59:59; Argentina no cambia de hora). { dias } o { fecha }.
export function venceEn({ dias = null, fecha = null } = {}, ahora = new Date()) {
  const dia = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : sumarDias(fechaArgentina(ahora), Number(dias) || PLAZO_POR_DEFECTO)
  return `${dia}T23:59:59-03:00`
}

// ¿Se puede elegir esa fecha? Desde hoy hasta MAXIMO_DIAS días.
export function fechaValida(fecha, ahora = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return false
  const hoy = fechaArgentina(ahora)
  return fecha >= hoy && fecha <= sumarDias(hoy, MAXIMO_DIAS)
}

const diaSemana = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, weekday: 'long' })
const diaMes = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, day: 'numeric' })
const fechaCorta = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, day: 'numeric', month: 'numeric' })

// «Disponible hasta el viernes 5» (o «hasta hoy» / «hasta mañana»).
export function textoVence(vence, ahora = new Date()) {
  const f = new Date(vence)
  if (Number.isNaN(f.getTime())) return ''
  const dia = fechaArgentina(f), hoy = fechaArgentina(ahora)
  if (dia === hoy) return 'Disponible hasta hoy a la noche'
  if (dia === sumarDias(hoy, 1)) return 'Disponible hasta mañana'
  // Hasta dos semanas alcanza con el día de la semana y el número («viernes 5»); más lejos, con el mes.
  const lejos = dia > sumarDias(hoy, 13)
  return `Disponible hasta el ${diaSemana.format(f)} ${lejos ? fechaCorta.format(f) : diaMes.format(f)}`
}

// Grupos por posición: [{ id, nombre, ids }] (solo los que tienen jugadoras).
export function gruposPosicion(jugadoras) {
  return GRUPOS.map((g) => ({ ...g, ids: (jugadoras || []).filter((j) => puestoPlantel(j.posicion).grupo === g.id).map((j) => j.id) }))
    .filter((g) => g.ids.length)
}

// Agrega o saca a todo un grupo de la selección (si ya estaban todas, las saca).
export function alternarGrupo(elegidas, ids) {
  const set = new Set(elegidas)
  const todas = ids.every((id) => set.has(id))
  for (const id of ids) { if (todas) set.delete(id); else set.add(id) }
  return [...set]
}

// Clips de la playlist (ya preparados para reproducir) → lo que recibe analisis_compartir_playlist.
// Los que no tienen video de YouTube o no son de la playlist guardada quedan afuera (faltan).
export function clipsParaCompartir(clips) {
  const salida = [], faltan = []
  for (const c of clips || []) {
    if (!c.filaId || !/^[A-Za-z0-9_-]{11}$/.test(c.videoId || '') || !(Number(c.fin) > Number(c.inicio))) { faltan.push(c); continue }
    salida.push({
      id: c.filaId, video_id: c.videoId, inicio: Number(c.inicio), fin: Number(c.fin),
      etiqueta: String(c.etiqueta || '').slice(0, 60), partido: String(c.partido || '').slice(0, 120), minuto: String(c.minuto || '').slice(0, 20),
    })
  }
  return { clips: salida, faltan }
}

// Mensaje claro para cada error de la base.
export function mensajeError(error) {
  const t = String(error?.message || error || '')
  if (/sin_permiso/.test(t)) return 'Solo coordinación puede compartir videos con las jugadoras.'
  if (/jugadoras_invalidas/.test(t)) return 'Elegí al menos una jugadora del plantel de esta categoría.'
  if (/vencimiento_invalido/.test(t)) return `Elegí un vencimiento entre mañana y ${MAXIMO_DIAS} días.`
  if (/mensaje_invalido/.test(t)) return `El mensaje puede tener hasta ${MAXIMO_MENSAJE} letras.`
  if (/clips_invalidos/.test(t)) return 'Algún clip de la playlist no se puede compartir (falta el video de YouTube). Revisá la playlist.'
  if (/playlist_invalida/.test(t)) return 'La playlist ya no existe. Recargá la página.'
  return 'No se pudo compartir. Revisá la conexión y probá de nuevo.'
}

// Seguimiento de una jugadora: { vio, porcentaje, texto }.
export function estadoJugadora(j, total) {
  const vistos = Number(j.vistos) || 0
  const porcentaje = total ? Math.round((Math.min(vistos, total) / total) * 100) : 0
  return { vio: vistos > 0, porcentaje, texto: vistos ? `${porcentaje} % (${vistos} de ${total})` : 'No la vio' }
}

// Marca de agua: lugares por donde va pasando (en % del video) cada CAMBIO_MARCA segundos.
export const CAMBIO_MARCA = 7
export const LUGARES_MARCA = Object.freeze([
  { x: 6, y: 10 }, { x: 58, y: 72 }, { x: 52, y: 14 }, { x: 8, y: 66 }, { x: 30, y: 40 }, { x: 62, y: 42 },
])
export const lugarMarca = (segundos) => LUGARES_MARCA[Math.floor(Math.max(0, segundos) / CAMBIO_MARCA) % LUGARES_MARCA.length]
