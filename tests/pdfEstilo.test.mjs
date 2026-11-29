// Estilo único de los PDF (src/utils/pdf/estilo.js, docs/pdf-estilo.md): formatos, columnas, escalas y el
// documento armado (encabezado, pie «Página n de N», portada sin pie, tablas que siguen en otra página,
// secciones vacías en una línea, versión deportiva o confidencial). Sin letras: sale con Helvetica y el
// texto queda legible dentro del PDF para revisarlo.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { anchosColumnas, COLOR, crearPdf, escalaEje, fechaCorta, formatoNumero, nombreArchivo, textoPie } from '../src/utils/pdf/estilo.js'

const FECHA = new Date(2026, 10, 29)
const SIN_RECURSOS = { letras: null, escudo: null }
const textoDe = (doc) => doc.output()
const paginas = (doc) => doc.getNumberOfPages()

test('Formatos: números con coma, fechas dd/mm/aaaa, nombre de archivo limpio', () => {
  assert.equal(formatoNumero(7.25, 1), '7,3')
  assert.equal(formatoNumero(1412, 0), '1.412')
  assert.equal(formatoNumero(null), '—')
  assert.equal(formatoNumero('abc'), '—')
  assert.equal(fechaCorta(FECHA), '29/11/2026')
  assert.equal(fechaCorta('fecha mala'), '')
  assert.equal(nombreArchivo('Wellness', 'Primera División', 'Lucía Morales'), 'Wellness_Primera_Division_Lucia_Morales.pdf')
  assert.equal(nombreArchivo(), 'documento.pdf')
})

test('Pie: normal, versión deportiva y confidencial', () => {
  assert.match(textoPie(null), /Fútbol femenino$/)
  assert.match(textoPie('deportiva'), /Versión deportiva \(sin datos de salud\)/)
  assert.match(textoPie('confidencial'), /CONFIDENCIAL/)
})

test('Columnas: fijas en puntos y el resto repartido por peso', () => {
  assert.deepEqual(anchosColumnas([{ ancho: 100 }, {}, { peso: 3 }], 500), [100, 100, 300])
  assert.deepEqual(anchosColumnas([{}, {}], 300), [150, 150])
})

test('Escala del eje: redonda, con margen y desde cero si se pide', () => {
  assert.deepEqual(escalaEje([5.2, 8.7]), { min: 5, max: 9, paso: 1 })
  assert.deepEqual(escalaEje([3, 3]), { min: 2, max: 4, paso: 0.5 })
  assert.equal(escalaEje([12, 30], { desdeCero: true }).min, 0)
  assert.deepEqual(escalaEje([]), { min: 0, max: 1, paso: 0.25 })
})

test('Colores del club: el amarillo y el negro son los de la app', () => {
  const css = readFileSync('src/appearance/apariencia.css', 'utf8')
  const hex = (rgb) => '#' + rgb.map((n) => n.toString(16).padStart(2, '0')).join('')
  assert.match(css, new RegExp(`--marca-amarillo:\\s*${hex(COLOR.amarillo)}`, 'i'))
  assert.match(css, new RegExp(`--marca-negro:\\s*${hex(COLOR.negro)}`, 'i'))
})

test('Documento: encabezado en cada página, pie «Página n de N» y la tabla sigue en otra página repitiendo el encabezado', async () => {
  const p = await crearPdf({ titulo: 'Asistencia', categoria: 'Primera División', fecha: FECHA, recursos: SIN_RECURSOS })
  p.seccion('Jugadoras', 'Noviembre')
  const filas = Array.from({ length: 60 }, (_, i) => [`Jugadora ${i + 1}`, String(90 - i), i % 3 === 0 ? 'alerta' : 'bien'])
  p.tabla({ columnas: [{ titulo: 'Jugadora', peso: 3 }, { titulo: 'Presentes', derecha: true }, { titulo: 'Estado', tipo: 'estado' }], filas, final: ['PROMEDIO', '60', ''] })
  const doc = p.terminar('x.pdf', { guardar: false })
  const n = paginas(doc)
  assert.equal(n, 2, '60 filas no entran en una página: siguen en la segunda')
  const pdf = textoDe(doc)
  assert.equal((pdf.match(/\(ASISTENCIA\)/g) || []).length, n, 'Encabezado en cada página')
  assert.equal((pdf.match(/\(JUGADORA\)/g) || []).length, n, 'El encabezado de la tabla se repite en cada página')
  for (let k = 1; k <= n; k++) assert.match(pdf, new RegExp(`\\(P.gina ${k} de ${n}\\)`))
  assert.match(pdf, /\(Generado el 29\/11\/2026\)/)
  assert.match(pdf, /\(Jugadora 60\)/)
  assert.match(pdf, /\(PROMEDIO\)/)
  assert.match(pdf, /\(Alerta\)/, 'El estado va con palabra, no solo color')
})

test('Portada: no lleva pie ni número de página; las páginas siguientes sí', async () => {
  const p = await crearPdf({ titulo: 'Perfil', categoria: 'Primera División', fecha: FECHA, version: 'deportiva', conPortada: true, recursos: SIN_RECURSOS })
  p.portada({ antetitulo: 'Informe de la jugadora', lineasTitulo: ['Lucía', 'Morales'], subtitulo: 'Mediocampista', jugadora: { iniciales: 'LM' }, datos: [['18', 'Partidos']] })
  p.seccion('Resumen')
  p.tarjetas([{ etiqueta: 'Minutos', valor: '1.412', nota: 'Categoría: 55 %', destacada: true }, { etiqueta: 'Semáforo', estado: 'bien' }])
  const doc = p.terminar('x.pdf', { guardar: false })
  assert.equal(paginas(doc), 2)
  const pdf = textoDe(doc)
  assert.match(pdf, /\(P.gina 2 de 2\)/)
  assert.doesNotMatch(pdf, /\(P.gina 1 de 2\)/, 'La portada no lleva número de página')
  assert.match(pdf, /Versi.n deportiva \\\(sin datos de salud\\\)/)
  assert.doesNotMatch(pdf.split('endobj')[1] || '', /\(PERFIL\)/, 'La portada no lleva el encabezado tapado abajo')
  assert.match(pdf, /\(LUC.A\)/)
  assert.match(pdf, /\(Bien\)/)
})

test('Secciones sin datos: una sola línea, y los gráficos piden al menos 2 registros', async () => {
  const p = await crearPdf({ titulo: 'CMJ', fecha: FECHA, recursos: SIN_RECURSOS })
  p.seccion('Evolución')
  p.graficoLinea({ puntos: [{ etiqueta: '1/11', valor: 30 }] })
  p.tabla({ columnas: [{ titulo: 'Fecha' }], filas: [], vacio: 'Sin mediciones de CMJ esta temporada.' })
  p.barrasComparadas({ grupos: [{ etiqueta: 'Sueño', actual: null, anterior: null }] })
  const pdf = textoDe(p.terminar('x.pdf', { guardar: false }))
  assert.match(pdf, /Hacen falta al menos 2 registros/)
  assert.match(pdf, /Sin mediciones de CMJ esta temporada\./)
  assert.match(pdf, /Sin datos para comparar\./)
})

test('Gráfico y barras con datos: valor final, referencia y comparación', async () => {
  const p = await crearPdf({ titulo: 'Wellness', fecha: FECHA, recursos: SIN_RECURSOS })
  p.graficoLinea({ puntos: [7.2, 6.5, null, 7.9, 8.3].map((v, i) => ({ etiqueta: `${i + 1}/11`, valor: v })) })
  p.barrasComparadas({ grupos: [{ etiqueta: 'Sueño', actual: 6.9, anterior: 6.6 }], nombres: ['Noviembre', 'Octubre'] })
  p.aviso('Pocos datos: 8 duelos aéreos')
  const pdf = textoDe(p.terminar('x.pdf', { guardar: false }))
  assert.match(pdf, /\(8,3\)/, 'Último valor marcado')
  assert.match(pdf, /\(Promedio 7,5\)/, 'Promedio de los valores que hay (sin el que falta)')
  assert.match(pdf, /\(Noviembre\)/)
  assert.match(pdf, /\(6,9\)/)
  assert.match(pdf, /Pocos datos: 8 duelos a/)
})

test('Confidencial: el pie lo dice en todas las páginas', async () => {
  const p = await crearPdf({ titulo: 'Perfil', fecha: FECHA, version: 'confidencial', recursos: SIN_RECURSOS })
  p.nuevaPagina()
  const pdf = textoDe(p.terminar('x.pdf', { guardar: false }))
  assert.equal((pdf.match(/CONFIDENCIAL/g) || []).length, 2)
})
