// Formación por líneas: dos líneas punteadas dividen la cancha en Defensa / Mediocampo / Ataque y, según cuántas
// jugadoras hay en cada franja, se arma el nombre solo (4-3-3, 3-5-2, 4-5-1…). La arquera queda aparte.
// Coordenadas: y de 0 (arco rival) a 100 (arco propio), igual que data/formaciones.js. Lo usa components/ConvocarPartido.jsx.

export const Y_ARQUERA = 86 // de acá para abajo (hacia el arco propio) es la arquera
export const LINEAS_INICIALES = { defensa: 60, ataque: 33 }
export const SEPARACION_MINIMA = 10 // las dos líneas no se pueden juntar más que esto

// Deja cada línea justo en el medio del hueco entre la fila de defensoras y la siguiente, y entre la última de
// mediocampo y la de ataque, para que nadie quede pegado a la raya. `slots` son los puestos ({ y }) de una formación.
export function centrarLineas(slots = []) {
  const filas = [...new Set(slots.filter((s) => s.y < Y_ARQUERA).map((s) => s.y))].sort((a, b) => b - a)
  if (filas.length < 3) return { ...LINEAS_INICIALES }
  return {
    defensa: (filas[0] + filas[1]) / 2,
    ataque: (filas[filas.length - 1] + filas[filas.length - 2]) / 2,
  }
}

// Una jugadora justo sobre la línea cuenta para la franja de abajo (la más defensiva).
export function zonaDe(y, lineas) {
  if (y >= Y_ARQUERA) return 'arquera'
  if (y >= lineas.defensa) return 'defensa'
  if (y >= lineas.ataque) return 'medio'
  return 'ataque'
}

export function contarZonas(posiciones = {}, lineas = LINEAS_INICIALES) {
  const cuenta = { arquera: 0, defensa: 0, medio: 0, ataque: 0 }
  for (const p of Object.values(posiciones)) cuenta[zonaDe(p.y, lineas)] += 1
  return cuenta
}

// «4-3-3»; vacío si todavía hay muy pocas jugadoras de campo para hablar de una formación.
export function nombreFormacion(posiciones = {}, lineas = LINEAS_INICIALES) {
  const c = contarZonas(posiciones, lineas)
  if (c.defensa + c.medio + c.ataque < 3) return ''
  return `${c.defensa}-${c.medio}-${c.ataque}`
}

// Etiquetas de puesto según cuántas hay en la franja, de izquierda a derecha.
const CODIGOS = {
  defensa: { 1: ['CC'], 2: ['CI', 'CD'], 3: ['CI', 'CC', 'CD'], 4: ['LI', 'CI', 'CD', 'LD'], 5: ['LI', 'CI', 'CC', 'CD', 'LD'] },
  medio: { 1: ['VC'], 2: ['VI', 'VD'], 3: ['VI', 'VC', 'VD'], 4: ['VI', 'V1', 'V2', 'VD'], 5: ['VI', 'V1', 'VC', 'V2', 'VD'] },
  ataque: { 1: ['DC'], 2: ['DI', 'DD'], 3: ['EI', 'DC', 'ED'], 4: ['EI', 'DI', 'DD', 'ED'], 5: ['EI', 'DI', 'DC', 'DD', 'ED'] },
}

// jugadorId -> código de puesto (ARQ, LI, CI, VC, EI, DC…) según dónde está parada hoy.
export function codigosPorJugadora(posiciones = {}, lineas = LINEAS_INICIALES) {
  const grupos = { defensa: [], medio: [], ataque: [] }
  const codigos = {}
  for (const [id, p] of Object.entries(posiciones)) {
    const zona = zonaDe(p.y, lineas)
    if (zona === 'arquera') codigos[id] = 'ARQ'
    else grupos[zona].push([id, p.x])
  }
  for (const zona of Object.keys(grupos)) {
    const lista = grupos[zona].sort((a, b) => a[1] - b[1])
    const tabla = CODIGOS[zona][lista.length]
    lista.forEach(([id], i) => { codigos[id] = tabla ? tabla[i] : String(i + 1) })
  }
  return codigos
}

// Mueve una línea sin dejar que se crucen ni que se pegue a los bordes.
export function moverLinea(cual, y, lineas) {
  const dentro = (v, min, max) => Math.min(max, Math.max(min, v))
  if (cual === 'defensa') return { ...lineas, defensa: dentro(y, lineas.ataque + SEPARACION_MINIMA, Y_ARQUERA - 4) }
  return { ...lineas, ataque: dentro(y, 6, lineas.defensa - SEPARACION_MINIMA) }
}
