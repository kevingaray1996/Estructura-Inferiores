// Cálculos de Evaluaciones (promedios por criterio, recomendación, estadísticas de la temporada), compartidos por
// la pantalla (components/EvaluacionesSection.jsx) y sus PDF (utils/generarEvaluacionesPDF.js). Lógica pura:
// los mismos cálculos que tenía la pantalla, sin cambios.

export const REC = {
  continuidad: 'Continuidad',
  a_evaluar: 'A evaluar',
  no_continuidad: 'No continuidad',
}

export const PUNTAJE_NO_EVALUADO = 'no_evaluo'

export const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

export const prom = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
export const f1 = (n) => (n == null ? '—' : n.toFixed(1))
export const mismo = (a, b) => String(a) === String(b)

export const nombreJ = (j) =>
  j.nombre_completo || [j.apellido, j.nombre].filter(Boolean).join(', ') || 'Jugadora ' + j.id

const num = (r, keys) => {
  for (const k of keys) {
    if (r[k] != null && r[k] !== '') return Number(r[k]) || 0
  }
  return 0
}

export function resumenJugador(evals, criterios) {
  const porCrit = criterios.map((c) => {
    const vals = evals
      .map((e) => {
        const valor = e.puntajes && e.puntajes[c.id]

        if (valor === PUNTAJE_NO_EVALUADO || valor == null || valor === '') {
          return null
        }

        const n = Number(valor)
        return Number.isFinite(n) && n >= 1 && n <= 5 ? n : null
      })
      .filter((n) => n != null)

    return { c, prom: prom(vals) }
  })

  const general = prom(porCrit.map((x) => x.prom).filter((n) => n != null))

  return { porCrit, general }
}

export function calcStats(rows, jugadorId) {
  const mine = rows.filter((r) => mismo(r.jugador_id, jugadorId))
  const mins = (r) => num(r, ['minutos', 'minutos_jugados'])

  return {
    pj: mine.filter((r) => mins(r) > 0 || r.titular === true).length,
    titular: mine.filter((r) => r.titular === true).length,
    min: mine.reduce((a, r) => a + mins(r), 0),
    goles: mine.reduce((a, r) => a + num(r, ['goles']), 0),
    asist: mine.reduce((a, r) => a + num(r, ['asistencias']), 0),
    am: mine.reduce((a, r) => a + num(r, ['amarillas', 'tarjetas_amarillas']), 0),
    ro: mine.reduce((a, r) => a + num(r, ['rojas', 'tarjetas_rojas']), 0),
  }
}

export function recPredominante(actuales) {
  const cuenta = {}

  actuales.forEach((e) => {
    if (e.recomendacion) {
      cuenta[e.recomendacion] = (cuenta[e.recomendacion] || 0) + 1
    }
  })

  const claves = Object.keys(cuenta)

  if (!claves.length) return '—'

  claves.sort((a, b) => cuenta[b] - cuenta[a])

  if (claves.length > 1 && cuenta[claves[0]] === cuenta[claves[1]]) {
    return 'Dividida'
  }

  return REC[claves[0]] || claves[0]
}

// ---------- Para los PDF ----------

// Informe de una jugadora: período (mensual o final), promedios, detalle por evaluador, recomendaciones,
// comentarios, evolución mensual del año y (en el final) la temporada.
export function informeEvaluacion({ j, criterios, evals, nombresEval = {}, stats = [], modo, periodo, anio }) {
  const mias = evals.filter((e) => mismo(e.jugador_id, j.id))
  const periodoSel = modo === 'final' ? 'final-' + anio : periodo
  const anioRef = modo === 'final' ? anio : Number(String(periodo).slice(0, 4))
  const actuales = mias.filter((e) => e.periodo === periodoSel)
  const r = resumenJugador(actuales, criterios)
  const nombreEv = (id) => nombresEval[id] || 'Evaluador'
  const titulo = modo === 'final' ? `Evaluación final de temporada ${anio}` : `Evaluación de ${MESES[Number(String(periodo).slice(5, 7)) - 1] || ''} ${String(periodo).slice(0, 4)}`.trim()

  const porMes = {}
  mias
    .filter((e) => !String(e.periodo).startsWith('final') && String(e.periodo).startsWith(String(anioRef)))
    .forEach((e) => { (porMes[e.periodo] = porMes[e.periodo] || []).push(e) })
  const evolucion = Object.keys(porMes).sort()
    .map((p) => ({ etiqueta: MESES[Number(p.slice(5, 7)) - 1] || p, valor: resumenJugador(porMes[p], criterios).general }))
    .filter((p) => p.valor != null)

  const recomendaciones = {}
  actuales.forEach((e) => { if (e.recomendacion) recomendaciones[e.recomendacion] = (recomendaciones[e.recomendacion] || 0) + 1 })

  return {
    titulo, actuales, general: r.general, porCrit: r.porCrit,
    detalle: actuales.map((e) => [nombreEv(e.evaluador_id), ...criterios.map((c) => {
      const v = e.puntajes && e.puntajes[c.id]
      return v === PUNTAJE_NO_EVALUADO ? 'No evalúo' : v != null && v !== '' ? String(v) : '—'
    })]),
    recomendaciones: Object.entries(recomendaciones).map(([k, n]) => `${REC[k] || k}: ${n}`).join(' · '),
    recPredominante: recPredominante(actuales),
    comentarios: actuales.map((e) => ({
      evaluador: nombreEv(e.evaluador_id),
      recomendacion: e.recomendacion ? REC[e.recomendacion] || e.recomendacion : '',
      partes: [['Fortalezas', e.fortalezas], ['A mejorar', e.a_mejorar], ['Comentario', e.comentario], ['Proyección próxima temporada', e.proyeccion]].filter((p) => p[1]),
    })).filter((c) => c.partes.length || c.recomendacion),
    evolucion,
    temporada: modo === 'final' ? calcStats(stats, j.id) : null,
  }
}

// Resumen del plantel en la evaluación final: de mayor a menor promedio.
export function plantelEvaluaciones({ jugadores, criterios, evals, stats = [], anio }) {
  const filas = jugadores.map((j) => {
    const actuales = evals.filter((e) => mismo(e.jugador_id, j.id) && e.periodo === 'final-' + anio)
    return { j, n: actuales.length, g: resumenJugador(actuales, criterios).general, st: calcStats(stats, j.id), rec: recPredominante(actuales) }
  }).sort((a, b) => (b.g == null ? -1 : b.g) - (a.g == null ? -1 : a.g))
  const conPromedio = filas.filter((f) => f.g != null)
  const cuenta = (texto) => filas.filter((f) => f.rec === texto).length
  return {
    filas,
    evaluadas: conPromedio.length,
    promedio: prom(conPromedio.map((f) => f.g)),
    continuidad: cuenta(REC.continuidad), aEvaluar: cuenta(REC.a_evaluar), noContinuidad: cuenta(REC.no_continuidad), divididas: cuenta('Dividida'),
  }
}
