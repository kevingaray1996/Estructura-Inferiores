// Médicos, etapa 1: la lesión del mapa puede marcar a la jugadora como Lesionada en toda la app (solo Coordinación,
// que es quien puede cambiar el estado en la base), los errores se avisan y Nutrición vuelve a mostrarse.
// Datos inventados.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { COLORES_CORPORALES, cambioDisponibilidad, coincideBusqueda, detalleDisponibilidad, nombreTipo, otrasActivas, puedeCambiarDisponibilidad } from '../src/utils/mapaCorporal.js'

test('Disponibilidad desde el mapa: solo cambia si hace falta', () => {
  assert.deepEqual(cambioDisponibilidad({ estadoActual: 'disponible', noDisponible: true, detalle: 'Rodillas (derecha)' }), { estado: 'lesionado', estado_detalle: 'Rodillas (derecha)' })
  assert.deepEqual(cambioDisponibilidad({ estadoActual: 'lesionado', noDisponible: false }), { estado: 'disponible', estado_detalle: null })
  assert.equal(cambioDisponibilidad({ estadoActual: 'lesionado', noDisponible: true }), null, 'Ya estaba lesionada')
  assert.equal(cambioDisponibilidad({ estadoActual: 'disponible', noDisponible: false }), null)
  assert.equal(cambioDisponibilidad({ estadoActual: 'suspendido', noDisponible: false }), null, 'No pisa una suspensión')
  assert.equal(puedeCambiarDisponibilidad({ rol: 'coordinacion' }), true)
  for (const rol of ['medico', 'preparador_fisico', 'tecnico']) assert.equal(puedeCambiarDisponibilidad({ rol }), false, rol)
})

test('Detalle, situaciones activas, tipo y buscador', () => {
  assert.equal(detalleDisponibilidad({ zona_corporal: 'rodilla', lateralidad: 'derecha', descripcion: ' Golpe en el partido ' }), 'Rodillas (derecha) · Golpe en el partido')
  assert.equal(detalleDisponibilidad({ zona_corporal: 'lumbar', lateralidad: 'central', descripcion: '' }), 'Zona lumbar')
  assert.equal(detalleDisponibilidad({}), 'Lesión')
  const fichas = [
    { id: 'a', zona_corporal: 'tobillo', lateralidad: 'izquierda', tipo_incidencia: 'molestia', estado_seguimiento: 'seguimiento', descripcion: 'Esguince leve' },
    { id: 'b', zona_corporal: 'rodilla', lateralidad: 'derecha', tipo_incidencia: 'lesion_informada', estado_seguimiento: 'resuelta', recuperado: true },
    { id: 'c', descripcion: 'Contractura', recuperado: false },
  ]
  assert.deepEqual(otrasActivas(fichas, 'a').map((f) => f.id), ['c'])
  assert.equal(nombreTipo('molestia'), 'Molestia')
  assert.equal(nombreTipo(null), 'Registro anterior')
  assert.deepEqual(fichas.filter((f) => coincideBusqueda(f, 'tobillo')).map((f) => f.id), ['a'])
  assert.deepEqual(fichas.filter((f) => coincideBusqueda(f, 'lesion')).map((f) => f.id), ['b'], 'Busca por tipo sin tildes')
  assert.deepEqual(fichas.filter((f) => coincideBusqueda(f, 'ESGUINCE')).map((f) => f.id), ['a'])
  assert.equal(COLORES_CORPORALES.antecedente, 'var(--ui-texto)', 'Sin violeta: colores del club')
})

test('Pantallas: avisan los errores, textos en femenino y botones para el dedo', () => {
  const med = readFileSync('src/components/MedicosSection.jsx', 'utf8')
  assert.match(med, /No puede entrenar ni jugar/)
  assert.match(med, /\.from\('jugadores'\)\.update\(cambio\)\.eq\('id', id\)\.select\('id'\)/, 'Confirma que la base guardó el estado')
  assert.match(med, /\.from\('fichas_medicas'\)\.delete\(\)\.eq\('id', fichaId\)\.select\('id'\)/)
  assert.doesNotMatch(med, /Estado del jugador|'Lesionado'|Agregar jugador'|Seleccionar jugador\.|✏️|🗑/)
  assert.doesNotMatch(med, /no cambian la disponibilidad/)
  assert.match(med, /minHeight: 40/)
  const nut = readFileSync('src/components/NutricionSection.jsx', 'utf8')
  assert.match(nut, /\.from\('fichas_nutricion'\)\.delete\(\)\.eq\('id', fichaId\)\.select\('id'\)/)
  assert.match(nut, /link_informe: linkInforme\.trim\(\) \|\| null/)
  assert.match(nut, /puedeVerMedicos\(props\.perfil\)/, 'Un técnico no ve peso ni altura')
  assert.doesNotMatch(nut, /✏️|🗑|var\(--ui-alerta\)|COLORES\.exito/)
  assert.match(readFileSync('src/App.jsx', 'utf8'), /<NutricionSection\s+perfil=\{perfil\}/)
  assert.doesNotMatch(readFileSync('src/config/visibilidadSecciones.js', 'utf8'), /nutricion/)
})
