// Resumen de salud de la ficha (src/utils/resumenSalud.js). Datos inventados.
import test from 'node:test'
import assert from 'node:assert/strict'
import { nivelBienestar, nivelCarga, resumenSalud } from '../src/utils/resumenSalud.js'

const HOY = '2026-11-29'
const lesion = (extra = {}) => ({ id: 'l1', fecha: '2026-11-20', zona_corporal: 'tobillo', lateralidad: 'derecha', tipo_incidencia: 'lesion_informada', estado_seguimiento: 'seguimiento', recuperado: false, impide_jugar: true, fase_retorno: 'kinesiologia', fecha_fase: '2026-11-25', fecha_estimada_alta: '2026-12-10', ...extra })

test('Sin datos: todo vacío y sin romper', () => {
  const r = resumenSalud({ jugadora: { id: 'a', estado: 'disponible' }, hoy: HOY })
  assert.equal(r.situacion.puedeJugar, true)
  assert.deepEqual(r.situacion.activas, [])
  assert.equal(r.cuerpo.peso, null)
  assert.equal(r.bienestar.nivel, 'sin_datos')
  assert.equal(r.carga.nivel, 'sin_datos')
  assert.equal(r.antecedentes.lesiones, 0)
})

test('Situación: lesionada con etapa y vuelta estimada', () => {
  const r = resumenSalud({ jugadora: { id: 'a', estado: 'lesionado', estado_detalle: 'Lesión informada' }, fichas: [lesion()], hoy: HOY })
  assert.equal(r.situacion.puedeJugar, false)
  assert.equal(r.situacion.activas.length, 1)
  assert.equal(r.situacion.activas[0].fase, 'Kinesiología')
  assert.match(r.situacion.activas[0].donde, /Tobillo/)
  assert.equal(r.situacion.vueltaEstimada, '2026-12-10')
  assert.equal(r.situacion.vueltaVencida, false)
  const vencida = resumenSalud({ jugadora: { id: 'a', estado: 'lesionado' }, fichas: [lesion({ fecha_estimada_alta: '2026-11-25' })], hoy: HOY })
  assert.equal(vencida.situacion.vueltaVencida, true)
})

test('Una resuelta no cuenta como activa pero sí como antecedente', () => {
  const resuelta = lesion({ id: 'l2', estado_seguimiento: 'resuelta', recuperado: true, fecha_resolucion: '2026-11-26' })
  const r = resumenSalud({ jugadora: { id: 'a', estado: 'disponible' }, fichas: [resuelta], hoy: HOY })
  assert.equal(r.situacion.activas.length, 0)
  assert.equal(r.antecedentes.lesiones, 1)
})

test('Cuerpo: último peso, altura y baja importante', () => {
  const r = resumenSalud({ jugadora: { id: 'a' }, nutricion: [{ fecha: '2026-10-15', peso: 60, altura: 162 }, { fecha: '2026-11-20', peso: 56.5, altura: 163 }], hoy: HOY })
  assert.equal(r.cuerpo.peso, 56.5)
  assert.equal(r.cuerpo.altura, 163)
  assert.equal(r.cuerpo.cambioKg, -3.5)
  assert.equal(r.cuerpo.bajaImportante, true)
  const estable = resumenSalud({ jugadora: { id: 'a' }, nutricion: [{ fecha: '2026-10-15', peso: 60 }, { fecha: '2026-11-20', peso: 59.5 }], hoy: HOY })
  assert.equal(estable.cuerpo.bajaImportante, false)
})

test('Bienestar: promedio de 2 semanas y semáforo por el peor', () => {
  const r = resumenSalud({ jugadora: { id: 'a' }, bienestar: [
    { fecha: '2026-11-28', sueno: 5, fatiga: 2, dolor_muscular: 1 },
    { fecha: '2026-11-27', sueno: 4, fatiga: 2, dolor_muscular: 1 },
    { fecha: '2026-10-01', sueno: 1, fatiga: 1, dolor_muscular: 1 },
  ], hoy: HOY })
  assert.equal(r.bienestar.dias, 2)
  assert.equal(r.bienestar.sueno, 4.5)
  assert.equal(r.bienestar.nivel, 'alerta')
  assert.equal(nivelBienestar({ sueno: 3, fatiga: 2, dolor: null }), 'atencion')
  assert.equal(nivelBienestar({ sueno: 2, fatiga: 2, dolor: 1 }), 'bien')
})

test('Carga por niveles', () => {
  assert.equal(nivelCarga(1.7), 'alta')
  assert.equal(nivelCarga(1.4), 'subiendo')
  assert.equal(nivelCarga(1.0), 'normal')
  assert.equal(nivelCarga(0.5), 'baja')
  assert.equal(nivelCarga(null), 'sin_datos')
})

test('Antecedentes: zona que se repite', () => {
  const m = (fecha) => ({ id: fecha, fecha, zona_corporal: 'rodilla', lateralidad: 'izquierda', tipo_incidencia: 'molestia', estado_seguimiento: 'resuelta', recuperado: true, fecha_resolucion: fecha })
  const r = resumenSalud({ jugadora: { id: 'a' }, fichas: [m('2026-07-01'), m('2026-09-01'), m('2026-11-01')], hoy: HOY })
  assert.equal(r.antecedentes.molestias, 3)
  assert.equal(r.antecedentes.repetidas.length, 1)
  assert.match(r.antecedentes.repetidas[0].texto, /Rodilla/)
})
