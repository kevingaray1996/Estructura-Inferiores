// Informes de salud en PDF (src/utils/generarSaludPDF.js y utils/pdf/contenidoSalud.js): el de una jugadora con
// observaciones y el del área. Datos inventados. Sin letras: sale con Helvetica y el texto se lee.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { datosInformeArea, datosInformeJugadora, desdePeriodo, fechaISOaCorta } from '../src/utils/pdf/contenidoSalud.js'
import { generarInformeMedicoAreaPDF, generarInformeSaludJugadoraPDF } from '../src/utils/generarSaludPDF.js'
import { resumenSalud } from '../src/utils/resumenSalud.js'
import { resumenDisponibilidad } from '../src/utils/disponibilidad.js'

const HOY = '2026-11-29'
const OPC = { recursos: { letras: null, escudo: null }, fecha: new Date(2026, 10, 29), guardar: false }
const LUCIA = { id: 'j1', nombre: 'Lucía', apellido: 'Morales', posicion: 'Mediocampista', dorsal: 8, estado: 'lesionado', categorias: { nombre: 'Primera' } }
const ANA = { id: 'j2', nombre: 'Ana', apellido: 'Arce', estado: 'disponible', categorias: { nombre: 'Cuarta' } }
const FICHAS = [
  { id: 'f1', jugador_id: 'j1', fecha: '2026-11-20', zona_corporal: 'tobillo', lateralidad: 'derecha', tipo_incidencia: 'lesion_informada', estado_seguimiento: 'seguimiento', recuperado: false, impide_jugar: true, fase_retorno: 'kinesiologia', fecha_fase: '2026-11-25', fecha_estimada_alta: '2026-12-10', descripcion: 'Torsión en el segundo tiempo del partido. Hinchazón leve; hielo y control en 48 horas.', link_informe: 'https://ejemplo.test/informe' },
  { id: 'f2', jugador_id: 'j1', fecha: '2026-06-01', zona_corporal: 'rodilla', lateralidad: 'izquierda', tipo_incidencia: 'molestia', estado_seguimiento: 'resuelta', recuperado: true, fecha_resolucion: '2026-06-10', descripcion: 'Molestia al bajar escaleras.' },
  { id: 'f3', jugador_id: 'j2', fecha: '2026-03-01', zona_corporal: 'rodilla', lateralidad: 'izquierda', tipo_incidencia: 'molestia', estado_seguimiento: 'resuelta', recuperado: true, fecha_resolucion: '2026-03-05', descripcion: '' },
]
const NUTRI = [{ fecha: '2026-10-01', peso: 60, altura: 165 }, { fecha: '2026-11-15', peso: 56.5, altura: 165 }]
const propias = FICHAS.filter((f) => f.jugador_id === 'j1')
const resumen = resumenSalud({ jugadora: LUCIA, fichas: propias, nutricion: NUTRI, hoy: HOY })
const disponibilidad = resumenDisponibilidad({ nivel: 'aparte', nota: 'Gimnasio y kinesiología', vuelta_estimada: '2026-12-10', actualizado_en: '2026-11-28T10:00:00Z' }, HOY)
const texto = (doc) => doc.output()

test('Fechas y períodos', () => {
  assert.equal(fechaISOaCorta('2026-11-05'), '05/11/2026')
  assert.equal(fechaISOaCorta(null), '')
  assert.equal(desdePeriodo('anio', HOY), '2026-01-01')
  assert.equal(desdePeriodo('90', HOY), '2026-08-31')
  assert.equal(desdePeriodo('todo', HOY), undefined)
})

test('Jugadora: tarjetas, situación, cuerpo e historial con observaciones, de la más reciente a la más antigua', () => {
  const d = datosInformeJugadora({ jugadora: LUCIA, fichas: propias, resumen, nutricion: NUTRI, disponibilidad, hoy: HOY })
  assert.equal(d.nombre, 'Morales, Lucía')
  assert.equal(d.tarjetas[0].valor, 'No juega')
  assert.equal(d.tarjetas[1].valor, 'Solo trabajo aparte')
  assert.match(d.tarjetas[1].nota, /10\/12\/2026/)
  assert.equal(d.situacion.length, 1)
  assert.match(d.situacion[0].detalle, /Etapa: Kinesiología/)
  assert.deepEqual(d.cuerpo.tarjetas.map((t) => t.etiqueta), ['Peso', 'Altura', 'Cambio de peso (2 meses)'])
  assert.match(d.cuerpo.aviso, /Bajó de peso/)
  assert.deepEqual(d.historial.map((h) => h.titulo), ['20/11/2026 · Tobillos (derecha)', '01/06/2026 · Rodillas (izquierda)'])
  assert.match(d.historial[0].texto, /Torsión en el segundo tiempo/)
  assert.equal(d.historial[0].grave, true)
  assert.equal(d.historial[1].abierta, false)
  assert.match(d.historial[0].detalle, /Tiene informe adjunto/)
  assert.doesNotMatch(JSON.stringify(d), /ejemplo\.test/, 'El link no se imprime')
})

test('Jugadora sin datos: sin romper', () => {
  const vacio = resumenSalud({ jugadora: ANA, fichas: [], hoy: HOY })
  const d = datosInformeJugadora({ jugadora: ANA, fichas: [], resumen: vacio, hoy: HOY })
  assert.equal(d.tarjetas[0].valor, 'Puede jugar')
  assert.equal(d.tarjetas[1].valor, 'Sin cargar')
  assert.deepEqual(d.historial, [])
  assert.deepEqual(d.cuerpo.tarjetas, [])
})

test('PDF de la jugadora: se arma, es confidencial y trae las observaciones', async () => {
  const doc = await generarInformeSaludJugadoraPDF({ jugadora: LUCIA, fichas: propias, resumen, nutricion: NUTRI, disponibilidad, hoy: HOY }, OPC)
  const t = texto(doc)
  assert.ok(doc.getNumberOfPages() >= 1)
  assert.match(t, /MORALES, LUC/i)
  assert.match(t, /Torsi.n en el segundo tiempo/)
  assert.match(t, /CONFIDENCIAL/)
  assert.match(t, /Historial de lesiones/i)
})

test('PDF de la jugadora: una observación larguísima no rompe y pasa de página', async () => {
  const largo = Array.from({ length: 400 }, (_, i) => `palabra${i}`).join(' ')
  const fichas = [{ ...propias[0], descripcion: largo }, ...Array.from({ length: 12 }, (_, i) => ({ ...propias[1], id: `x${i}`, fecha: `2026-0${(i % 9) + 1}-15`, descripcion: 'Control de rutina.' }))]
  const r = resumenSalud({ jugadora: LUCIA, fichas, hoy: HOY })
  const doc = await generarInformeSaludJugadoraPDF({ jugadora: LUCIA, fichas, resumen: r, hoy: HOY }, OPC)
  assert.ok(doc.getNumberOfPages() >= 2)
})

test('Área: números del período, zonas, categorías, repetidas y quiénes están afuera', () => {
  const repetidas = ['2026-06-15', '2026-08-01', '2026-09-15'].map((fecha, i) => ({ id: `r${i}`, jugador_id: 'j2', fecha, zona_corporal: 'tobillo', lateralidad: 'derecha', tipo_incidencia: 'molestia', estado_seguimiento: 'resuelta', recuperado: true, fecha_resolucion: fecha }))
  const d = datosInformeArea({ fichas: [...FICHAS, ...repetidas], jugadores: [LUCIA, ANA], periodo: 'anio', hoy: HOY })
  assert.equal(d.tarjetas[0].etiqueta, 'Registros')
  assert.equal(d.tarjetas[0].valor, '6')
  assert.equal(d.tarjetas[3].valor, '1')
  assert.ok(d.zonas.some(([z]) => z === 'Tobillos'))
  assert.deepEqual(d.categorias.map((c) => c[0]).sort(), ['Cuarta', 'Primera'])
  assert.equal(d.repetidas.length, 1)
  assert.equal(d.repetidas[0][0], 'Arce, Ana')
  assert.deepEqual(d.afuera[0].slice(0, 3), ['Morales, Lucía', 'Primera', 'Kinesiología'])
  assert.equal(d.afuera[0][3], '10/12/2026')
})

test('PDF del área: se arma, también sin datos', async () => {
  const doc = await generarInformeMedicoAreaPDF({ fichas: FICHAS, jugadores: [LUCIA, ANA], periodo: '90', categoria: 'Primera', hoy: HOY }, OPC)
  assert.match(texto(doc), /CONFIDENCIAL/)
  assert.match(texto(doc), /Afuera hoy/i)
  const vacio = await generarInformeMedicoAreaPDF({ fichas: [], jugadores: [], periodo: 'todo', hoy: HOY }, OPC)
  assert.ok(vacio.getNumberOfPages() >= 1)
})

test('Privacidad: el generador de informes no está conectado a pantallas del cuerpo técnico', () => {
  const lee = (r) => readFileSync(new URL('../' + r, import.meta.url), 'utf8')
  for (const r of ['src/components/hoy/HoySection.jsx', 'src/components/ConvocarPartido.jsx', 'src/components/perfil/DatosPerfil.jsx']) {
    assert.doesNotMatch(lee(r), /generarSaludPDF|generarInformeSaludJugadoraPDF|generarInformeMedicoAreaPDF/, r)
  }
})

test('Conexión: botones en la ficha y en la lista de Médicos, por herramientasDiferidas (PDF diferido)', () => {
  const lee = (r) => readFileSync(new URL('../' + r, import.meta.url), 'utf8')
  const pantalla = lee('src/components/MedicosSection.jsx')
  assert.match(pantalla, /Informe de salud \(PDF\)/)
  assert.match(pantalla, /Informe del área \(PDF\)/)
  assert.match(pantalla, /from '\.\.\/utils\/herramientasDiferidas'/)
  assert.doesNotMatch(pantalla, /from '\.\.\/utils\/generarSaludPDF'/)
  assert.match(lee('src/utils/herramientasDiferidas.js'), /generarInformeSaludJugadoraPDF = diferida/)
})
