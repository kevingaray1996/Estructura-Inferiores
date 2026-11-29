// Qué muestra el PDF del perfil de la jugadora (etapa 3 de docs/pdf-estilo.md): estadística individual con
// comparativas contra la categoría y su posición, usando los mismos cálculos de Rendimiento (utils/rendimiento):
// construirRendimiento, construirRanking (empates, pocos datos) y las métricas por puesto. Lógica pura.
import { construirRendimiento, filtrarPartidos } from '../rendimiento/metricas.js'
import { construirRanking } from '../rendimiento/rankings.js'
import { detalleMetrica, metricasRadar } from '../rendimiento/comparativas.js'
import { puntoEventoIndividual } from '../rendimiento/presentacionIndividual.js'
import { puestoPlantel } from '../../components/plantel/posicionesPlantel.js'
import { asistenciaSobreSesiones } from '../asistencia.js'
import { formatoNumero } from './estilo.js'

const promedio = (v) => {
  const n = v.filter((x) => typeof x === 'number' && Number.isFinite(x))
  return n.length ? n.reduce((s, x) => s + x, 0) / n.length : null
}
export const GRUPO_PLURAL = { arqueras: 'arqueras', defensoras: 'defensoras', mediocampistas: 'mediocampistas', delanteras: 'delanteras' }

// Temporada: el año calendario (los partidos de la categoría de ese año).
export const rangoTemporada = (anio) => ({ desde: `${anio}-01-01`, hasta: `${anio}-12-31` })

// Valor de una métrica para una jugadora en un motor ya construido (porcentaje o cada 90 minutos).
function valorEn(motor, jugadoraId, metrica) {
  const r = motor?.jugadoras?.find((j) => j.jugadorId === jugadoraId)
  if (!r) return null
  const d = detalleMetrica(r, metrica)
  const v = metrica.porcentaje ? d.valor : d.tasa
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

// datos: salida de leerDatosRendimiento (categoría); jugadoras: las de la categoría [{ id, nombre, apellido, posicion }];
// jugadora: la del perfil. Devuelve null si no hay datos de Análisis con que comparar.
export function rendimientoPerfil({ datos, jugadoras = [], jugadora, anio }) {
  if (!datos?.partidos) return null
  const filtros = rangoTemporada(anio)
  // Toda la temporada (minutos y participación).
  const motorTemporada = construirRendimiento(datos, filtros)
  const partidosTemporada = filtrarPartidos(datos.partidos, filtros).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
  // Las acciones del video solo se pueden comparar en los partidos analizados: el cálculo de Rendimiento no da
  // tasas ni porcentajes si en el conjunto hay un partido sin análisis. Por eso, sobre los analizados de la temporada.
  const conAnalisis = new Set((datos.analisis || []).map((a) => a.partido_calendario_id))
  const analizados = partidosTemporada.filter((p) => conAnalisis.has(p.id))
  // Cada 90 minutos: para cada jugadora, sobre los partidos analizados que jugó (el cálculo de la app no da la tasa si
  // en el conjunto hay un partido sin minutos, y casi todas se pierden alguno).
  const soloJugados = (m) => m && ({ ...m, jugadoras: m.jugadoras.map((r) => ({ ...r, partidos: (r.partidos || []).filter((p) => p.participacion?.minutos > 0) })) })
  const motor = analizados.length ? soloJugados(construirRendimiento(datos, { partidoIds: analizados.map((p) => p.id) })) : motorTemporada
  const propia = motor.jugadoras.find((j) => j.jugadorId === jugadora.id)
  const propiaTemporada = motorTemporada.jugadoras.find((j) => j.jugadorId === jugadora.id)
  const grupo = puestoPlantel(jugadora.posicion).grupo
  const mismaPosicion = new Set(jugadoras.filter((j) => puestoPlantel(j.posicion).grupo === grupo).map((j) => j.id))

  // Primera y segunda mitad de los partidos analizados (para «contra la 1.ª mitad»).
  const mitad = Math.floor(analizados.length / 2)
  const motorA = mitad ? soloJugados(construirRendimiento(datos, { partidoIds: analizados.slice(0, mitad).map((p) => p.id) })) : null
  const motorB = mitad ? soloJugados(construirRendimiento(datos, { partidoIds: analizados.slice(mitad).map((p) => p.id) })) : null

  const metricas = grupo === 'sin_equivalencia' ? metricasRadar('libre') : metricasRadar('puesto', jugadora.posicion)
  const filas = metricas.map((metrica) => {
    const modalidad = metrica.porcentaje ? 'porcentaje' : 'por90'
    const ranking = construirRanking(motor, jugadoras, { metricaId: metrica.id, modalidad })
    const fila = ranking.filas.find((f) => f.jugadora.id === jugadora.id) || null
    const valoresCat = ranking.filas.map((f) => f.valor)
    const valoresPos = ranking.filas.filter((f) => mismaPosicion.has(f.jugadora.id)).map((f) => f.valor)
    const a = motorA ? valorEn(motorA, jugadora.id, metrica) : null
    const b = motorB ? valorEn(motorB, jugadora.id, metrica) : null
    return {
      metrica, modalidad,
      valor: fila ? fila.valor : null,
      puesto: fila?.puesto ?? null, de: ranking.filas.length,
      promedioCategoria: promedio(valoresCat), promedioPosicion: valoresPos.length >= 2 ? promedio(valoresPos) : null,
      maximo: ranking.maximo,
      muestraPequena: Boolean(fila?.muestraPequena), numerador: fila?.numerador ?? null, denominador: fila?.denominador ?? null,
      cambio: a !== null && b !== null ? b - a : null,
    }
  })
  const conPuesto = filas.filter((f) => f.puesto !== null && f.de >= 3)
  const relativo = (f) => (f.puesto - 1) / Math.max(1, f.de - 1)
  // Se destaca: en el tercio de arriba de la categoría. Más margen: en el tercio de abajo.
  const destaca = [...conPuesto].filter((f) => relativo(f) <= 1 / 3).sort((x, y) => relativo(x) - relativo(y) || x.puesto - y.puesto).slice(0, 3)
  const margen = [...conPuesto].filter((f) => relativo(f) >= 2 / 3).sort((x, y) => relativo(y) - relativo(x)).slice(0, 2)

  // Minutos partido a partido (solo partidos con fila deportiva) y el promedio de la categoría de quienes jugaron.
  const minutosPorPartido = partidosTemporada.map((p) => {
    const propiaFila = propiaTemporada?.partidos?.find((x) => x.partidoId === p.id)
    const deTodas = (datos.estadisticas || []).filter((s) => s.partido_id === p.id && Number(s.minutos_jugados) > 0).map((s) => Number(s.minutos_jugados))
    return { partidoId: p.id, fecha: p.fecha, rival: p.rival, minutos: propiaFila?.participacion?.minutos ?? null, promedioQuienesJugaron: promedio(deTodas) }
  })
  const eventosPropios = (datos.eventos || []).filter((e) => e.jugador_id === jugadora.id && motor.partidos.some((p) => p.analisisIds.includes(e.partido_id)))
  const ubicados = eventosPropios.map((e) => ({ e, punto: puntoEventoIndividual(e) })).filter((x) => x.punto)
  const exitosos = ubicados.filter(({ e }) => ['Exitoso', 'Gol', 'Atajada'].includes(e.resultado)).length
  const evaluados = ubicados.filter(({ e }) => ['Exitoso', 'Gol', 'Atajada', 'Fallido', 'Fuera', 'Bloqueado'].includes(e.resultado)).length

  return {
    grupo, filas, destaca, margen, minutosPorPartido,
    partidosTemporada: partidosTemporada.length, partidosConAnalisis: analizados.length,
    partidosAnalizados: (propia?.partidos || []).filter((p) => p.estadoAnalisis === 'con_acciones').length,
    minutosAnalizados: (propia?.partidos || []).filter((p) => p.estadoAnalisis === 'con_acciones').reduce((s, p) => s + (p.participacion.minutos || 0), 0),
    totalAcciones: propia?.acciones?.total ?? eventosPropios.length,
    mapa: { puntos: ubicados, total: eventosPropios.length, exitosos, evaluados },
    jugadorasEnRanking: Math.max(0, ...filas.map((f) => f.de)),
  }
}

// Texto del valor de una métrica: porcentaje o cada 90.
export function textoValorMetrica(fila, valor = fila.valor) {
  if (valor === null || valor === undefined) return '—'
  return fila.metrica.porcentaje ? `${formatoNumero(valor, 0)} %` : formatoNumero(valor, 1)
}
export const subtituloMetrica = (fila) => (fila.metrica.porcentaje ? 'porcentaje' : 'cada 90 minutos')
export function textoCambio(fila) {
  if (fila.cambio === null) return null
  if (Math.abs(fila.cambio) < (fila.metrica.porcentaje ? 0.5 : 0.05)) return { sube: null, texto: 'Igual' }
  const signo = fila.cambio > 0 ? '+' : '−'
  const cuanto = fila.metrica.porcentaje ? `${formatoNumero(Math.abs(fila.cambio), 0)} pts` : formatoNumero(Math.abs(fila.cambio), 1)
  return { sube: fila.cambio > 0, bueno: fila.cambio > 0, texto: `${signo}${cuanto}` }
}

// Tarjetas del resumen con su referencia (cuando la hay). totales: los de la pantalla del perfil.
export function tarjetasResumen({ totales = {}, rendimiento, resumenAsistencia, totalAsistenciaMarcada, cmjHistorial = [], resumenBienestarMensual }) {
  const partidosTemporada = rendimiento?.minutosPorPartido?.length || 0
  const posibles = partidosTemporada * 90
  const porcentajeMinutos = posibles && totales.minutos ? Math.min(100, Math.round((totales.minutos / posibles) * 100)) : null
  const cada90 = (v) => (totales.minutos >= 180 ? formatoNumero((v * 90) / totales.minutos, 2) : null)
  const asistencia = asistenciaSobreSesiones({
    presentes: resumenAsistencia?.presente || 0, tardes: resumenAsistencia?.tarde || 0,
    justificadas: (resumenAsistencia?.lesionado || 0) + (resumenAsistencia?.enfermo || 0), total: totalAsistenciaMarcada || 0,
  })
  const cmj = [...cmjHistorial].filter((m) => m?.fecha && Number.isFinite(Number(m.valor_cm))).sort((a, b) => (a.fecha < b.fecha ? 1 : -1))
  const wellness = promedio((resumenBienestarMensual || []).map((m) => m.promedio))
  return [
    { etiqueta: 'Partidos', valor: String(totales.partidos ?? 0), unidad: partidosTemporada ? `de ${partidosTemporada}` : '', nota: `${totales.titularidades ?? 0} como titular`, destacada: true },
    { etiqueta: 'Minutos', valor: formatoNumero(totales.minutos ?? 0, 0), nota: porcentajeMinutos !== null ? `${porcentajeMinutos} % de los posibles` : 'Sin partidos de la temporada' },
    { etiqueta: 'Goles oficiales', valor: String(totales.goles ?? 0), nota: cada90(totales.goles ?? 0) ? `${cada90(totales.goles ?? 0)} cada 90 min` : 'Pocos minutos para el promedio' },
    { etiqueta: 'Asistencias', valor: String(totales.asistencias ?? 0), nota: cada90(totales.asistencias ?? 0) ? `${cada90(totales.asistencias ?? 0)} cada 90 min` : 'Pocos minutos para el promedio' },
    { etiqueta: 'Asistencia a entrenar', valor: asistencia ? `${asistencia.porcentaje} %` : '—', nota: asistencia ? asistencia.detalle : 'Sin registros' },
    { etiqueta: 'Último CMJ', valor: cmj.length ? formatoNumero(Number(cmj[0].valor_cm), 1) : '—', unidad: cmj.length ? 'cm' : '', nota: cmj.length ? `${cmj.length} ${cmj.length === 1 ? 'medición' : 'mediciones'}` : 'Sin mediciones' },
    { etiqueta: 'Wellness (30 días)', valor: formatoNumero(wellness), unidad: wellness !== null ? '/ 5' : '', nota: 'Promedio de las 5 preguntas' },
    { etiqueta: 'Tarjetas', valor: `${totales.amarillas ?? 0} · ${totales.rojas ?? 0}`, nota: 'Amarillas · rojas' },
  ]
}

// Secciones según la versión: la deportiva nunca lleva salud (médico, nutrición, psicología).
export const SECCIONES_SALUD = ['medico', 'nutricion', 'psicologia']
export function seccionesSegunVersion(secciones, version) {
  const s = { ...secciones }
  if (version !== 'completa') for (const k of SECCIONES_SALUD) s[k] = false
  return s
}
