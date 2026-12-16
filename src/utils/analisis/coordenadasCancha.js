import { referenciaVerificada } from '../orientacionAnalisis'
import { ZONAS } from './constantesAnalisis'

// Coordenadas y colores de la cancha de Análisis (antes vivían en AnalisisSection.jsx).
export function obtenerCoordenadas(posicion) {
  if (!posicion || typeof posicion !== 'string') return null

  const [xStr, yStr] = posicion.split(',')
  const x = Number(xStr)
  const y = Number(yStr)

  if (!Number.isFinite(x) || !Number.isFinite(y)) return null

  return {
    x: Math.max(0, Math.min(100, x)),
    y: Math.max(0, Math.min(100, y)),
  }
}

export function direccionOpuesta(direccion) {
  return direccion === 'derecha' ? 'izquierda' : 'derecha'
}


export function coordenadasEvento(evento) {
  const tieneX = evento?.coordenada_x !== null && evento?.coordenada_x !== undefined && evento?.coordenada_x !== ''
  const tieneY = evento?.coordenada_y !== null && evento?.coordenada_y !== undefined && evento?.coordenada_y !== ''
  const x = Number(evento?.coordenada_x)
  const y = Number(evento?.coordenada_y)

  if (tieneX && tieneY && Number.isFinite(x) && Number.isFinite(y)) {
    return { x: Math.max(0, Math.min(100, x)), y: Math.max(0, Math.min(100, y)), exacta: true }
  }

  // Los eventos antiguos se muestran en el centro aproximado de su zona,
  // sin modificar ni sobrescribir sus datos históricos.
  const indice = ZONAS.indexOf(evento?.zona)
  if (indice < 0) return null
  const sector = Math.floor(indice / 3) // Defensa, Medio, Ataque
  const carril = indice % 3 // izquierda, centro, derecha
  const invertida = referenciaVerificada(evento) && evento.direccion_captura === 'izquierda'
  return { x: invertida ? 100 - [17, 50, 83][sector] : [17, 50, 83][sector], y: invertida ? 100 - [17, 50, 83][carril] : [17, 50, 83][carril], exacta: false }
}

export function tieneCoordenadasExactas(evento) {
  return evento?.coordenada_x !== null && evento?.coordenada_x !== undefined && evento?.coordenada_x !== '' &&
    evento?.coordenada_y !== null && evento?.coordenada_y !== undefined && evento?.coordenada_y !== '' &&
    Number.isFinite(Number(evento.coordenada_x)) && Number.isFinite(Number(evento.coordenada_y))
}


export function colorTipo(tipo) {
  if (['Gol', 'Remate', 'Centro'].includes(tipo)) return '#F2C230'
  if (['Pase correcto', 'Recuperación', 'Atajada', 'Falta recibida'].includes(tipo)) return '#4ADE80'
  if (['Pérdida', 'Pase incorrecto', 'Falta cometida'].includes(tipo)) return '#F87171'
  return '#60A5FA'
}
