// PDF del perfil de la jugadora con el estilo único (etapa 3 de docs/pdf-estilo.md): comparativas con la
// categoría y la posición (src/utils/pdf/contenidoPerfil.js, con los cálculos de Rendimiento) y las dos versiones
// (deportiva sin salud; completa con «CONFIDENCIAL»). Datos inventados.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { rendimientoPerfil, seccionesSegunVersion, tarjetasResumen, textoCambio, textoValorMetrica } from '../src/utils/pdf/contenidoPerfil.js'
import { armarPerfilPDF } from '../src/utils/generarPerfilPDF.js'

const OPC = { recursos: { letras: null, escudo: null }, fecha: new Date(2026, 10, 29), guardar: false, anio: 2026 }
const texto = (doc) => doc.output()
const CAT = 'c1'
const JUGADORAS = [
  { id: 'lu', nombre: 'Lucía', apellido: 'Morales', posicion: 'Mediocampista central', categoria_id: CAT, categorias: { nombre: 'Primera' } },
  { id: 'ab', nombre: 'Abril', apellido: 'Gómez', posicion: 'Volante ofensivo', categoria_id: CAT },
  { id: 'va', nombre: 'Valentina', apellido: 'Acosta', posicion: 'Arquero', categoria_id: CAT },
  { id: 'ju', nombre: 'Julieta', apellido: 'Castro', posicion: 'Defensor central', categoria_id: CAT },
]

// 4 partidos con análisis; Lucía mejora en la segunda mitad (más pases correctos).
function categoria() {
  const partidos = ['2026-03-01', '2026-04-01', '2026-08-01', '2026-09-01'].map((fecha, i) => ({ id: `p${i}`, categoria_id: CAT, fecha, rival: `Rival ${i}` }))
  const analisis = partidos.map((p, i) => ({ id: `a${i}`, partido_calendario_id: p.id, categoria_id: CAT, fecha: p.fecha, rival: p.rival }))
  const estadisticas = partidos.flatMap((p) => JUGADORAS.map((j) => ({ id: `${p.id}-${j.id}`, jugador_id: j.id, partido_id: p.id, minutos_jugados: j.id === 'ju' ? 45 : 90, titular: j.id !== 'ju' })))
  let n = 0
  const evento = (partido, jugador, tipo, resultado = null, x = 50, y = 50) => ({ id: `e${n++}`, partido_id: partido, jugador_id: jugador, tipo, resultado, segundo: n * 10, periodo: 1, coordenada_x: x, coordenada_y: y })
  const eventos = []
  analisis.forEach((a, i) => {
    const correctosLucia = i < 2 ? 6 : 12
    for (let k = 0; k < correctosLucia; k++) eventos.push(evento(a.id, 'lu', 'Pase correcto', 'Exitoso', 40 + k, 30))
    for (let k = 0; k < 3; k++) eventos.push(evento(a.id, 'lu', 'Pase incorrecto', 'Fallido', 60, 40))
    eventos.push(evento(a.id, 'lu', 'Recuperación', 'Exitoso', 30, 60))
    for (let k = 0; k < 5; k++) eventos.push(evento(a.id, 'ab', 'Pase correcto', 'Exitoso'))
    for (let k = 0; k < 5; k++) eventos.push(evento(a.id, 'ab', 'Pase incorrecto', 'Fallido'))
    for (let k = 0; k < 3; k++) eventos.push(evento(a.id, 'ab', 'Recuperación', 'Exitoso'))
    for (let k = 0; k < 2; k++) eventos.push(evento(a.id, 'va', 'Pase correcto', 'Exitoso'))
    for (let k = 0; k < 2; k++) eventos.push(evento(a.id, 'va', 'Pase incorrecto', 'Fallido'))
    eventos.push(evento(a.id, 'ju', 'Pase correcto', 'Exitoso'))
    eventos.push(evento(a.id, 'ju', 'Pase incorrecto', 'Fallido'))
    eventos.push(evento(a.id, 'ju', 'Recuperación', 'Exitoso'))
  })
  const fuentes = Object.fromEntries(['partidos', 'analisis', 'eventos', 'estadisticas'].map((k) => [k, { estado: 'disponible' }]))
  return { partidos, analisis, eventos, estadisticas, fuentes }
}

test('Comparativas del perfil: métricas de su puesto, puesto en la categoría, promedios y la 2.ª mitad contra la 1.ª', () => {
  const r = rendimientoPerfil({ datos: categoria(), jugadoras: JUGADORAS, jugadora: JUGADORAS[0], anio: 2026 })
  assert.equal(r.grupo, 'mediocampistas')
  assert.deepEqual(r.filas.map((f) => f.metrica.id), ['precision', 'pasesCorrectos', 'recuperaciones', 'intercepciones', 'duelos', 'efectividad'])
  const precision = r.filas.find((f) => f.metrica.id === 'precision')
  // Lucía: 36 correctos de 48 = 75 %; la mejor de la categoría.
  assert.equal(precision.valor, 75)
  assert.equal(precision.puesto, 1)
  assert.equal(precision.de, 4)
  assert.ok(precision.promedioCategoria < 75)
  assert.equal(precision.promedioPosicion, (75 + 50) / 2, 'Promedio de las mediocampistas (Lucía y Abril)')
  const correctos = r.filas.find((f) => f.metrica.id === 'pasesCorrectos')
  assert.equal(correctos.valor, 9, '36 pases correctos en 360 minutos = 9 cada 90')
  assert.deepEqual(textoCambio(correctos), { sube: true, bueno: true, texto: '+6,0' }, 'De 6 a 12 cada 90')
  assert.equal(textoValorMetrica(precision), '75 %')
  assert.ok(r.destaca.length >= 1 && r.destaca[0].puesto === 1)
  assert.equal(r.minutosPorPartido.length, 4)
  assert.equal(r.minutosPorPartido[0].minutos, 90)
  assert.equal(r.partidosAnalizados, 4)
  assert.equal(r.mapa.puntos.length, r.mapa.total)
  assert.equal(rendimientoPerfil({ datos: null, jugadoras: JUGADORAS, jugadora: JUGADORAS[0], anio: 2026 }), null)
})

test('Versión deportiva: nunca lleva salud aunque esté tildada', () => {
  const todas = { medico: true, nutricion: true, psicologia: true, cmj: true }
  assert.deepEqual(seccionesSegunVersion(todas, 'deportiva'), { medico: false, nutricion: false, psicologia: false, cmj: true })
  assert.deepEqual(seccionesSegunVersion(todas, 'completa'), todas)
  assert.deepEqual(seccionesSegunVersion(todas, undefined), { medico: false, nutricion: false, psicologia: false, cmj: true }, 'Sin versión: la segura')
})

test('Tarjetas del resumen: minutos sobre los posibles y promedios cada 90 solo con 180 minutos', () => {
  const r = rendimientoPerfil({ datos: categoria(), jugadoras: JUGADORAS, jugadora: JUGADORAS[0], anio: 2026 })
  const t = tarjetasResumen({ totales: { partidos: 4, titularidades: 4, minutos: 360, goles: 2, asistencias: 1 }, rendimiento: r, resumenAsistencia: { presente: 9, tarde: 1, ausente: 0 }, totalAsistenciaMarcada: 10 })
  assert.equal(t[0].unidad, 'de 4')
  assert.equal(t[1].nota, '100 % de los posibles')
  assert.equal(t[2].nota, '0,50 cada 90 min')
  assert.equal(t[4].valor, '100 %')
  const pocos = tarjetasResumen({ totales: { partidos: 1, minutos: 60, goles: 1 } })
  assert.equal(pocos[2].nota, 'Pocos minutos para el promedio')
})

const DATOS = {
  jugador: JUGADORAS[0], dorsal: 8,
  totales: { partidos: 4, titularidades: 4, minutos: 360, goles: 2, asistencias: 1, amarillas: 1, rojas: 0 },
  fichasMedicas: [{ fecha: '2026-05-02', recuperado: true, descripcion: 'Esguince leve de tobillo' }],
  fichasNutricion: [], fichasPsicologicas: [], historialCategorias: [],
  resumenAsistencia: { presente: 9, tarde: 1, ausente: 0, lesionado: 0, enfermo: 0 }, totalAsistenciaMarcada: 10,
  sesionesFisicas: [], cmjHistorial: [{ fecha: '2026-10-01', valor_cm: 30 }, { fecha: '2026-11-01', valor_cm: 31.5 }],
  resumenBienestarMensual: [{ label: 'Sueño', promedio: 2.1 }],
}
const TODAS = { generales: true, estadisticas: true, medico: true, nutricion: true, psicologia: true, cmj: true, wellness: true, fisico: true, asistencia: true, trayectoria: true }

test('PDF deportivo: portada, comparativas, rendimiento en el video y nada de salud', async () => {
  const rendimiento = rendimientoPerfil({ datos: categoria(), jugadoras: JUGADORAS, jugadora: JUGADORAS[0], anio: 2026 })
  const pdf = texto(await armarPerfilPDF({ ...DATOS, version: 'deportiva' }, TODAS, { ...OPC, rendimiento }))
  for (const patron of [/\(LUC.A\)/, /\(MORALES\)/, /Mediocampista central · Dorsal 8/, /\(D.NDE SE DESTACA\)/, /\(1\.ª\)/, /RENDIMIENTO EN EL VIDEO/, /\(Precisi.n de pases\)/, /\(MAPA DE ACCIONES\)/, /\(SALTO \\\(CMJ\\\)\)/, /Versi.n deportiva \\\(sin datos de salud\\\)/]) {
    assert.match(pdf, patron, String(patron))
  }
  assert.doesNotMatch(pdf, /Historial m.dico|Esguince|CONFIDENCIAL/, 'La deportiva no lleva salud')
})

test('PDF completo: suma salud y dice «CONFIDENCIAL»; sin datos de Análisis, lo avisa en una línea', async () => {
  const pdf = texto(await armarPerfilPDF({ ...DATOS, version: 'completa' }, TODAS, { ...OPC, rendimiento: null }))
  assert.match(pdf, /\(HISTORIAL M.DICO\)/)
  assert.match(pdf, /Esguince leve de tobillo/)
  assert.match(pdf, /CONFIDENCIAL/)
  assert.match(pdf, /Todav.a no hay acciones etiquetadas en An.lisis/)
  assert.match(pdf, /\(Sin registros nutricionales\.\)/)
  const error = texto(await armarPerfilPDF({ ...DATOS, version: 'deportiva' }, TODAS, { ...OPC, rendimiento: null, errorRendimiento: true }))
  assert.match(error, /No se pudieron leer los datos de An.lisis/)
})

test('El cartel del perfil ofrece la versión y bloquea la salud en la deportiva', () => {
  const modal = readFileSync('src/components/PdfPerfilModal.jsx', 'utf8').replaceAll('\r', '')
  assert.match(modal, /useState\('deportiva'\)/, 'Arranca en la versión segura')
  assert.match(modal, /version,\n\s*jugador,/, 'Le pasa la versión al PDF')
  assert.match(modal, /disabled=\{bloqueada\}/)
})
