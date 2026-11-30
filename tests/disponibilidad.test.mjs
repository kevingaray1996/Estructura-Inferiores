// Disponibilidad para entrenar (src/utils/disponibilidad.js): lo que ve el cuerpo técnico, sin datos clínicos.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  NIVELES_DISPONIBILIDAD, agruparParaEntrenar, filaDisponibilidad, leerDisponibilidades, lineaDisponibilidad,
  resumenDisponibilidad, sugerirNivelDesdeFase, validarDisponibilidad,
} from '../src/utils/disponibilidad.js'

const HOY = '2026-11-30'

test('Los 4 niveles y la sugerencia según la etapa de la vuelta', () => {
  assert.deepEqual(Object.values(NIVELES_DISPONIBILIDAD), ['Entrena normal', 'Entrena con límites', 'Solo trabajo aparte', 'No entrena'])
  assert.equal(sugerirNivelDesdeFase('reposo'), 'no_entrena')
  assert.equal(sugerirNivelDesdeFase('kinesiologia'), 'aparte')
  assert.equal(sugerirNivelDesdeFase('vuelta_parcial'), 'limitada')
  assert.equal(sugerirNivelDesdeFase('alta'), 'normal')
  assert.equal(sugerirNivelDesdeFase(null), null)
})

test('Validación y fila a guardar', () => {
  assert.match(validarDisponibilidad({ nivel: 'otro' }), /Elegí/)
  assert.match(validarDisponibilidad({ nivel: 'limitada', nota: 'x'.repeat(141) }), /140/)
  assert.match(validarDisponibilidad({ nivel: 'limitada', vuelta_estimada: '10/12' }), /fecha/)
  assert.equal(validarDisponibilidad({ nivel: 'limitada', nota: 'sin contacto', vuelta_estimada: '2026-12-10' }), '')
  assert.deepEqual(filaDisponibilidad('j1', { nivel: 'limitada', nota: '  sin   contacto \n', vuelta_estimada: '2026-12-10' }),
    { jugador_id: 'j1', nivel: 'limitada', nota: 'sin contacto', vuelta_estimada: '2026-12-10' })
  assert.deepEqual(filaDisponibilidad('j1', { nivel: 'normal', nota: '', vuelta_estimada: '2026-12-10' }),
    { jugador_id: 'j1', nivel: 'normal', nota: null, vuelta_estimada: null }, 'Si entrena normal no queda fecha de vuelta')
})

test('Resumen: vuelta vencida, dato viejo y cambio reciente', () => {
  const base = { nivel: 'limitada', nota: 'sin contacto', vuelta_estimada: '2026-12-10', actualizado_en: '2026-11-29T15:00:00Z' }
  const r = resumenDisponibilidad({ ...base, nivel_anterior: 'no_entrena', cambio_en: '2026-11-29T15:00:00Z' }, HOY)
  assert.equal(r.etiqueta, 'Entrena con límites')
  assert.equal(r.semaforo, 'amarillo')
  assert.equal(r.vueltaEnDias, 10)
  assert.equal(r.vueltaVencida, false)
  assert.equal(r.desactualizada, false)
  assert.deepEqual(r.cambio, { de: 'No entrena', dias: 1 })
  const vieja = resumenDisponibilidad({ ...base, vuelta_estimada: '2026-11-20', actualizado_en: '2026-11-01T10:00:00Z' }, HOY)
  assert.equal(vieja.vueltaVencida, true)
  assert.equal(vieja.desactualizada, true)
  assert.equal(vieja.cambio, null)
  assert.equal(resumenDisponibilidad({ nivel: 'normal', vuelta_estimada: '2026-11-01', actualizado_en: '2026-01-01T00:00:00Z' }, HOY).desactualizada, false, 'Entrena normal nunca queda «vieja»')
  assert.equal(resumenDisponibilidad(null, HOY), null)
  assert.equal(resumenDisponibilidad({ nivel: 'cualquiera' }, HOY), null)
})

test('Hoy: solo las que no entrenan normal, de más a menos restringidas, solo del plantel visible', () => {
  const jugadoras = [{ id: 'a', apellido: 'Pérez', nombre: 'A' }, { id: 'b', apellido: 'Álvarez', nombre: 'B' }, { id: 'c', apellido: 'Gómez', nombre: 'C' }, { id: 'd', apellido: 'Ruiz', nombre: 'D' }]
  const filas = [
    { jugador_id: 'a', nivel: 'limitada', nota: 'sin sprints' },
    { jugador_id: 'b', nivel: 'no_entrena' },
    { jugador_id: 'c', nivel: 'normal' },
    { jugador_id: 'x', nivel: 'no_entrena' },
  ]
  const g = agruparParaEntrenar(jugadoras, filas, HOY)
  assert.deepEqual(g.map((x) => x.titulo), ['No entrena', 'Entrena con límites'])
  assert.deepEqual(g.map((x) => x.jugadoras.map((j) => j.jugadora.id)), [['b'], ['a']])
})

test('Línea para etiquetas chicas', () => {
  const r = resumenDisponibilidad({ nivel: 'limitada', nota: 'máximo 30 minutos', vuelta_estimada: '2026-12-10' }, HOY)
  assert.equal(lineaDisponibilidad(r, (f) => f.slice(5)), 'Entrena con límites · máximo 30 minutos · vuelve 12-10')
  assert.equal(lineaDisponibilidad(null), '')
})

test('Lectura tolerante: sin la tabla o sin permiso devuelve vacío', async () => {
  const falla = { from: () => ({ select: () => Promise.resolve({ data: null, error: { code: '42P01' } }) }) }
  assert.deepEqual(await leerDisponibilidades(falla), [])
  const explota = { from: () => { throw new Error('red') } }
  assert.deepEqual(await leerDisponibilidades(explota), [])
  assert.deepEqual(await leerDisponibilidades({ from: () => { throw new Error('no debe consultar') } }, []), [])
})

test('Privacidad: el módulo no toca diagnóstico ni fichas médicas', () => {
  const codigo = readFileSync(new URL('../src/utils/disponibilidad.js', import.meta.url), 'utf8')
  assert.doesNotMatch(codigo, /fichas_medicas|zona_corporal|\.descripcion/)
})

test('Conexiones: ficha, Hoy, Convocatoria y Perfil; el técnico solo recibe la tabla de disponibilidad', () => {
  const fuente = (r) => readFileSync(new URL('../' + r, import.meta.url), 'utf8')
  assert.match(fuente('src/components/MedicosSection.jsx'), /<DisponibilidadFicha key=\{jugadorSeleccionado\.id\}/)
  assert.match(fuente('src/utils/hoyDatos.js'), /agruparParaEntrenar\(jugadoras, disponibilidades/)
  assert.match(fuente('src/components/hoy/HoySection.jsx'), /<TarjetaParaEntrenar bloque=\{vigente\.plantel\}/)
  assert.match(fuente('src/components/ConvocarPartido.jsx'), /leerDisponibilidades\(supabase/)
  assert.match(fuente('src/components/PerfilJugador.jsx'), /disponibilidad=\{disponibilidad\}/)
  assert.match(fuente('src/components/perfil/DatosPerfil.jsx'), /Para entrenar/)
  // Lo que se muestra al cuerpo técnico sale de la tabla de disponibilidad, nunca de fichas médicas.
  for (const r of ['src/components/perfil/DatosPerfil.jsx', 'src/components/hoy/HoySection.jsx']) assert.doesNotMatch(fuente(r), /fichas_medicas/)
  assert.doesNotMatch(fuente('src/components/ConvocarPartido.jsx'), /fichas_medicas/)
})
