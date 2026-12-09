import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FORMACIONES } from '../src/data/formaciones.js'
import {
  LINEAS_INICIALES, centrarLineas, codigosPorJugadora, contarZonas, moverLinea, nombreFormacion, zonaDe,
} from '../src/utils/formacionLineas.js'

const posDe = (slots) => Object.fromEntries(slots.map((s, i) => [`j${i}`, { x: s.x, y: s.y }]))

test('cada formación predefinida, puesta en la cancha, se lee con su mismo nombre (con las líneas centradas)', () => {
  const esperado = { '4-4-2': '4-4-2', '4-3-3': '4-3-3', '5-3-2': '5-3-2', '5-4-1': '5-4-1', '5-2-3': '5-2-3', '3-4-3': '3-4-3', '4-2-3-1': '4-5-1', '4-3-1-2': '4-4-2', '3-4-1-2': '3-5-2' }
  for (const [nombre, slots] of Object.entries(FORMACIONES)) {
    assert.equal(nombreFormacion(posDe(slots), centrarLineas(slots)), esperado[nombre], nombre)
  }
})

test('las líneas quedan en el medio del hueco entre filas, lejos de las jugadoras', () => {
  const l = centrarLineas(FORMACIONES['4-4-2'])
  assert.deepEqual(l, { defensa: 60, ataque: 33 })
  for (const s of FORMACIONES['4-4-2']) if (s.y < 86) assert.ok(Math.abs(s.y - l.defensa) >= 10 && Math.abs(s.y - l.ataque) >= 10)
  assert.deepEqual(centrarLineas([]), LINEAS_INICIALES)
})

test('mover una volante hacia la línea de ataque cambia el sistema (4-4-2 → 4-3-3)', () => {
  const slots = FORMACIONES['4-4-2']
  const pos = posDe(slots)
  const lineas = centrarLineas(slots)
  const volante = Object.keys(pos).find((id) => pos[id].y === 48)
  pos[volante] = { x: 50, y: 22 }
  assert.equal(nombreFormacion(pos, lineas), '4-3-3')
})

test('una jugadora justo sobre la línea cuenta para la franja de abajo; la arquera nunca cuenta como de campo', () => {
  const l = { defensa: 60, ataque: 33 }
  assert.equal(zonaDe(60, l), 'defensa')
  assert.equal(zonaDe(33, l), 'medio')
  assert.equal(zonaDe(32.9, l), 'ataque')
  assert.equal(zonaDe(92, l), 'arquera')
  assert.equal(contarZonas({ a: { x: 50, y: 92 } }, l).arquera, 1)
  assert.equal(nombreFormacion({ a: { x: 50, y: 92 }, b: { x: 50, y: 70 } }, l), '')
})

test('etiquetas de puesto: ARQ, laterales, centrales, extremos y delantera centro', () => {
  const slots = FORMACIONES['4-3-3']
  const cod = codigosPorJugadora(posDe(slots), centrarLineas(slots))
  assert.deepEqual(Object.values(cod), ['ARQ', 'LI', 'CI', 'CD', 'LD', 'VI', 'VC', 'VD', 'EI', 'DC', 'ED'])
})

test('las líneas no se cruzan ni se pegan a los bordes', () => {
  const l = { defensa: 60, ataque: 33 }
  assert.equal(moverLinea('ataque', 80, l).ataque, 50)
  assert.equal(moverLinea('defensa', 10, l).defensa, 43)
  assert.equal(moverLinea('ataque', -20, l).ataque, 6)
  assert.equal(moverLinea('defensa', 120, l).defensa, 82)
})

test('la pantalla guarda el nombre calculado, no repite círculos usados y no dibuja la raya del medio', () => {
  const src = readFileSync('src/components/ConvocarPartido.jsx', 'utf8').replaceAll('\r', '')
  assert.match(src, /update\(\{ formacion: nombreFormacion\(posiciones, lineas\) \|\| formacion \}\)/)
  assert.match(src, /codigo === p\.codigo && posiciones\[id\]/)
  assert.doesNotMatch(src, /top: '50%', borderTop/)
  assert.match(src, /role="slider"/)
})
