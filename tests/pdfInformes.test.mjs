// PDF de Evaluaciones e Informes automáticos con el estilo único (etapa 4 de docs/pdf-estilo.md): antes se
// imprimían desde el navegador. Cálculos de src/utils/evaluaciones.js (los mismos de la pantalla). Datos inventados.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { informeEvaluacion, plantelEvaluaciones, recPredominante, resumenJugador } from '../src/utils/evaluaciones.js'
import { generarInformeEvaluacionPDF, generarPlantelEvaluacionesPDF } from '../src/utils/generarEvaluacionesPDF.js'
import { generarInformeAutomaticoPDF } from '../src/utils/generarInformeAutomaticoPDF.js'

const OPC = { recursos: { letras: null, escudo: null }, fecha: new Date(2026, 10, 29), guardar: false }
const texto = (doc) => doc.output()
const CRITERIOS = [{ id: 'tec', nombre: 'Técnica' }, { id: 'tac', nombre: 'Táctica' }]
const ANA = { id: 'a', nombre: 'Ana', apellido: 'Arce', posicion: 'Arquero' }
const BEA = { id: 'b', nombre: 'Bea', apellido: 'Benítez' }
const EVALS = [
  { jugador_id: 'a', evaluador_id: 'dt', periodo: 'final-2026', puntajes: { tec: 4, tac: 'no_evaluo' }, recomendacion: 'continuidad', fortalezas: 'Buena salida con los pies' },
  { jugador_id: 'a', evaluador_id: 'pf', periodo: 'final-2026', puntajes: { tec: 5, tac: 3 }, recomendacion: 'continuidad' },
  { jugador_id: 'a', evaluador_id: 'dt', periodo: '2026-05', puntajes: { tec: 3, tac: 3 } },
  { jugador_id: 'a', evaluador_id: 'dt', periodo: '2026-08', puntajes: { tec: 4, tac: 4 } },
  { jugador_id: 'b', evaluador_id: 'dt', periodo: 'final-2026', puntajes: { tec: 2, tac: 2 }, recomendacion: 'a_evaluar' },
  { jugador_id: 'b', evaluador_id: 'pf', periodo: 'final-2026', puntajes: { tec: 3, tac: 3 }, recomendacion: 'no_continuidad' },
]
const STATS = [{ jugador_id: 'a', minutos_jugados: 90, titular: true, goles: 0 }, { jugador_id: 'a', minutos_jugados: 45, titular: false }]

test('Cálculos de Evaluaciones: «No evalúo» no cuenta, recomendación dividida y orden del plantel', () => {
  const r = resumenJugador(EVALS.filter((e) => e.jugador_id === 'a' && e.periodo === 'final-2026'), CRITERIOS)
  assert.deepEqual(r.porCrit.map((x) => x.prom), [4.5, 3])
  assert.equal(r.general, 3.75)
  assert.equal(recPredominante(EVALS.filter((e) => e.jugador_id === 'b')), 'Dividida')
  const inf = informeEvaluacion({ j: ANA, criterios: CRITERIOS, evals: EVALS, nombresEval: { dt: 'Laura Ríos' }, stats: STATS, modo: 'final', anio: 2026 })
  assert.equal(inf.titulo, 'Evaluación final de temporada 2026')
  assert.deepEqual(inf.detalle[0], ['Laura Ríos', '4', 'No evalúo'])
  assert.equal(inf.detalle[1][0], 'Evaluador', 'Sin nombre cargado')
  assert.deepEqual(inf.evolucion.map((p) => p.etiqueta), ['May', 'Ago'])
  assert.deepEqual([inf.temporada.pj, inf.temporada.min, inf.temporada.titular], [2, 135, 1])
  const pl = plantelEvaluaciones({ jugadores: [BEA, ANA], criterios: CRITERIOS, evals: EVALS, stats: STATS, anio: 2026 })
  assert.deepEqual(pl.filas.map((f) => f.j.id), ['a', 'b'], 'De mayor a menor promedio')
  assert.deepEqual([pl.continuidad, pl.divididas, pl.evaluadas], [1, 1, 2])
})

test('PDF del informe de una jugadora y del plantel', async () => {
  const inf = texto(await generarInformeEvaluacionPDF({ j: ANA, criterios: CRITERIOS, evals: EVALS, nombresEval: { dt: 'Laura Ríos' }, stats: STATS, modo: 'final', anio: 2026 }, OPC))
  for (const patron of [/EVALUACI.N · JUGADORA/, /\(ARCE, ANA\)/, /\(3,8\)/, /\(Continuidad\)/, /\(No eval.o\)/, /Fortalezas: Buena salida con los pies/, /EVOLUCI.N EN EL A.O/, /\(LA TEMPORADA\)/]) {
    assert.match(inf, patron, String(patron))
  }
  const mensual = texto(await generarInformeEvaluacionPDF({ j: BEA, criterios: CRITERIOS, evals: EVALS, modo: 'mensual', periodo: '2026-05', anio: 2026 }, OPC))
  assert.match(mensual, /Todav.a no hay evaluaciones cargadas para este per.odo/)
  assert.match(mensual, /Evaluaci.n de May 2026/)
  const plantel = texto(await generarPlantelEvaluacionesPDF({ jugadores: [BEA, ANA], criterios: CRITERIOS, evals: EVALS, stats: STATS, anio: 2026 }, OPC))
  for (const patron of [/EVALUACI.N FINAL · PLANTEL/, /\(Arce, Ana\)/, /\(Ben.tez, Bea\)/, /\(PROMEDIO DEL PLANTEL\)/, /\(Bien\)/, /\(Sin datos\)/]) {
    assert.match(plantel, patron, String(patron))
  }
})

test('PDF de un Informe automático: la misma tabla de la pantalla, con totales', async () => {
  const pdf = texto(await generarInformeAutomaticoPDF({
    titulo: 'Goles y asistencias', periodo: 'Temporada 2026', nota: '',
    columnas: [{ key: 'nombre', label: 'Jugadora' }, { key: 'goles', label: 'Goles' }, { key: 'asistencias', label: 'Asistencias' }, { key: 'minutos', label: 'Minutos' }],
    filas: [{ nombre: 'Ana Arce', goles: 3, asistencias: 1, minutos: 1200 }, { nombre: 'Bea Benítez', goles: 1, asistencias: 2, minutos: 300 }],
  }, OPC))
  for (const patron of [/INFORME · GOLES Y ASISTENCIAS/, /\(Ana Arce\)/, /\(1\.200\)/, /\(TOTAL · GOLES\)/, /\(4\)/, /\(1\.500\)/]) assert.match(pdf, patron, String(patron))
  const vacio = texto(await generarInformeAutomaticoPDF({ titulo: 'Sin minutos', columnas: [{ key: 'nombre', label: 'Jugadora' }], filas: [] }, OPC))
  assert.match(vacio, /No hay resultados para esta consulta/)
})

test('Las pantallas descargan el PDF en lugar de imprimir desde el navegador', () => {
  const ev = readFileSync('src/components/EvaluacionesSection.jsx', 'utf8')
  assert.doesNotMatch(ev, /\.print\(\)|srcDoc|htmlInforme/)
  assert.match(ev, /generarInformeEvaluacionPDF\(\{ j, criterios, evals, nombresEval, stats, modo, periodo: mes, anio \}\)/)
  assert.match(ev, /from '\.\.\/utils\/evaluaciones'/)
  const inf = readFileSync('src/components/InformesAutomaticosSection.jsx', 'utf8')
  assert.doesNotMatch(inf, /window\.print|@media print/)
  assert.match(inf, /generarInformeAutomaticoPDF\(/)
})
