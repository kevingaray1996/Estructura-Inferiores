// Qué muestran los PDF de Físico (Wellness, RPE, CMJ y Semáforo), separado del dibujo para poder probarlo.
// Recibe los mismos datos que ya calcula la app (utils/bienestar.js y utils/semaforoRiesgo.js) y arma
// tarjetas, filas y textos. Diseño en docs/pdf-estilo.md.
import { formatoNumero } from './estilo.js'

// ---------- Comunes ----------
export const nombreJugadora = (j) => [j?.apellido, j?.nombre].filter(Boolean).join(', ')
export const inicialesDe = (j) => `${j?.nombre?.[0] || ''}${j?.apellido?.[0] || ''}`.toUpperCase()
export function detalleJugadora(j, extra = '') {
  return [j?.posicion, j?.dorsal ? `Dorsal ${j.dorsal}` : '', extra].filter(Boolean).join(' · ')
}
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`

// Orden de gravedad: primero lo que hay que mirar (alerta / rojo), al final quien no tiene datos.
const GRAVEDAD = { alerta: 0, rojo: 0, moderado: 1, amarillo: 1, normal: 2, verde: 2 }
export function ordenarPorGravedad(filas, nivelDe) {
  return [...filas].sort((a, b) => {
    const ga = GRAVEDAD[nivelDe(a)] ?? 3, gb = GRAVEDAD[nivelDe(b)] ?? 3
    if (ga !== gb) return ga - gb
    return nombreJugadora(a.jugador).localeCompare(nombreJugadora(b.jugador), 'es')
  })
}
export function contarNiveles(filas, nivelDe) {
  const c = { alerta: 0, moderado: 0, normal: 0, sinDatos: 0 }
  for (const f of filas) {
    const n = nivelDe(f)
    if (n === 'alerta' || n === 'rojo') c.alerta++
    else if (n === 'moderado' || n === 'amarillo') c.moderado++
    else if (n === 'normal' || n === 'verde') c.normal++
    else c.sinDatos++
  }
  return c
}
const promedio = (valores) => {
  const v = valores.filter((x) => x !== null && x !== undefined && Number.isFinite(Number(x))).map(Number)
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null
}
export const fechaDiaMes = (iso) => {
  const [, mes, dia] = String(iso || '').split('-')
  return dia && mes ? `${dia.slice(0, 2)}/${mes}` : String(iso || '')
}

// ---------- Wellness de una jugadora ----------
// metricas: salida de calcularMetricasDesdeFilas (5 de wellness en escala 1-5 y el RPE en 1-10).
// Como en las alertas de la app, en wellness un valor más alto es una señal de atención: si sube, la flecha va
// en rojo; si baja, en verde. El RPE sube o baja con el trabajo: su flecha va en gris.
export function tendenciaWellness(m) {
  const neutro = m.clave === 'rpe'
  if (m.tendencia === 'sube') return { sube: true, bueno: neutro ? null : false, texto: 'Subió' }
  if (m.tendencia === 'baja') return { sube: false, bueno: neutro ? null : true, texto: 'Bajó' }
  if (m.tendencia === 'estable') return { sube: null, texto: 'Estable' }
  return '—'
}
export function resumenBienestar(metricas = []) {
  const wellness = metricas.filter((m) => m.clave !== 'rpe')
  const rpe = metricas.find((m) => m.clave === 'rpe') || null
  const promedioActual = promedio(wellness.map((m) => m.promedioActual))
  const promedioAnterior = promedio(wellness.map((m) => m.promedioAnterior))
  const fechas = new Set(wellness.flatMap((m) => (m.serie || []).map((s) => s.fecha)))
  const conValor = wellness.filter((m) => Number.isFinite(m.promedioActual))
  const masAlta = conValor.length ? conValor.reduce((a, b) => (b.promedioActual > a.promedioActual ? b : a)) : null
  // Serie diaria: promedio de las preguntas respondidas cada día.
  const porFecha = new Map()
  for (const m of wellness) for (const s of m.serie || []) {
    if (!porFecha.has(s.fecha)) porFecha.set(s.fecha, [])
    porFecha.get(s.fecha).push(s.valor)
  }
  const serieDiaria = [...porFecha.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([fecha, v]) => ({ etiqueta: fechaDiaMes(fecha), valor: promedio(v) }))
  const serieRpe = [...(rpe?.serie || [])].sort((a, b) => (a.fecha < b.fecha ? -1 : 1)).map((s) => ({ etiqueta: fechaDiaMes(s.fecha), valor: Number(s.valor) }))
  const cambio = promedioActual !== null && promedioAnterior !== null ? promedioActual - promedioAnterior : null
  const fuera = (v, max) => (v !== null && v !== undefined ? `${formatoNumero(v)} / ${max}` : '—')
  return {
    promedioActual, promedioAnterior, cambio, rpe, masAlta, serieDiaria, serieRpe,
    diasConRegistro: fechas.size,
    filas: metricas.map((m) => [m.label, fuera(m.promedioActual, m.escalaMax), fuera(m.promedioAnterior, m.escalaMax), tendenciaWellness(m)]),
  }
}

// ---------- Wellness de la categoría ----------
// filas: [{ jugador, respuestas (28 días), promedioSemanal, promedioMensual, nivel }].
export function resumenBienestarCategoria(filas = []) {
  return {
    ordenadas: ordenarPorGravedad(filas, (f) => f.nivel),
    conteo: contarNiveles(filas, (f) => f.nivel),
    sinRespuestas: filas.filter((f) => !f.respuestas).length,
    respondieron: filas.filter((f) => f.respuestas > 0).length,
    promedioSemanal: promedio(filas.map((f) => f.promedioSemanal)),
    promedioMensual: promedio(filas.map((f) => f.promedioMensual)),
  }
}

// ---------- RPE / ACWR ----------
// Mismos cortes que semaforoRiesgo.cargaDesdeFilas: menos de 0,8 o más de 1,5, alerta; más de 1,3 hasta 1,5,
// moderado; el resto, normal.
export const ZONAS_ACWR = Object.freeze([
  { desde: 0, hasta: 0.8, clave: 'alerta', texto: 'Carga baja' },
  { desde: 0.8, hasta: 1.3, clave: 'normal', texto: 'Zona buena' },
  { desde: 1.3, hasta: 1.5, clave: 'moderado', texto: 'Atención' },
  { desde: 1.5, hasta: 2.2, clave: 'alerta', texto: 'Carga alta' },
])
export function zonaACWR(acwr) {
  if (acwr === null || acwr === undefined || !Number.isFinite(acwr)) return null
  if (acwr < 0.8) return ZONAS_ACWR[0]
  if (acwr <= 1.3) return ZONAS_ACWR[1]
  if (acwr <= 1.5) return ZONAS_ACWR[2]
  return ZONAS_ACWR[3]
}
export function lecturaACWR(acwr) {
  const z = zonaACWR(acwr)
  if (!z) return 'Sin datos suficientes: falta RPE o minutos de las últimas 4 semanas.'
  if (z === ZONAS_ACWR[0]) return 'Esta semana entrenó bastante menos que su promedio de las últimas 4 semanas.'
  if (z === ZONAS_ACWR[1]) return 'La carga de esta semana está en línea con su promedio de las últimas 4 semanas.'
  if (z === ZONAS_ACWR[2]) return 'La carga de esta semana está algo por encima de su promedio: conviene mirarla.'
  return 'La carga de esta semana está muy por encima de su promedio de las últimas 4 semanas.'
}
// filas: [{ jugador, resultado: { cargaAguda, cargaCronicaSemanal, acwr, nivel } }].
export function resumenRPECategoria(filas = []) {
  const nivel = (f) => f.resultado?.nivel
  const acwr = (f) => f.resultado?.acwr
  return {
    ordenadas: ordenarPorGravedad(filas, nivel),
    conteo: contarNiveles(filas, nivel),
    acwrPromedio: promedio(filas.map(acwr)),
    agudaPromedio: promedio(filas.map((f) => f.resultado?.cargaAguda)),
    cronicaPromedio: promedio(filas.map((f) => f.resultado?.cargaCronicaSemanal)),
    bajas: filas.filter((f) => zonaACWR(acwr(f)) === ZONAS_ACWR[0]).length,
    altas: filas.filter((f) => zonaACWR(acwr(f)) === ZONAS_ACWR[3]).length,
  }
}

// ---------- CMJ ----------
// historial: mediciones [{ fecha, valor_cm }] (cualquier orden). La tabla muestra las últimas 10 (de la más nueva
// a la más vieja) con la diferencia contra la medición anterior; el gráfico, la serie completa.
export function resumenCMJ(historial = [], hoy = new Date()) {
  const asc = [...historial]
    .filter((h) => h && h.valor_cm !== null && h.valor_cm !== undefined && Number.isFinite(Number(h.valor_cm)))
    .sort((a, b) => (a.fecha < b.fecha ? -1 : 1))
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const hace = (dias) => { const d = new Date(hoy); d.setDate(d.getDate() - dias); return iso(d) }
  const valores = (desde) => asc.filter((h) => h.fecha >= desde).map((h) => Number(h.valor_cm))
  const ultimo = asc.at(-1) || null
  const mejor = asc.length ? asc.reduce((a, b) => (Number(b.valor_cm) > Number(a.valor_cm) ? b : a)) : null
  const tabla = asc.map((h, i) => {
    const dif = i > 0 ? Number(h.valor_cm) - Number(asc[i - 1].valor_cm) : null
    const cambio = dif === null ? '—'
      : Math.abs(dif) < 0.05 ? { sube: null, texto: 'Igual' }
        : { sube: dif > 0, bueno: dif > 0, texto: `${dif > 0 ? '+' : '−'}${formatoNumero(Math.abs(dif))} cm` }
    return [`${fechaDiaMes(h.fecha)}/${String(h.fecha).slice(0, 4)}`, `${formatoNumero(Number(h.valor_cm))} cm`, cambio]
  }).slice(-10).reverse()
  return {
    ultimo, mejor, cantidad: asc.length,
    promedioSemanal: promedio(valores(hace(6))),
    promedioMensual: promedio(valores(hace(27))),
    serie: asc.map((h) => ({ etiqueta: fechaDiaMes(h.fecha), valor: Number(h.valor_cm) })),
    tabla,
  }
}
// % de baja contra el promedio anterior (positivo = bajó), como texto.
export function textoCambioCMJ(porcentaje) {
  if (porcentaje === null || porcentaje === undefined || !Number.isFinite(porcentaje)) return '—'
  if (Math.abs(porcentaje) < 0.05) return 'Igual'
  return porcentaje > 0 ? `Bajó ${formatoNumero(porcentaje)} %` : `Subió ${formatoNumero(-porcentaje)} %`
}
// filas: [{ jugador, resultado: { ultimoValor, porcentaje, nivel, bajaConsecutiva } }].
export function resumenCMJCategoria(filas = []) {
  const nivel = (f) => f.resultado?.nivel
  const conValor = filas.filter((f) => f.resultado?.ultimoValor !== null && f.resultado?.ultimoValor !== undefined && Number.isFinite(Number(f.resultado.ultimoValor)))
  const mejor = conValor.length ? conValor.reduce((a, b) => (Number(b.resultado.ultimoValor) > Number(a.resultado.ultimoValor) ? b : a)) : null
  return {
    ordenadas: ordenarPorGravedad(filas, nivel),
    conteo: contarNiveles(filas, nivel),
    promedioUltimo: promedio(conValor.map((f) => f.resultado.ultimoValor)),
    mejor,
    seguidas: filas.filter((f) => f.resultado?.bajaConsecutiva).length,
  }
}

// ---------- Semáforo ----------
// resultado: { wellness: { z, nivel }, carga: { acwr, nivel }, cmj: { porcentaje, nivel, bajaConsecutiva }, puntos, semaforo }.
export const PUNTOS_NIVEL = Object.freeze({ normal: 0, moderado: 1, alerta: 2 })
const puntosDe = (nivel) => (nivel in PUNTOS_NIVEL ? String(PUNTOS_NIVEL[nivel]) : '—')
// Filas: fuente, valor, qué compara, nivel (clave de estado) y puntos que suma.
export function fuentesSemaforo(resultado) {
  if (!resultado) return []
  const { wellness = {}, carga = {}, cmj = {} } = resultado
  const num = (v) => v !== null && v !== undefined && Number.isFinite(v)
  return [
    ['Wellness', num(wellness.z) ? `z ${formatoNumero(wellness.z, 2)}` : '—', 'Respuesta de hoy contra su promedio habitual', wellness.nivel || null, puntosDe(wellness.nivel)],
    ['Carga (ACWR)', num(carga.acwr) ? formatoNumero(carga.acwr, 2) : '—', 'Carga de 7 días contra su promedio de 4 semanas', carga.nivel || null, puntosDe(carga.nivel)],
    ['Salto (CMJ)', textoCambioCMJ(cmj.porcentaje), cmj.bajaConsecutiva ? 'Contra sus mediciones anteriores · 3 bajas seguidas' : 'Contra el promedio de sus 3 mediciones anteriores', cmj.nivel || null, puntosDe(cmj.nivel)],
  ]
}
// La fuente que más suma (en empate: carga, wellness, CMJ, como motivoPrincipalSemaforo de la app); null si ninguna suma.
export function motivoPrincipal(resultado) {
  if (!resultado) return null
  const fuentes = [['Carga (ACWR)', resultado.carga?.nivel], ['Wellness', resultado.wellness?.nivel], ['Salto (CMJ)', resultado.cmj?.nivel]]
    .map(([nombre, nivel]) => [nombre, PUNTOS_NIVEL[nivel] ?? 0])
    .filter(([, puntos]) => puntos > 0)
  if (!fuentes.length) return null
  return fuentes.reduce((a, b) => (b[1] > a[1] ? b : a))[0]
}
export const REGLA_SEMAFORO = 'Cada fuente suma 0 (normal), 1 (moderado) o 2 (alerta). De 0 a 1 punto: verde; de 2 a 3: amarillo; de 4 a 6: rojo. Si a una fuente le faltan datos, no suma.'
export function resumenSemaforoCategoria(filas = []) {
  const nivel = (f) => f.resultado?.semaforo
  return { ordenadas: ordenarPorGravedad(filas, nivel), conteo: contarNiveles(filas, nivel) }
}
