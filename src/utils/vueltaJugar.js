// Médicos · Etapa 2: vuelta a jugar por etapas, días afuera, números del área y peso durante la lesión.
// Lógica pura (la usa components/MedicosSection.jsx). Lee fichas_medicas (con fase_retorno, fecha_fase, impide_jugar
// y fecha_estimada_alta) y fichas_nutricion. No diagnostica: solo cuenta lo cargado.
import { LADOS_CORPORALES, estadoFicha, nombreZona, ubicacionFicha } from './mapaCorporal.js'

export const FASES_RETORNO = {
  reposo: 'Reposo',
  kinesiologia: 'Kinesiología',
  vuelta_parcial: 'Vuelta parcial',
  alta: 'Alta deportiva',
}
export const ORDEN_FASES = ['reposo', 'kinesiologia', 'vuelta_parcial', 'alta']

const DIA = 86400000
const aFecha = (s) => (s ? new Date(`${String(s).slice(0, 10)}T12:00:00Z`) : null)
export const hoyISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Días entre dos fechas aaaa-mm-dd (b - a), sin contar horas.
export function diasEntre(a, b) {
  const x = aFecha(a), y = aFecha(b)
  return x && y ? Math.round((y - x) / DIA) : null
}

const activa = (f) => estadoFicha(f) !== 'antecedente'

// Hasta cuándo estuvo afuera: el alta deportiva, la resolución o hoy (lo primero que pase).
export function finAusencia(f, hoy = hoyISO()) {
  return [f.fase_retorno === 'alta' && f.fecha_fase, !activa(f) && f.fecha_resolucion, hoy].filter(Boolean).sort()[0]
}

// Resumen de la vuelta a jugar de un registro: etapa, días en la etapa, días afuera y vuelta estimada.
export function resumenVuelta(f, hoy = hoyISO()) {
  const fin = finAusencia(f, hoy)
  const vuelta = f.fecha_estimada_alta && activa(f) && f.fase_retorno !== 'alta' ? diasEntre(hoy, f.fecha_estimada_alta) : null
  return {
    fase: f.fase_retorno || null,
    nombreFase: FASES_RETORNO[f.fase_retorno] || null,
    diasEnFase: f.fase_retorno && f.fecha_fase && f.fase_retorno !== 'alta' ? diasEntre(f.fecha_fase, hoy) : null,
    diasAfuera: f.impide_jugar && f.fecha ? Math.max(0, diasEntre(f.fecha, fin)) : null,
    vueltaEnDias: vuelta,
    vueltaVencida: vuelta != null && vuelta < 0,
  }
}

export function textoVuelta(r) {
  const partes = []
  if (r.nombreFase) partes.push(`${r.nombreFase}${r.diasEnFase != null ? ` hace ${r.diasEnFase} ${r.diasEnFase === 1 ? 'día' : 'días'}` : ''}`)
  if (r.diasAfuera != null) partes.push(`${r.diasAfuera} ${r.diasAfuera === 1 ? 'día' : 'días'} ${r.fase === 'alta' ? 'afuera' : 'sin jugar'}`)
  if (r.vueltaEnDias != null) partes.push(r.vueltaVencida ? `vuelta estimada vencida hace ${-r.vueltaEnDias} días` : r.vueltaEnDias === 0 ? 'vuelta estimada: hoy' : `vuelta estimada en ${r.vueltaEnDias} días`)
  return partes.join(' · ')
}

// Días sin jugar de una jugadora dentro de [desde, hasta]: une los períodos de sus registros que la dejaron afuera
// para no contar dos veces los días en que tuvo dos situaciones a la vez.
function diasPerdidosJugadora(registros, desde, hasta) {
  const tramos = registros.filter((f) => f.impide_jugar && f.fecha)
    .map((f) => [f.fecha > desde ? f.fecha : desde, finAusencia(f, hasta)])
    .filter(([a, b]) => a <= b).sort((x, y) => x[0].localeCompare(y[0]))
  let total = 0, actual = null
  for (const [a, b] of tramos) {
    if (actual && a <= actual[1]) { if (b > actual[1]) actual[1] = b; continue }
    if (actual) total += diasEntre(actual[0], actual[1])
    actual = [a, b]
  }
  return actual ? total + diasEntre(actual[0], actual[1]) : total
}
function diasPerdidos(fichas, desde, hasta) {
  const porJugadora = new Map()
  for (const f of fichas) porJugadora.set(f.jugador_id, [...(porJugadora.get(f.jugador_id) || []), f])
  let total = 0
  for (const registros of porJugadora.values()) total += diasPerdidosJugadora(registros, desde, hasta)
  return total
}

// Molestias repetidas: 3 o más registros en la misma zona y lado en los últimos 180 días.
export function zonasRepetidas(fichas, hoy = hoyISO(), { minimo = 3, dias = 180 } = {}) {
  const desde = hoyISO(new Date(aFecha(hoy) - dias * DIA))
  const grupos = new Map()
  for (const f of fichas) {
    const u = ubicacionFicha(f)
    if (!u || !f.fecha || f.fecha < desde || f.fecha > hoy) continue
    const clave = `${f.jugador_id}|${u.zona}|${u.lado}`
    const g = grupos.get(clave) || { jugador_id: f.jugador_id, zona: u.zona, lado: u.lado, cantidad: 0, ultima: '' }
    g.cantidad++
    if (f.fecha > g.ultima) g.ultima = f.fecha
    grupos.set(clave, g)
  }
  return [...grupos.values()].filter((g) => g.cantidad >= minimo)
    .map((g) => ({ ...g, texto: `${nombreZona(g.zona)}${g.lado !== 'central' ? ` (${LADOS_CORPORALES[g.lado]?.toLowerCase()})` : ''}` }))
    .sort((a, b) => b.cantidad - a.cantidad || b.ultima.localeCompare(a.ultima))
}

// Números del área en un período: registros, lesiones y molestias, días perdidos, jugadoras afuera, zonas y categorías.
// jugadores: [{ id, estado, categoria_id, categorias: { nombre } }] ya filtradas por la pantalla.
export function numerosArea(fichas, jugadores, { desde, hasta = hoyISO() } = {}) {
  const ids = new Set(jugadores.map((j) => j.id))
  const delPeriodo = fichas.filter((f) => ids.has(f.jugador_id) && f.fecha && f.fecha <= hasta && (!desde || f.fecha >= desde || activa(f) || (f.fecha_resolucion && f.fecha_resolucion >= desde)))
  const nuevas = delPeriodo.filter((f) => !desde || f.fecha >= desde)
  const ini = desde || delPeriodo.reduce((m, f) => (f.fecha < m ? f.fecha : m), hasta)
  const perdidos = diasPerdidos(delPeriodo, ini, hasta)
  const conImpide = delPeriodo.filter((f) => f.impide_jugar)

  const porZona = new Map()
  for (const f of nuevas) {
    const u = ubicacionFicha(f)
    const nombre = u ? nombreZona(u.zona) : 'Sin clasificar'
    porZona.set(nombre, (porZona.get(nombre) || 0) + 1)
  }
  const catDe = new Map(jugadores.map((j) => [j.id, j.categorias?.nombre || 'Sin categoría']))
  const porCategoria = new Map()
  for (const f of delPeriodo) {
    const c = catDe.get(f.jugador_id)
    const g = porCategoria.get(c) || { categoria: c, registros: 0, diasPerdidos: 0, fichas: [] }
    if (!desde || f.fecha >= desde) g.registros++
    g.fichas.push(f)
    porCategoria.set(c, g)
  }
  for (const g of porCategoria.values()) { g.diasPerdidos = diasPerdidos(g.fichas, ini, hasta); delete g.fichas }
  return {
    registros: nuevas.length,
    lesiones: nuevas.filter((f) => f.tipo_incidencia === 'lesion_informada').length,
    molestias: nuevas.filter((f) => f.tipo_incidencia === 'molestia').length,
    diasPerdidos: perdidos,
    promedioDiasPorLesion: conImpide.length ? Math.round(perdidos / conImpide.length) : null,
    afuera: jugadores.filter((j) => j.estado === 'lesionado').length,
    porZona: [...porZona.entries()].map(([zona, cantidad]) => ({ zona, cantidad })).sort((a, b) => b.cantidad - a.cantidad || a.zona.localeCompare(b.zona)),
    porCategoria: [...porCategoria.values()].sort((a, b) => b.diasPerdidos - a.diasPerdidos || b.registros - a.registros),
    repetidas: zonasRepetidas(fichas.filter((f) => ids.has(f.jugador_id)), hasta),
  }
}

// Peso durante una lesión: el último peso hasta el inicio y el último después. null si no hay los dos.
export function pesoDuranteLesion(f, nutricion) {
  const conPeso = nutricion.filter((n) => n.peso != null && n.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const antes = [...conPeso].reverse().find((n) => n.fecha <= f.fecha)
  const despues = [...conPeso].reverse().find((n) => n.fecha > f.fecha)
  if (!antes || !despues) return null
  const diferencia = Math.round((Number(despues.peso) - Number(antes.peso)) * 10) / 10
  return { antes: Number(antes.peso), fechaAntes: antes.fecha, despues: Number(despues.peso), fechaDespues: despues.fecha, diferencia }
}
