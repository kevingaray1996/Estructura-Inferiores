// Vacaciones (lógica de pantalla): qué días cubre una pausa, el error de la base y la lectura sin romper la pantalla.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cargarVacaciones, esErrorVacaciones, pausaDelDia, textoRango, vacacionesDelDia } from '../src/utils/vacaciones.js'

const CAT = 'cat-1', OTRA = 'cat-2'
const club = { id: 'a', categoria_id: null, desde: '2027-01-10', hasta: '2027-01-20', motivo: 'Vacaciones', tipo: 'vacaciones' }
const soloOtra = { id: 'b', categoria_id: OTRA, desde: '2027-02-01', hasta: '2027-02-05', motivo: 'Vacaciones', tipo: 'vacaciones' }
const feriado = { id: 'c', categoria_id: null, desde: '2027-03-24', hasta: '2027-03-24', motivo: 'Feriado', tipo: 'pausa' }
const pausas = [club, soloOtra, feriado]

test('vacacionesDelDia: incluye los bordes y respeta la categoría', () => {
  assert.equal(vacacionesDelDia(pausas, CAT, '2027-01-10')?.id, 'a')
  assert.equal(vacacionesDelDia(pausas, CAT, '2027-01-20')?.id, 'a')
  assert.equal(vacacionesDelDia(pausas, CAT, '2027-01-09'), null)
  assert.equal(vacacionesDelDia(pausas, CAT, '2027-01-21'), null)
  assert.equal(vacacionesDelDia(pausas, CAT, '2027-02-03'), null, 'la pausa de otra categoría no cuenta')
  assert.equal(vacacionesDelDia(pausas, OTRA, '2027-02-03')?.id, 'b')
})

test('vacacionesDelDia: una pausa común (feriado) no bloquea', () => {
  assert.equal(vacacionesDelDia(pausas, CAT, '2027-03-24'), null)
  assert.equal(pausaDelDia(pausas, CAT, '2027-03-24')?.id, 'c', 'pero sí se muestra en el calendario')
})

test('pausaDelDia: si coinciden, gana vacaciones', () => {
  const lista = [{ ...feriado, desde: '2027-01-12', hasta: '2027-01-12' }, club]
  assert.equal(pausaDelDia(lista, CAT, '2027-01-12')?.tipo, 'vacaciones')
})

test('entradas raras no rompen', () => {
  assert.equal(vacacionesDelDia(null, CAT, '2027-01-10'), null)
  assert.equal(vacacionesDelDia(pausas, CAT, ''), null)
  assert.equal(pausaDelDia(undefined, CAT, '2027-01-10'), null)
  assert.equal(vacacionesDelDia(pausas, CAT, '2027-01-10T15:00:00'), club, 'acepta fecha con hora')
})

test('esErrorVacaciones: solo el error de la base por vacaciones', () => {
  assert.equal(esErrorVacaciones({ code: '22023', message: 'vacaciones' }), true)
  assert.equal(esErrorVacaciones({ code: '22023', message: 'pausa_invalida' }), false)
  assert.equal(esErrorVacaciones({ code: '42501', message: 'vacaciones' }), false)
  assert.equal(esErrorVacaciones(null), false)
})

test('textoRango', () => {
  assert.equal(textoRango(club), '10/01 al 20/01')
  assert.equal(textoRango(feriado), '24/03')
  assert.equal(textoRango(null), '')
})

test('cargarVacaciones: llama a la base y, si falla, devuelve vacío', async () => {
  const llamadas = []
  const cliente = (resultado) => ({ rpc: async (nombre, args) => { llamadas.push([nombre, args]); return resultado } })
  assert.deepEqual(await cargarVacaciones(cliente({ data: [club], error: null }), CAT, '2027-01-01', '2027-01-31'), [club])
  assert.deepEqual(llamadas[0], ['vacaciones_rango', { p_categoria_id: CAT, p_desde: '2027-01-01', p_hasta: '2027-01-31' }])
  assert.deepEqual(await cargarVacaciones(cliente({ data: null, error: { code: '42501' } }), CAT, '2027-01-01', '2027-01-31'), [])
  assert.deepEqual(await cargarVacaciones(cliente({ data: 'raro', error: null }), CAT, '2027-01-01', '2027-01-31'), [])
  const antes = llamadas.length
  assert.deepEqual(await cargarVacaciones(cliente({ data: [club], error: null }), '', '2027-01-01', '2027-01-31'), [])
  assert.equal(llamadas.length, antes, 'sin categoría ni siquiera consulta')
})

test('cola sin conexión: lo rechazado por vacaciones se descarta; un fallo de red se conserva', async () => {
  const guardado = {}
  globalThis.localStorage = { getItem: (k) => guardado[k] ?? null, setItem: (k, v) => { guardado[k] = v } }
  const { agregarPendiente, contarPendientes, sincronizarPendientes } = await import('../src/utils/colaOffline.js')
  const filas = [{ fecha: '2027-01-10', jugador_id: 'j1', estado: 'presente' }]
  const base = (error) => ({ from: () => ({ upsert: async () => ({ error }), delete: () => ({ eq: () => ({ in: async () => ({ error }) }) }) }) })
  agregarPendiente({ tipo: 'asistencia', fecha: '2027-01-10', filas, idsSinMarcar: [] })
  assert.equal(contarPendientes('asistencia'), 1)
  assert.equal(await sincronizarPendientes(base({ code: '22023', message: 'vacaciones' })), 0)
  assert.equal(contarPendientes('asistencia'), 0, 'se descartó')
  agregarPendiente({ tipo: 'asistencia', fecha: '2027-01-10', filas, idsSinMarcar: [] })
  assert.equal(await sincronizarPendientes(base({ code: '08006', message: 'network' })), 0)
  assert.equal(contarPendientes('asistencia'), 1, 'sigue en la cola')
  assert.equal(await sincronizarPendientes(base(null)), 1)
  assert.equal(contarPendientes('asistencia'), 0)
  delete globalThis.localStorage
})

test('las pantallas usan la lógica y Planificación ya no ofrece «Descanso» como opción nueva', () => {
  const leer = (r) => readFileSync(new URL('../' + r, import.meta.url), 'utf8')
  for (const r of ['src/components/AsistenciaSection.jsx', 'src/components/CargaEntrenamiento.jsx', 'src/components/FisicoSection.jsx', 'src/components/PlanificacionSection.jsx']) {
    assert.match(leer(r), /utils\/vacaciones/, r)
  }
  const plan = leer('src/components/PlanificacionSection.jsx')
  assert.doesNotMatch(plan, /<option value="entrenamiento">Entrenamiento<\/option><option value="descanso">/)
  assert.match(plan, /form\.tipo === 'descanso' &&/, 'solo aparece si la sesión ya era de descanso')
  assert.match(leer('src/components/avisos/PausasAvisos.jsx'), /p_tipo: tipo/)
})
