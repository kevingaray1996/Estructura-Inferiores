// Qué muestran los PDF de plantel, citación, estadísticas de la temporada y asistencia (etapa 2 de
// docs/pdf-estilo.md), separado del dibujo para poder probarlo. Lógica pura, sin base de datos.
import { asistenciaSobreSesiones } from '../asistencia.js'
import { formatoNumero } from './estilo.js'

const nombre = (j) => [j?.apellido, j?.nombre].filter(Boolean).join(', ')
const porApellido = (a, b) => nombre(a).localeCompare(nombre(b), 'es')

// ---------- Plantel ----------
// Grupos por línea, en el mismo orden y con las mismas equivalencias de la pantalla Plantel
// (components/plantel/posicionesPlantel.js), repetidas acá para que esta lógica no dependa de componentes.
const POSICIONES = {
  arquero: ['arqueras', 'ARQ'], 'defensor central': ['defensoras', 'DFC'], 'lateral derecho': ['defensoras', 'LD'],
  'lateral izquierdo': ['defensoras', 'LI'], 'mediocampista central': ['mediocampistas', 'MC'],
  'volante ofensivo': ['mediocampistas', 'VO'], 'extremo derecho': ['mediocampistas', 'ED'],
  'extremo izquierdo': ['mediocampistas', 'EI'], 'delantero centro': ['delanteras', 'DEL'],
}
export const LINEAS = [['arqueras', 'Arqueras'], ['defensoras', 'Defensoras'], ['mediocampistas', 'Mediocampistas'], ['delanteras', 'Delanteras'], ['sin_posicion', 'Sin posición asignada']]
export function lineaDe(posicion) {
  const p = POSICIONES[String(posicion || '').trim().toLocaleLowerCase('es-AR')]
  return p ? { linea: p[0], abreviatura: p[1] } : { linea: 'sin_posicion', abreviatura: '' }
}
// Estado de la jugadora (los mismos de la pantalla Plantel); sin estado cargado, disponible.
export const ESTADO_JUGADORA = {
  disponible: { texto: 'Disponible', clave: 'bien' },
  lesionado: { texto: 'Lesionada', clave: 'alerta' },
  no_disponible: { texto: 'No disponible', clave: null },
  suspendido: { texto: 'Suspendida', clave: null },
}
export const estadoJugadora = (j) => ESTADO_JUGADORA[j?.estado || 'disponible'] || { texto: String(j.estado), clave: null }

// jugadores: los de la categoría que muestra la pantalla; dorsales: { id: dorsal }; estadisticas: { id: { minutos, goles } }.
export function resumenPlantel(jugadores = [], { dorsales = {}, estadisticas = {} } = {}) {
  const lista = jugadores.filter((j) => j && (j.nombre || j.apellido))
  const dato = (j, campo) => Number(estadisticas[String(j.id)]?.[campo] || 0)
  const dorsalDe = (j) => (dorsales[j.id] === null || dorsales[j.id] === undefined ? null : Number(dorsales[j.id]))
  const ordenLinea = (a, b) => {
    const da = dorsalDe(a), db = dorsalDe(b)
    if (da !== null && db !== null && da !== db) return da - db
    if ((da === null) !== (db === null)) return da === null ? 1 : -1
    return porApellido(a, b)
  }
  const lineas = LINEAS.map(([id, titulo]) => ({
    id, titulo,
    jugadoras: lista.filter((j) => lineaDe(j.posicion).linea === id).sort(ordenLinea).map((j) => ({
      jugadora: j, dorsal: dorsalDe(j), abreviatura: lineaDe(j.posicion).abreviatura,
      estado: estadoJugadora(j), minutos: dato(j, 'minutos'), goles: dato(j, 'goles'),
    })),
  })).filter((l) => l.jugadoras.length)
  const cuenta = (pred) => lista.filter(pred).length
  return {
    lineas,
    total: lista.length,
    disponibles: cuenta((j) => (j.estado || 'disponible') === 'disponible'),
    lesionadas: cuenta((j) => j.estado === 'lesionado'),
    noDisponibles: cuenta((j) => j.estado === 'no_disponible' || j.estado === 'suspendido'),
  }
}

// ---------- Citación ----------
// citaciones: [{ jugador_id, dorsal, titular, posicion_cancha: 'x,y' (0-100), jugadores: { nombre, apellido, posicion } }].
export function posicionEnCancha(c) {
  if (!c?.titular || typeof c.posicion_cancha !== 'string' || !c.posicion_cancha.includes(',')) return null
  const [x, y] = c.posicion_cancha.split(',').map(Number)
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null
}
const ordenDorsal = (a, b) => (a.dorsal ?? 99) - (b.dorsal ?? 99) || porApellido(a.jugadores, b.jugadores)
export function armarCitacion(citaciones = []) {
  const titulares = citaciones.filter((c) => c.titular)
  const enCancha = titulares.map((c) => ({ c, pos: posicionEnCancha(c) })).filter((t) => t.pos)
  // Titulares de atrás hacia adelante (la arquera primero), como se leen en la cancha; sin lugar en la cancha, al final.
  const titularesOrden = [...titulares].sort((a, b) => {
    const pa = posicionEnCancha(a), pb = posicionEnCancha(b)
    if (pa && pb && pa.y !== pb.y) return pb.y - pa.y
    if (!!pa !== !!pb) return pa ? -1 : 1
    return ordenDorsal(a, b)
  })
  return { titulares: titularesOrden, suplentes: citaciones.filter((c) => !c.titular).sort(ordenDorsal), enCancha, total: citaciones.length }
}
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
export function fechaPartido(iso) {
  const [a, m, d] = String(iso || '').split('-').map(Number)
  if (!a || !m || !d) return '—'
  const f = new Date(a, m - 1, d)
  return `${DIAS[f.getDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}
export const horaPartido = (hora) => (hora ? `${String(hora).slice(0, 5)} hs` : '—')
export const textoCitada = (c) => `${c.jugadores?.apellido || ''}${c.jugadores?.nombre ? `, ${c.jugadores.nombre}` : ''}`.trim() || '—'
export const etiquetaCancha = (c) => `${c.jugadores?.apellido || ''} ${c.jugadores?.nombre ? `${c.jugadores.nombre[0]}.` : ''}`.trim() || '—'

// ---------- Estadísticas de la temporada ----------
// filas: [{ nombre, apellido, partidos, titularidades, minutos, goles, asistencias, amarillas, rojas }].
// Goles + asistencias cada 90 minutos solo con 180 minutos o más (la regla de pocos datos de Rendimiento).
export const MINUTOS_MINIMOS = 180
export function cada90(valor, minutos) {
  return minutos >= MINUTOS_MINIMOS ? (valor * 90) / minutos : null
}
export function resumenEstadisticas(filas = []) {
  const ordenadas = [...filas].sort((a, b) => b.minutos - a.minutos || b.partidos - a.partidos || porApellido(a, b))
  const lider = (campo) => {
    const max = Math.max(0, ...filas.map((f) => f[campo] || 0))
    if (!max) return null
    const quienes = filas.filter((f) => f[campo] === max).sort(porApellido)
    return { valor: max, nombres: quienes.map(nombre), cantidad: quienes.length }
  }
  const total = (campo) => filas.reduce((s, f) => s + (f[campo] || 0), 0)
  return {
    ordenadas,
    goleadora: lider('goles'),
    asistidora: lider('asistencias'),
    masMinutos: lider('minutos'),
    totales: Object.fromEntries(['partidos', 'titularidades', 'minutos', 'goles', 'asistencias', 'amarillas', 'rojas'].map((c) => [c, total(c)])),
    conPocosMinutos: filas.filter((f) => f.minutos > 0 && f.minutos < MINUTOS_MINIMOS).length,
    filas: ordenadas.map((f) => {
      const g90 = cada90((f.goles || 0) + (f.asistencias || 0), f.minutos || 0)
      return [nombre(f), String(f.partidos), String(f.titularidades), formatoNumero(f.minutos, 0), String(f.goles), String(f.asistencias),
        g90 === null ? '—' : formatoNumero(g90, 2), String(f.amarillas), String(f.rojas)]
    }),
  }
}
export function textoLider(l, unidad) {
  if (!l) return { valor: '—', nota: 'Sin datos' }
  return { valor: formatoNumero(l.valor, 0), nota: l.cantidad > 2 ? `${l.cantidad} jugadoras con ${l.valor} ${unidad}` : l.nombres.join(' y ') }
}

// ---------- Asistencia ----------
export const ESTADOS_ASISTENCIA = {
  presente: { letra: 'P', texto: 'Presente' }, tarde: { letra: 'T', texto: 'Tarde' }, ausente: { letra: 'A', texto: 'Ausente' },
  lesionado: { letra: 'L', texto: 'Lesionada' }, enfermo: { letra: 'E', texto: 'Enferma' },
}
// Misma marca que tenía el PDF anterior: 2 o más ausencias en el período.
export const AUSENCIAS_PARA_MARCAR = 2
// jugadores: [{ id, nombre, apellido }]; asistencias: [{ jugador_id, fecha, estado }].
// Porcentaje: el mismo de la portada del perfil (utils/asistencia.js): presentes y tardes sobre las sesiones,
// sin contar lesión ni enfermedad.
export function resumenAsistencia(jugadores = [], asistencias = []) {
  const ids = new Set(jugadores.map((j) => j.id))
  const fechas = [...new Set(asistencias.filter((a) => ids.has(a.jugador_id)).map((a) => a.fecha))].sort()
  const porJugadora = jugadores.map((j) => {
    const propias = asistencias.filter((a) => a.jugador_id === j.id)
    const conteo = { presente: 0, tarde: 0, ausente: 0, lesionado: 0, enfermo: 0 }
    for (const a of propias) if (a.estado in conteo) conteo[a.estado]++
    const calculo = asistenciaSobreSesiones({ presentes: conteo.presente, tardes: conteo.tarde, justificadas: conteo.lesionado + conteo.enfermo, total: propias.length })
    return {
      jugadora: j, conteo, porcentaje: calculo?.porcentaje ?? null, registros: propias.length,
      porFecha: Object.fromEntries(propias.map((a) => [a.fecha, a.estado])),
      marcada: conteo.ausente >= AUSENCIAS_PARA_MARCAR,
    }
  })
  // Primero las de menor asistencia (lo que hay que mirar); sin registros, al final.
  const ordenadas = [...porJugadora].sort((a, b) => {
    if ((a.porcentaje === null) !== (b.porcentaje === null)) return a.porcentaje === null ? 1 : -1
    return (a.porcentaje ?? 0) - (b.porcentaje ?? 0) || porApellido(a.jugadora, b.jugadora)
  })
  const conPorcentaje = porJugadora.filter((p) => p.porcentaje !== null)
  return {
    fechas, ordenadas,
    promedio: conPorcentaje.length ? Math.round(conPorcentaje.reduce((s, p) => s + p.porcentaje, 0) / conPorcentaje.length) : null,
    marcadas: porJugadora.filter((p) => p.marcada).length,
    ausencias: porJugadora.reduce((s, p) => s + p.conteo.ausente, 0),
    justificadas: porJugadora.reduce((s, p) => s + p.conteo.lesionado + p.conteo.enfermo, 0),
  }
}
// Parte las fechas en bloques que entren a lo ancho de la hoja.
export function bloquesDeFechas(fechas, porBloque) {
  const bloques = []
  for (let i = 0; i < fechas.length; i += porBloque) bloques.push(fechas.slice(i, i + porBloque))
  return bloques
}
