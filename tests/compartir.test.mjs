// Etapa 6, compartir con jugadoras: vencimiento en hora de Argentina, «Disponible hasta…», grupos por posición, lo que
// se manda a la base, mensajes de error, seguimiento y marca de agua. Lógica pura.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CAMBIO_MARCA, PLAZO_POR_DEFECTO, alternarGrupo, clipsParaCompartir, estadoJugadora, fechaArgentina, fechaValida, gruposPosicion, lugarMarca,
  mensajeError, sumarDias, textoVence, venceEn,
} from '../src/utils/analisis/compartir.js'

// Viernes 27/11/2026 a las 22:30 de Argentina = sábado 28/11 a la 1:30 UTC.
const AHORA = new Date('2026-11-28T01:30:00Z')

test('vencimiento: fin del día en Argentina, por días o por fecha', () => {
  assert.equal(fechaArgentina(AHORA), '2026-11-27', 'La fecha es la de Argentina, no la de UTC')
  assert.equal(sumarDias('2026-11-27', 7), '2026-12-04')
  assert.equal(venceEn({ dias: 7 }, AHORA), '2026-12-04T23:59:59-03:00')
  assert.equal(venceEn({}, AHORA), venceEn({ dias: PLAZO_POR_DEFECTO }, AHORA), 'Por defecto, 7 días')
  assert.equal(venceEn({ dias: 3 }, AHORA), '2026-11-30T23:59:59-03:00')
  assert.equal(venceEn({ fecha: '2026-12-05' }, AHORA), '2026-12-05T23:59:59-03:00')
  assert.equal(fechaValida('2026-11-27', AHORA), true)
  assert.equal(fechaValida('2026-11-26', AHORA), false)
  assert.equal(fechaValida('2027-03-01', AHORA), false, 'Más de 60 días')
  assert.equal(fechaValida('mañana', AHORA), false)
})

test('«Disponible hasta…»: hoy, mañana, el día de la semana o con fecha si es lejos', () => {
  assert.equal(textoVence('2026-11-27T23:59:59-03:00', AHORA), 'Disponible hasta hoy a la noche')
  assert.equal(textoVence('2026-11-28T23:59:59-03:00', AHORA), 'Disponible hasta mañana')
  assert.equal(textoVence('2026-12-04T23:59:59-03:00', AHORA), 'Disponible hasta el viernes 4')
  assert.equal(textoVence('2026-12-10T23:59:59-03:00', AHORA), 'Disponible hasta el jueves 10')
  assert.equal(textoVence('2026-12-12T23:59:59-03:00', AHORA), 'Disponible hasta el sábado 12/12', 'A más de dos semanas, con el mes')
  assert.equal(textoVence('cualquiera', AHORA), '')
})

test('grupos por posición (las equivalencias del Plantel) y elegir o sacar un grupo entero', () => {
  const plantel = [
    { id: 'a', posicion: 'Arquero' }, { id: 'b', posicion: 'Defensor central' }, { id: 'c', posicion: 'Lateral izquierdo' },
    { id: 'd', posicion: 'Volante ofensivo' }, { id: 'e', posicion: 'Delantero centro' }, { id: 'f', posicion: null },
  ]
  assert.deepEqual(gruposPosicion(plantel).map((g) => [g.nombre, g.ids]), [['Arqueras', ['a']], ['Defensoras', ['b', 'c']], ['Volantes', ['d']], ['Delanteras', ['e']]])
  assert.deepEqual(alternarGrupo(['a'], ['b', 'c']).sort(), ['a', 'b', 'c'])
  assert.deepEqual(alternarGrupo(['a', 'b', 'c'], ['b', 'c']), ['a'], 'Si ya estaban todas, las saca')
  assert.deepEqual(alternarGrupo(['b'], ['b', 'c']).sort(), ['b', 'c'], 'Si faltaba alguna, las suma')
})

test('lo que se manda a la base: el clip guardado de la playlist, su video y su rango; sin video, no va', () => {
  const r = clipsParaCompartir([
    { filaId: 'f1', videoId: 'abcdefghijk', inicio: 10, fin: 18, etiqueta: 'Salida', partido: 'vs Estrella del Sur', minuto: "1T 3'", nota: 'secreta', eventoId: 'e1' },
    { filaId: 'f2', videoId: '', inicio: 10, fin: 18 },
    { videoId: 'abcdefghijk', inicio: 10, fin: 18 },
  ])
  assert.deepEqual(r.clips, [{ id: 'f1', video_id: 'abcdefghijk', inicio: 10, fin: 18, etiqueta: 'Salida', partido: 'vs Estrella del Sur', minuto: "1T 3'" }])
  assert.equal(r.faltan.length, 2)
  assert.doesNotMatch(JSON.stringify(r.clips), /secreta|e1/, 'La nota y la acción las toma la base, no la pantalla')
})

test('mensajes de error, seguimiento y marca de agua', () => {
  assert.match(mensajeError({ message: 'sin_permiso' }), /Solo coordinación/)
  assert.match(mensajeError({ message: 'jugadoras_invalidas' }), /al menos una jugadora/)
  assert.match(mensajeError({ message: 'vencimiento_invalido' }), /entre mañana y 60 días/)
  assert.match(mensajeError({ message: 'clips_invalidos' }), /falta el video de YouTube/)
  assert.match(mensajeError({ message: 'Failed to fetch' }), /Revisá la conexión/)
  assert.deepEqual(estadoJugadora({ vistos: 0 }, 4), { vio: false, porcentaje: 0, texto: 'No la vio' })
  assert.deepEqual(estadoJugadora({ vistos: 2 }, 4), { vio: true, porcentaje: 50, texto: '50 % (2 de 4)' })
  assert.deepEqual(lugarMarca(0), lugarMarca(CAMBIO_MARCA - 0.1), 'Se queda quieta 7 segundos')
  assert.notDeepEqual(lugarMarca(0), lugarMarca(CAMBIO_MARCA), 'Después cambia de lugar')
})
