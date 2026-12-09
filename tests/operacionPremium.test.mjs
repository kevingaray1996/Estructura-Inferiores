import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { soloLogica } from './helpers/soloLogica.mjs'

const base = '9701a2c2c551a433d757547b61584a6c9fcec88a'
const leer = p => readFileSync(p, 'utf8').replaceAll('\r', '')
test('Asistencia sigue guardando, con cola offline y sin pasar lista a las no disponibles', () => {
  const src = leer('src/components/AsistenciaSection.jsx')
  assert.match(src, /from\('asistencias'\)\.upsert\(filas, \{ onConflict: 'fecha,jugador_id' \}\)/)
  assert.match(src, /agregarPendiente\(\{ tipo: 'asistencia'/)
  assert.match(src, /sincronizarPendientes\(supabase\)/)
  assert.match(src, /separarPlantel\(jugadores\)/)
  assert.match(src, /activas\.map\(\(j\) => j\.id\)\.filter\(\(id\) => !asistencias\[id\]\)/)
  assert.match(src, /EncabezadoSeccion/)
})
test('Etapa 3 preserva estado, consultas, permisos, offline y handlers de Planificación', () => {
  for (const nombre of ['PlanificacionSection']) {
    const ruta = `src/components/${nombre}.jsx`
    const actual = leer(ruta)
    const previo = execFileSync('git', ['show', `${base}:${ruta}`], { encoding: 'utf8' }).replaceAll('\r', '')
    const inicio = nombre === 'AsistenciaSection' ? 'const ESTADOS' : 'const fechaTexto'
    const final = nombre === 'AsistenciaSection' ? '\n  return (\n    <div className=' : '\n  return <div className="planificacion'
    const logica = s => s.slice(s.indexOf(inicio), s.indexOf(final))
    assert.ok(actual.indexOf(final) > actual.indexOf(inicio))
    assert.ok(logica(actual).length > 1000)
    assert.equal(soloLogica(logica(actual)), soloLogica(logica(previo)))
    assert.match(actual, /EncabezadoSeccion/)
  }
})
test('Asistencia ofrece estados seleccionables accesibles y listado adaptable', () => {
  assert.match(leer('src/components/asistencia/FilaAsistencia.jsx'), /aria-pressed=\{estado === 'presente'\}/)
  const css = leer('src/components/asistenciaPremium.css')
  assert.match(css, /max-width: 900px/)
  assert.match(css, /focus-visible/)
  assert.match(css, /prefers-reduced-motion/)
})
test('Semana conserva siete días sin anchura mínima que fuerce desplazamiento horizontal', () => {
  assert.match(leer('src/components/PlanificacionSection.jsx'), /length: 7/)
  const css = leer('src/components/planificacion.css')
  assert.match(css, /repeat\(7,minmax\(0,1fr\)\)/)
  for (const ancho of [1200, 900, 600]) assert.ok(css.includes(`max-width: ${ancho}px`))
  assert.doesNotMatch(css, /overflow-x: auto/)
})
