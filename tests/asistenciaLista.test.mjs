import test from 'node:test'
import assert from 'node:assert/strict'
import {
  armarMapaInicial, contarEstados, estadoInicial, estadoPorDeslizar, etiquetaFila, separarPlantel,
} from '../src/utils/asistenciaLista.js'

const J = (id, estado = 'disponible', extra = {}) => ({ id, nombre: `N${id}`, apellido: `A${id}`, estado, ...extra })

test('las no disponibles (ya no vienen) quedan aparte y no se les pasa lista', () => {
  const { activas, noDisponibles } = separarPlantel([J(1), J(2, 'no_disponible', { estado_detalle: 'Trabajo' }), J(3, 'lesionado')])
  assert.deepEqual(activas.map((j) => j.id), [1, 3])
  assert.deepEqual(noDisponibles.map((j) => j.id), [2])
})

test('las lesionadas siguen en la lista y arrancan como lesionadas', () => {
  assert.equal(estadoInicial(J(1, 'lesionado')), 'lesionado')
  assert.equal(estadoInicial(J(1), { nivel: 'no_entrena' }), 'lesionado')
  assert.equal(estadoInicial(J(1), { nivel: 'limitada' }), 'presente')
  assert.equal(estadoInicial(J(1), undefined), 'presente')
})

test('lo guardado ese día manda sobre el estado inicial', () => {
  const activas = [J(1, 'lesionado'), J(2)]
  const mapa = armarMapaInicial(activas, { 1: 'presente' }, {})
  assert.deepEqual(mapa, { 1: 'presente', 2: 'presente' })
  assert.equal(armarMapaInicial(activas, {}, {})[1], 'lesionado')
})

test('etiqueta de la fila según disponibilidad y estado', () => {
  assert.equal(etiquetaFila(J(1), { nivel: 'normal' }), null)
  assert.deepEqual(etiquetaFila(J(1), { nivel: 'limitada' }), { texto: 'Entrena con límites', tono: 'aviso' })
  const e = etiquetaFila(J(1), { nivel: 'no_entrena', vuelta_estimada: '2026-12-15' }, (f) => f.slice(5))
  assert.deepEqual(e, { texto: 'No entrena · vuelve ~12-15', tono: 'peligro' })
  assert.deepEqual(etiquetaFila(J(1, 'lesionado'), undefined), { texto: 'Lesionada', tono: 'peligro' })
  assert.equal(etiquetaFila(J(1, 'suspendido'), undefined).texto, 'Suspendida')
})

test('conteo de estados', () => {
  const activas = [J(1), J(2), J(3), J(4)]
  const c = contarEstados(activas, { 1: 'presente', 2: 'tarde', 3: 'lesionado' })
  assert.equal(c.presente, 1); assert.equal(c.tarde, 1); assert.equal(c.lesionado, 1); assert.equal(c.sinMarcar, 1)
})

test('deslizar: derecha presente, izquierda ausente, poco recorrido nada', () => {
  assert.equal(estadoPorDeslizar(120), 'presente')
  assert.equal(estadoPorDeslizar(-120), 'ausente')
  assert.equal(estadoPorDeslizar(30), null)
  assert.equal(estadoPorDeslizar(-70), null)
})
