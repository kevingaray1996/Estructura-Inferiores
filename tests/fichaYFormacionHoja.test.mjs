import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const leer = (p) => readFileSync(p, 'utf8').replaceAll('\r', '')

test('la ficha de la jugadora sube como hoja sobre la lista y se cierra volviendo a la lista', () => {
  const src = leer('src/components/PlantelSection.jsx')
  assert.match(src, /<HojaInferior abierta=\{vista === 'perfil'\} onCerrar=\{volver\}[^>]*completa>/)
  assert.match(src, /<ListaJugadores/)
  assert.doesNotMatch(src, /if \(vista === 'perfil'\) \{\s*return/)
})

test('la hoja se cierra con Esc, tocando afuera, con la X y bajando la rayita', () => {
  const src = leer('src/components/ui/HojaInferior.jsx')
  assert.match(src, /e\.key === 'Escape'/)
  assert.match(src, /onClick=\{onCerrar\}/)
  assert.match(src, /bajada\.current > 90/)
  assert.match(src, /aria-modal="true"/)
  assert.match(leer('src/components/ui/hojaInferior.css'), /prefers-reduced-motion/)
})

test('la Formación muestra los puestos vacíos y deja elegir jugadora desde la hoja, sin tocar el arrastre', () => {
  const src = leer('src/components/ConvocarPartido.jsx')
  assert.match(src, /puestosVacios\.map/)
  assert.match(src, /<HojaInferior/)
  assert.match(src, /ponerEnPuesto\(c\.jugadorId, puestoAbierto\)/)
  // el arrastre y el guardado de posiciones siguen igual
  assert.match(src, /onPointerDown=\{\(e\) => iniciarArrastre\(e, c\.jugadorId\)\}/)
  assert.match(src, /posicion_cancha: pos \? `\$\{pos\.x\.toFixed\(2\)\},\$\{pos\.y\.toFixed\(2\)\}` : null/)
})
