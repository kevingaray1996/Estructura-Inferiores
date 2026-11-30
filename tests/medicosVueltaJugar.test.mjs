// Médicos · Etapa 2: vuelta a jugar por etapas, días sin jugar, números del área, molestias repetidas y peso
// durante la lesión (src/utils/vueltaJugar.js) y su uso en la pantalla. Datos inventados.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { diasEntre, finAusencia, numerosArea, pesoDuranteLesion, resumenVuelta, textoVuelta, zonasRepetidas } from '../src/utils/vueltaJugar.js'

const HOY = '2026-11-29'
const base = { jugador_id: 'a', zona_corporal: 'rodilla', lateralidad: 'derecha', tipo_incidencia: 'lesion_informada', estado_seguimiento: 'seguimiento', recuperado: false }

test('Vuelta a jugar: etapa, días en la etapa, días sin jugar y vuelta estimada', () => {
  assert.equal(diasEntre('2026-11-01', '2026-11-29'), 28)
  const r = resumenVuelta({ ...base, fecha: '2026-11-01', impide_jugar: true, fase_retorno: 'kinesiologia', fecha_fase: '2026-11-20', fecha_estimada_alta: '2026-12-09' }, HOY)
  assert.deepEqual([r.nombreFase, r.diasEnFase, r.diasAfuera, r.vueltaEnDias, r.vueltaVencida], ['Kinesiología', 9, 28, 10, false])
  assert.equal(textoVuelta(r), 'Kinesiología hace 9 días · 28 días sin jugar · vuelta estimada en 10 días')
  const vencida = resumenVuelta({ ...base, fecha: '2026-11-01', fecha_estimada_alta: '2026-11-25' }, HOY)
  assert.equal(vencida.vueltaVencida, true)
  assert.match(textoVuelta(vencida), /vencida hace 4 días/)
  // El alta deportiva cierra los días sin jugar aunque el seguimiento siga abierto.
  const alta = { ...base, fecha: '2026-11-01', impide_jugar: true, fase_retorno: 'alta', fecha_fase: '2026-11-15', fecha_estimada_alta: '2026-11-20' }
  assert.equal(finAusencia(alta, HOY), '2026-11-15')
  assert.equal(textoVuelta(resumenVuelta(alta, HOY)), 'Alta deportiva · 14 días afuera')
  // Sin impide_jugar no cuenta días sin jugar.
  assert.equal(resumenVuelta({ ...base, fecha: '2026-11-01' }, HOY).diasAfuera, null)
})

test('Números del área: días sin jugar sin contar dos veces, por zona y por categoría, período', () => {
  const jugadoras = [
    { id: 'a', estado: 'lesionado', categorias: { nombre: 'Cuarta' } },
    { id: 'b', estado: 'disponible', categorias: { nombre: 'Quinta' } },
  ]
  const fichas = [
    // Dos situaciones a la vez de la misma jugadora: del 1 al 21 de noviembre, 20 días (no 30).
    { ...base, id: 1, fecha: '2026-11-01', impide_jugar: true, fase_retorno: 'alta', fecha_fase: '2026-11-21' },
    { ...base, id: 2, fecha: '2026-11-11', impide_jugar: true, zona_corporal: 'tobillo', lateralidad: 'izquierda', fase_retorno: 'alta', fecha_fase: '2026-11-21' },
    { ...base, id: 3, jugador_id: 'b', fecha: '2026-10-01', tipo_incidencia: 'molestia', zona_corporal: 'tobillo', lateralidad: 'izquierda', estado_seguimiento: 'resuelta', recuperado: true, fecha_resolucion: '2026-10-05' },
    { ...base, id: 4, jugador_id: 'z', fecha: '2026-11-01', impide_jugar: true }, // otra categoría (fuera del filtro)
    { ...base, id: 5, jugador_id: 'b', fecha: '2025-05-01', impide_jugar: true, estado_seguimiento: 'resuelta', recuperado: true, fecha_resolucion: '2025-05-11' },
  ]
  const anio = numerosArea(fichas, jugadoras, { desde: '2026-01-01', hasta: HOY })
  assert.deepEqual([anio.registros, anio.lesiones, anio.molestias, anio.diasPerdidos, anio.afuera], [3, 2, 1, 20, 1])
  assert.deepEqual(anio.porZona, [{ zona: 'Tobillos', cantidad: 2 }, { zona: 'Rodillas', cantidad: 1 }])
  assert.deepEqual(anio.porCategoria.map((c) => [c.categoria, c.registros, c.diasPerdidos]), [['Cuarta', 2, 20], ['Quinta', 1, 0]])
  const todo = numerosArea(fichas, jugadoras, { hasta: HOY })
  assert.equal(todo.registros, 4)
  assert.equal(todo.diasPerdidos, 30, '20 de este año + 10 de 2025')
})

test('Molestia repetida: 3 o más en la misma zona y lado en 6 meses', () => {
  const f = (fecha, lado = 'derecha') => ({ ...base, tipo_incidencia: 'molestia', zona_corporal: 'tobillo', lateralidad: lado, fecha })
  const r = zonasRepetidas([f('2026-07-01'), f('2026-09-01'), f('2026-11-20'), f('2026-11-21', 'izquierda'), f('2026-01-01')], HOY)
  assert.equal(r.length, 1)
  assert.deepEqual([r[0].texto, r[0].cantidad, r[0].ultima], ['Tobillos (derecha)', 3, '2026-11-20'])
  assert.equal(zonasRepetidas([f('2026-07-01'), f('2026-09-01')], HOY).length, 0)
})

test('Peso durante la lesión: último antes del inicio contra el último después', () => {
  const nutricion = [{ fecha: '2026-09-01', peso: 57 }, { fecha: '2026-10-28', peso: 58.5 }, { fecha: '2026-11-25', peso: 60 }, { fecha: '2026-11-26', peso: null }]
  assert.deepEqual(pesoDuranteLesion({ fecha: '2026-11-01' }, nutricion), { antes: 58.5, fechaAntes: '2026-10-28', despues: 60, fechaDespues: '2026-11-25', diferencia: 1.5 })
  assert.equal(pesoDuranteLesion({ fecha: '2026-12-01' }, nutricion), null, 'Sin peso después, no se muestra')
})

test('Pantalla: funciona antes y después de correr el SQL, y no carga la librería de PDF', () => {
  const med = readFileSync('src/components/MedicosSection.jsx', 'utf8')
  assert.match(med, /select\('fase_retorno,fecha_fase,impide_jugar'\)\.limit\(0\)/, 'Detecta si la base ya tiene las columnas')
  assert.match(med, /estructurada && vueltaDisponible \?/, 'Sin las columnas no las manda')
  assert.match(med, /Vuelta a jugar/)
  assert.match(med, /Números del área/)
  assert.doesNotMatch(med, /utils\/pdf\/estilo/)
})
