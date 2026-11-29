// PDF de plantel, citación, estadísticas de la temporada y asistencia con el estilo único (etapa 2 de
// docs/pdf-estilo.md): qué muestran (src/utils/pdf/contenidoPlanilla.js) y que cada uno se arme con sus datos.
// Datos inventados. Sin letras: sale con Helvetica y el texto se lee.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  armarCitacion, cada90, fechaPartido, horaPartido, lineaDe, posicionEnCancha, resumenAsistencia, resumenEstadisticas, resumenPlantel, textoLider,
} from '../src/utils/pdf/contenidoPlanilla.js'
import { generarPlantelPDF } from '../src/utils/generarPlantelPDF.js'
import { armarCitacionPDF } from '../src/utils/generarCitacion.js'
import { armarEstadisticasPDF } from '../src/utils/generarEstadisticasPDF.js'
import { armarAsistenciaPDF } from '../src/utils/generarAsistenciaPDF.js'

const OPC = { recursos: { letras: null, escudo: null }, fecha: new Date(2026, 10, 29), guardar: false }
const texto = (doc) => doc.output()
const paginas = (doc) => doc.getNumberOfPages()

const PLANTEL = [
  { id: 'a', nombre: 'Ana', apellido: 'Arce', posicion: 'Arquero', estado: 'disponible' },
  { id: 'b', nombre: 'Bea', apellido: 'Benítez', posicion: 'Lateral derecho', estado: 'lesionado' },
  { id: 'c', nombre: 'Caro', apellido: 'Castro', posicion: 'Defensor central' },
  { id: 'd', nombre: 'Dani', apellido: 'Díaz', posicion: 'Delantero centro', estado: 'suspendido' },
  { id: 'e', nombre: 'Eva', apellido: 'Esquivel', posicion: '' },
]

test('Plantel: por línea como la pantalla, dorsal primero, estados y conteos', () => {
  assert.deepEqual(lineaDe('Lateral izquierdo'), { linea: 'defensoras', abreviatura: 'LI' })
  assert.deepEqual(lineaDe('  arquero '), { linea: 'arqueras', abreviatura: 'ARQ' })
  assert.deepEqual(lineaDe('Líbero'), { linea: 'sin_posicion', abreviatura: '' })
  const r = resumenPlantel(PLANTEL, { dorsales: { c: 2, b: 4 }, estadisticas: { b: { minutos: 450, goles: 1 } } })
  assert.deepEqual(r.lineas.map((l) => [l.titulo, l.jugadoras.map((j) => j.jugadora.apellido)]), [
    ['Arqueras', ['Arce']], ['Defensoras', ['Castro', 'Benítez']], ['Delanteras', ['Díaz']], ['Sin posición asignada', ['Esquivel']],
  ])
  // Sin estado cargado cuenta como disponible (como en la pantalla).
  assert.deepEqual([r.total, r.disponibles, r.lesionadas, r.noDisponibles], [5, 3, 1, 1])
  const bea = r.lineas[1].jugadoras[1]
  assert.deepEqual([bea.dorsal, bea.minutos, bea.goles, bea.estado.texto], [4, 450, 1, 'Lesionada'])
})

test('Citación: titulares de atrás hacia adelante, suplentes por dorsal y posiciones inválidas fuera de la cancha', () => {
  const cit = armarCitacion([
    { jugador_id: '9', dorsal: 9, titular: true, posicion_cancha: '50,15', jugadores: { apellido: 'Paz' } },
    { jugador_id: '1', dorsal: 1, titular: true, posicion_cancha: '50,92', jugadores: { apellido: 'Arce' } },
    { jugador_id: '4', dorsal: 4, titular: true, posicion_cancha: 'mal', jugadores: { apellido: 'Sosa' } },
    { jugador_id: '18', dorsal: 18, titular: false, jugadores: { apellido: 'Vega' } },
    { jugador_id: '12', dorsal: 12, titular: false, jugadores: { apellido: 'Gómez' } },
  ])
  assert.deepEqual(cit.titulares.map((c) => c.dorsal), [1, 9, 4])
  assert.deepEqual(cit.suplentes.map((c) => c.dorsal), [12, 18])
  assert.equal(cit.enCancha.length, 2)
  assert.equal(posicionEnCancha({ titular: false, posicion_cancha: '1,2' }), null)
  assert.equal(fechaPartido('2026-11-29'), 'Domingo 29/11')
  assert.equal(fechaPartido(null), '—')
  assert.equal(horaPartido('15:30:00'), '15:30 hs')
})

test('Estadísticas: orden por minutos, líderes con empates y G+A cada 90 solo con 180 minutos', () => {
  assert.equal(cada90(3, 270), 1)
  assert.equal(cada90(3, 179), null)
  const filas = [
    { nombre: 'Ana', apellido: 'Arce', partidos: 10, titularidades: 10, minutos: 900, goles: 0, asistencias: 1, amarillas: 1, rojas: 0 },
    { nombre: 'Bea', apellido: 'Benítez', partidos: 8, titularidades: 6, minutos: 600, goles: 5, asistencias: 2, amarillas: 0, rojas: 0 },
    { nombre: 'Caro', apellido: 'Castro', partidos: 2, titularidades: 0, minutos: 90, goles: 5, asistencias: 0, amarillas: 0, rojas: 1 },
  ]
  const r = resumenEstadisticas(filas)
  assert.deepEqual(r.ordenadas.map((f) => f.apellido), ['Arce', 'Benítez', 'Castro'])
  assert.deepEqual(r.goleadora.nombres, ['Benítez, Bea', 'Castro, Caro'])
  assert.deepEqual(textoLider(r.goleadora, 'goles'), { valor: '5', nota: 'Benítez, Bea y Castro, Caro' })
  assert.equal(r.filas[1][6], '1,05', '(5 + 2) × 90 / 600')
  assert.equal(r.filas[2][6], '—', 'Menos de 180 minutos')
  assert.equal(r.conPocosMinutos, 1)
  assert.deepEqual(r.totales, { partidos: 20, titularidades: 16, minutos: 1590, goles: 10, asistencias: 3, amarillas: 1, rojas: 1 })
  assert.deepEqual(textoLider(null), { valor: '—', nota: 'Sin datos' })
})

test('Asistencia: mismo porcentaje del perfil, marca con 2 ausencias y orden de menor a mayor', () => {
  const jugadores = [{ id: 'a', nombre: 'Ana', apellido: 'Arce' }, { id: 'b', nombre: 'Bea', apellido: 'Benítez' }, { id: 'c', nombre: 'Caro', apellido: 'Castro' }]
  const asistencias = [
    ...['2026-11-03', '2026-11-05', '2026-11-10', '2026-11-12'].map((fecha) => ({ jugador_id: 'a', fecha, estado: 'presente' })),
    { jugador_id: 'b', fecha: '2026-11-03', estado: 'ausente' }, { jugador_id: 'b', fecha: '2026-11-05', estado: 'ausente' },
    { jugador_id: 'b', fecha: '2026-11-10', estado: 'tarde' }, { jugador_id: 'b', fecha: '2026-11-12', estado: 'lesionado' },
    { jugador_id: 'x', fecha: '2026-11-20', estado: 'presente' },
  ]
  const r = resumenAsistencia(jugadores, asistencias)
  assert.deepEqual(r.fechas, ['2026-11-03', '2026-11-05', '2026-11-10', '2026-11-12'], 'Solo fechas de estas jugadoras')
  assert.deepEqual(r.ordenadas.map((f) => [f.jugadora.apellido, f.porcentaje, f.marcada]), [['Benítez', 33, true], ['Arce', 100, false], ['Castro', null, false]])
  assert.equal(r.promedio, 67)
  assert.deepEqual([r.marcadas, r.ausencias, r.justificadas], [1, 2, 1])
  assert.equal(r.ordenadas[0].porFecha['2026-11-12'], 'lesionado')
})

test('Los 4 PDF se arman con el estilo único y lo más importante de cada uno', async () => {
  const plantel = await generarPlantelPDF({ jugadores: PLANTEL, dorsales: { c: 2 }, estadisticas: {}, categoriaNombre: 'Primera División' }, OPC)
  const citacion = await armarCitacionPDF({
    partido: { rival: 'Estrella del Sur', fecha: '2026-11-29', hora: '15:30:00', lugar: 'Cancha 2', numero_fecha: '12', local_visitante: 'local', formacion: '4-4-2', categorias: { nombre: 'Primera' } },
    citaciones: [
      { jugador_id: 'a', dorsal: 1, titular: true, posicion_cancha: '50,92', jugadores: { nombre: 'Ana', apellido: 'Arce', posicion: 'Arquero' } },
      { jugador_id: 'b', dorsal: 14, titular: false, jugadores: { nombre: 'Bea', apellido: 'Benítez', posicion: 'Lateral derecho' } },
    ],
    staff: [{ email: 'dt@x', nombre: 'Laura Ríos', cargo_pdf: 'DT' }],
  }, OPC)
  const estadisticas = await armarEstadisticasPDF([{ nombre: 'Ana', apellido: 'Arce', partidos: 3, titularidades: 3, minutos: 270, goles: 2, asistencias: 1, amarillas: 0, rojas: 0 }], 'Primera', OPC)
  const asistencia = await armarAsistenciaPDF({ jugadores: [{ id: 'a', nombre: 'Ana', apellido: 'Arce' }], asistencias: [{ jugador_id: 'a', fecha: '2026-11-03', estado: 'ausente' }, { jugador_id: 'a', fecha: '2026-11-05', estado: 'tarde' }], categoriaNombre: 'Primera', desdeISO: '2026-11-01', hastaISO: '2026-11-30' }, OPC)
  const casos = [
    ['Plantel', plantel, [/\(PLANTEL\)/, /\(Arqueras\)|\(ARQUERAS\)/, /\(BEN.TEZ\)/, /\(Lesionada\)/, /\(Suspendida\)/, /\(SIN POSICI.N ASIGNADA\)/]],
    ['Citación', citacion, [/\(CITACI.N\)/, /\(ESTRELLA DEL SUR\)/, /\(Domingo 29\/11\)/, /\(15:30 hs\)/, /\(Fecha 12 · De local\)/, /\(Arce, Ana\)/, /\(LD\)/, /\(Laura R.os\)/, /2 en total · 1 titulares · 1 suplentes/]],
    ['Estadísticas', estadisticas, [/\(ESTAD.STICAS DE LA TEMPORADA\)/, /\(Arce, Ana\)/, /\(1,00\)/, /\(TOTAL DEL PLANTEL\)/]],
    ['Asistencia', asistencia, [/\(ASISTENCIA\)/, /01\/11\/2026 al 30\/11\/2026/, /\(50 %\)/, /\(D.A POR D.A\)/, /\(03\/11\)/, /\(A\)/, /\(T\)/]],
  ]
  for (const [nombre, doc, patrones] of casos) {
    const pdf = texto(doc)
    assert.match(pdf, /\(Generado el 29\/11\/2026\)/, `${nombre}: fecha en el pie`)
    for (const patron of patrones) assert.match(pdf, patron, `${nombre}: ${patron}`)
  }
  assert.equal(paginas(citacion), 1, 'La citación entra en una hoja')
})

test('Plantel vacío y estadísticas sin jugadoras: una línea, sin tablas vacías', async () => {
  assert.match(texto(await generarPlantelPDF({ jugadores: [] }, OPC)), /Todav.a no hay jugadoras cargadas/)
  assert.match(texto(await armarEstadisticasPDF([], 'Primera', OPC)), /No hay jugadoras cargadas en esta categor.a/)
})

test('El PDF de estadísticas se baja recién al exportar y la pantalla del plantel le pasa sus datos', () => {
  const exportar = readFileSync('src/utils/exportarEstadisticas.js', 'utf8')
  assert.doesNotMatch(exportar, /^import .* from '\.\/(generarEstadisticasPDF|pdf\/)/m)
  assert.match(exportar, /import\('\.\/generarEstadisticasPDF'\)/)
  assert.match(readFileSync('src/components/ListaJugadores.jsx', 'utf8'), /generarPlantelPDF\(\{ jugadores, dorsales, estadisticas/)
})
