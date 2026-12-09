// Lógica pura de la pantalla de Asistencia (la usa components/AsistenciaSection.jsx).
//
// Dos ideas distintas, que no hay que mezclar:
// - «No disponible» (estado de la jugadora en el plantel): dejó de venir. No se pasa lista; se muestra aparte, con el motivo.
// - «Lesionada» (estado o disponibilidad «No entrena»): sigue viniendo al club. Se pasa lista, ya marcada como lesionada.

// Lo que se elige desde «Otra» (los valores son los mismos que ya acepta la tabla asistencias).
export const OTROS_ESTADOS = [
  { valor: 'tarde', label: 'Llegó tarde' },
  { valor: 'lesionado', label: 'Lesionada' },
  { valor: 'enfermo', label: 'Enferma' },
]

export const esNoDisponible = (j) => j?.estado === 'no_disponible'

// Separa el plantel: a quiénes se les pasa lista y quiénes quedan en «No disponibles».
export function separarPlantel(jugadores = []) {
  const activas = []
  const noDisponibles = []
  for (const j of jugadores) (esNoDisponible(j) ? noDisponibles : activas).push(j)
  return { activas, noDisponibles }
}

// Con qué estado arranca una jugadora si todavía no hay asistencia guardada ese día.
export function estadoInicial(jugadora, disponibilidad) {
  if (jugadora?.estado === 'lesionado') return 'lesionado'
  if (disponibilidad?.nivel === 'no_entrena') return 'lesionado'
  return 'presente'
}

// Etiqueta corta para la fila: «Lesionada», «Entrena con límites», etc. Null si no hace falta mostrar nada.
export function etiquetaFila(jugadora, disponibilidad, formatoFecha = (f) => f) {
  if (jugadora?.estado === 'suspendido') return { texto: 'Suspendida', tono: 'peligro' }
  if (disponibilidad && disponibilidad.nivel && disponibilidad.nivel !== 'normal') {
    const tono = disponibilidad.nivel === 'no_entrena' ? 'peligro' : 'aviso'
    const nombres = { limitada: 'Entrena con límites', aparte: 'Trabajo aparte', no_entrena: 'No entrena' }
    const vuelta = disponibilidad.vuelta_estimada ? ` · vuelve ~${formatoFecha(disponibilidad.vuelta_estimada)}` : ''
    return { texto: `${nombres[disponibilidad.nivel] || 'Con restricciones'}${vuelta}`, tono }
  }
  if (jugadora?.estado === 'lesionado') return { texto: 'Lesionada', tono: 'peligro' }
  return null
}

// Estado de cada jugadora al abrir: lo guardado manda; si no hay, el inicial.
export function armarMapaInicial(activas, guardadas = {}, disponibilidades = {}) {
  const mapa = {}
  for (const j of activas) mapa[j.id] = guardadas[j.id] || estadoInicial(j, disponibilidades[j.id])
  return mapa
}

// Cuántas hay de cada estado (solo entre las que se pasa lista).
export function contarEstados(activas, mapa) {
  const cuenta = { presente: 0, tarde: 0, ausente: 0, lesionado: 0, enfermo: 0, sinMarcar: 0 }
  for (const j of activas) {
    const e = mapa[j.id]
    if (e && e in cuenta) cuenta[e] += 1
    else cuenta.sinMarcar += 1
  }
  return cuenta
}

// Qué estado resulta de deslizar la fila: a la derecha presente, a la izquierda ausente; poco recorrido = nada.
export function estadoPorDeslizar(desplazamiento, umbral = 70) {
  if (desplazamiento > umbral) return 'presente'
  if (desplazamiento < -umbral) return 'ausente'
  return null
}
