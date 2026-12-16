import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bloquesDesdePlanificacion, leerBloquesConPlanificacion, minutosDeSesion } from '../src/utils/cargaPlanificada.js'

const sesion = (fecha, bloques, tipo = 'entrenamiento') => ({ id: fecha + tipo, fecha, tipo, bloques })

test('minutosDeSesion suma la duración de cada bloque (gimnasio 40 + cancha 40 + entrada en calor 15)', () => {
  assert.equal(minutosDeSesion(sesion('2026-12-01', [{ duracion: 15 }, { duracion: 40 }, { duracion: 40 }])), 95)
})

test('si el bloque no tiene duración, suma la de sus ejercicios; si tiene las dos, manda la del bloque (no se cuenta doble)', () => {
  const s = sesion('2026-12-01', [
    { duracion: null, ejercicios: [{ duracion: 10 }, { duracion: 20 }, { duracion: null }] },
    { duracion: 40, ejercicios: [{ duracion: 30 }, { duracion: 30 }] },
  ])
  assert.equal(minutosDeSesion(s), 70)
})

test('minutosDeSesion ignora valores inválidos y sesiones sin bloques', () => {
  assert.equal(minutosDeSesion(sesion('2026-12-01', [{ duracion: 'abc' }, { duracion: -5 }, { duracion: 0 }, {}])), 0)
  assert.equal(minutosDeSesion({ fecha: '2026-12-01' }), 0)
  assert.equal(minutosDeSesion(null), 0)
})

test('bloquesDesdePlanificacion: solo entrenamientos con minutos y solo en fechas sin carga real', () => {
  const sesiones = [
    sesion('2026-12-01', [{ duracion: 60 }]),
    sesion('2026-12-02', [{ duracion: 60 }]),
    sesion('2026-12-03', [{ duracion: 90 }], 'partido'),
    sesion('2026-12-04', [{ duracion: 90 }], 'descanso'),
    sesion('2026-12-05', [{ duracion: null }]),
    sesion('2026-12-06', [{ duracion: 30 }]),
    { ...sesion('2026-12-06', [{ duracion: 20 }]), id: 'otra' },
  ]
  const reales = [{ fecha: '2026-12-02', duracion_minutos: 45, posiciones: null }]
  const virtuales = bloquesDesdePlanificacion(sesiones, reales)
  assert.deepEqual(virtuales.map(b => [b.fecha, b.duracion_minutos]), [['2026-12-01', 60], ['2026-12-06', 50]])
  assert.ok(virtuales.every(b => b.posiciones === null && b.origen === 'planificacion'))
})

function clienteFalso({ data = [], error = null } = {}) {
  const llamadas = []
  const consulta = { select() { return consulta }, eq(c, v) { llamadas.push([c, v]); return consulta }, gte() { return consulta }, lte() { return consulta },
    order() { return consulta }, then(ok) { return ok({ data, error }) } }
  return { llamadas, from(tabla) { llamadas.push(['from', tabla]); return consulta } }
}

test('leerBloquesConPlanificacion agrega los días planificados y consulta solo la categoría y los entrenamientos', async () => {
  const cliente = clienteFalso({ data: [sesion('2026-12-01', [{ duracion: 95 }])] })
  const reales = [{ fecha: '2026-11-30', duracion_minutos: 60, posiciones: null }]
  const todos = await leerBloquesConPlanificacion(cliente, 'cat', '2026-11-04', '2026-12-01', reales)
  assert.equal(todos.length, 2)
  assert.deepEqual(todos[0], reales[0])
  assert.equal(todos[1].duracion_minutos, 95)
  assert.deepEqual(cliente.llamadas, [['from', 'planificacion_sesiones'], ['categoria_id', 'cat'], ['tipo', 'entrenamiento']])
})

test('leerBloquesConPlanificacion: si la planificación no se puede leer, queda la carga real como antes', async () => {
  const avisos = []; const original = console.warn; console.warn = (...a) => avisos.push(a)
  try {
    const reales = [{ fecha: '2026-11-30', duracion_minutos: 60, posiciones: null }]
    const todos = await leerBloquesConPlanificacion(clienteFalso({ error: new Error('sin permiso') }), 'cat', 'a', 'b', reales)
    assert.deepEqual(todos, reales)
    assert.equal(avisos.length, 1)
  } finally { console.warn = original }
})

test('leerBloquesConPlanificacion usa el paginador cuando se lo pasan', async () => {
  let usado = false
  const paginar = async (construir) => { usado = true; assert.equal(typeof construir, 'function'); return { data: [sesion('2026-12-01', [{ duracion: 30 }])], error: null } }
  const todos = await leerBloquesConPlanificacion(clienteFalso(), 'cat', 'a', 'b', [], paginar)
  assert.ok(usado)
  assert.equal(todos[0].duracion_minutos, 30)
})

test('el semáforo usa el respaldo de la planificación en el cálculo individual y en el de grupo', () => {
  const codigo = readFileSync('src/utils/semaforoRiesgo.js', 'utf8')
  assert.equal((codigo.match(/leerBloquesConPlanificacion\(/g) || []).length, 2)
  assert.match(codigo, /bloques: bloquesConPlan,/)
  assert.doesNotMatch(codigo, /bloques: (bloquesRango|bloques\.data),/)
})

test('de punta a punta: un día solo planificado (95 min, presente, RPE 5) suma carga; con carga real ese día manda la real', async () => {
  const { crearServidorVitePrueba } = await import('./helpers/servidorVite.mjs')
  const server = await crearServidorVitePrueba({ server: { middlewareMode: true, hmr: false }, appType: 'custom', plugins: [{ name: 'semaforo-sin-red', enforce: 'pre',
    resolveId(id) { if (id.endsWith('/supabaseClient')) return '\0semaforo-sin-red' },
    load(id) { if (id === '\0semaforo-sin-red') return 'export const supabase = {}' } }] })
  try {
    const { cargaDesdeFilas } = await server.ssrLoadModule('/src/utils/semaforoRiesgo.js')
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0)
    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const ayer = new Date(hoy); ayer.setDate(ayer.getDate() - 1)
    const hace27 = new Date(hoy); hace27.setDate(hace27.getDate() - 27)
    const rango = { hoy, hoyISO: iso(hoy), desde28ISO: iso(hace27) }
    const fecha = iso(ayer)
    const plan = [sesion(fecha, [{ duracion: 40 }, { duracion: 40 }, { duracion: 15 }])]
    const base = { posicion: 'defensora', statsPartidos: [], rpe: [{ fecha, rpe: 5 }] }

    const sinCarga = bloquesDesdePlanificacion(plan, [])
    const presente = cargaDesdeFilas({ ...base, bloques: sinCarga, asistencias: [{ fecha, estado: 'presente' }] }, rango)
    assert.equal(presente.cargaAguda, 95 * 5)
    const tarde = cargaDesdeFilas({ ...base, bloques: sinCarga, asistencias: [{ fecha, estado: 'tarde' }] }, rango)
    assert.equal(tarde.cargaAguda, 95 * 0.7 * 5)
    const ausente = cargaDesdeFilas({ ...base, bloques: sinCarga, asistencias: [{ fecha, estado: 'ausente' }] }, rango)
    assert.equal(ausente.cargaAguda, 0)

    const real = [{ fecha, duracion_minutos: 60, posiciones: null }]
    const conReal = cargaDesdeFilas({ ...base, bloques: [...real, ...bloquesDesdePlanificacion(plan, real)], asistencias: [{ fecha, estado: 'presente' }] }, rango)
    assert.equal(conReal.cargaAguda, 60 * 5, 'con carga real ese día se usa la real, no la planificada')
  } finally { await server.close() }
})

test('avisoSinMinutos: avisa solo en entrenamientos sin minutos', async () => {
  const { avisoSinMinutos, AVISO_SIN_MINUTOS } = await import('../src/utils/cargaPlanificada.js')
  assert.equal(avisoSinMinutos({ tipo: 'entrenamiento', bloques: [] }), AVISO_SIN_MINUTOS)
  assert.equal(avisoSinMinutos({ tipo: 'entrenamiento', bloques: [{ duracion: 40 }] }), null)
  assert.equal(avisoSinMinutos({ tipo: 'partido', bloques: [] }), null)
})
