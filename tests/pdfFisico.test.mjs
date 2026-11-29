// PDF de Físico con el estilo único (docs/pdf-estilo.md): qué muestran (src/utils/pdf/contenidoFisico.js) y que
// cada uno de los 8 se arme con sus datos. Datos inventados. Sin letras: sale con Helvetica y el texto se lee.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  contarNiveles, fuentesSemaforo, lecturaACWR, motivoPrincipal, ordenarPorGravedad, resumenBienestar, resumenCMJ,
  resumenCMJCategoria, resumenRPECategoria, textoCambioCMJ, zonaACWR,
} from '../src/utils/pdf/contenidoFisico.js'
import { armarBienestarPDF } from '../src/utils/generarBienestarPDF.js'
import { generarBienestarCategoriaPDF } from '../src/utils/generarBienestarCategoriaPDF.js'
import { generarRPECategoriaPDF, generarRPEIndividualPDF } from '../src/utils/generarRPEPDF.js'
import { generarCMJCategoriaPDF, generarCMJIndividualPDF } from '../src/utils/generarCMJPDF.js'
import { generarSemaforoCategoriaPDF, generarSemaforoIndividualPDF } from '../src/utils/generarSemaforoPDF.js'

const OPC = { recursos: { letras: null, escudo: null }, fecha: new Date(2026, 10, 29), guardar: false }
const LUCIA = { id: 'j1', nombre: 'Lucía', apellido: 'Morales', posicion: 'Mediocampista', dorsal: 8, categorias: { nombre: 'Primera' } }
const ANA = { id: 'j2', nombre: 'Ana', apellido: 'Arce' }
const BEA = { id: 'j3', nombre: 'Bea', apellido: 'Benítez' }
const texto = (doc) => doc.output()

const METRICAS = [
  { clave: 'sueno', label: 'Sueño', escalaMax: 5, promedioActual: 2, promedioAnterior: 2.5, tendencia: 'baja', serie: [{ fecha: '2026-11-25', valor: 2 }, { fecha: '2026-11-27', valor: 2 }] },
  { clave: 'fatiga', label: 'Fatiga', escalaMax: 5, promedioActual: 3.5, promedioAnterior: 2.5, tendencia: 'sube', serie: [{ fecha: '2026-11-25', valor: 3 }, { fecha: '2026-11-27', valor: 4 }] },
  { clave: 'estres', label: 'Estrés', escalaMax: 5, promedioActual: null, promedioAnterior: null, tendencia: null, serie: [] },
  { clave: 'rpe', label: 'Esfuerzo (RPE)', escalaMax: 10, promedioActual: 6, promedioAnterior: 5, tendencia: 'sube', serie: [{ fecha: '2026-11-26', valor: 6 }] },
]

test('Orden de gravedad: alerta, moderado, normal y al final sin datos; empate por apellido', () => {
  const filas = [{ jugador: LUCIA, n: 'normal' }, { jugador: BEA, n: null }, { jugador: ANA, n: 'alerta' }, { jugador: { apellido: 'Castro' }, n: 'moderado' }, { jugador: { apellido: 'Acosta' }, n: 'normal' }]
  assert.deepEqual(ordenarPorGravedad(filas, (f) => f.n).map((f) => f.jugador.apellido), ['Arce', 'Castro', 'Acosta', 'Morales', 'Benítez'])
  assert.deepEqual(contarNiveles(filas, (f) => f.n), { alerta: 1, moderado: 1, normal: 2, sinDatos: 1 })
  assert.deepEqual(contarNiveles([{ n: 'rojo' }, { n: 'amarillo' }, { n: 'verde' }], (f) => f.n), { alerta: 1, moderado: 1, normal: 1, sinDatos: 0 })
})

test('Wellness de una jugadora: promedio de las preguntas, días respondidos, lo más alto y flechas', () => {
  const r = resumenBienestar(METRICAS)
  assert.equal(r.promedioActual, 2.75)
  assert.equal(r.promedioAnterior, 2.5)
  assert.equal(r.diasConRegistro, 2)
  assert.equal(r.masAlta.label, 'Fatiga')
  assert.deepEqual(r.serieDiaria, [{ etiqueta: '25/11', valor: 2.5 }, { etiqueta: '27/11', valor: 3 }])
  // En wellness subir es señal de atención (rojo) y bajar, verde; el RPE va en gris.
  assert.deepEqual(r.filas[0][3], { sube: false, bueno: true, texto: 'Bajó' })
  assert.deepEqual(r.filas[1][3], { sube: true, bueno: false, texto: 'Subió' })
  assert.equal(r.filas[2][1], '—')
  assert.equal(r.filas[2][3], '—')
  assert.deepEqual(r.filas[3][3], { sube: true, bueno: null, texto: 'Subió' })
})

test('ACWR: mismos cortes que la app, también en los bordes', () => {
  assert.equal(zonaACWR(0.79).texto, 'Carga baja')
  assert.equal(zonaACWR(0.8).texto, 'Zona buena')
  assert.equal(zonaACWR(1.3).texto, 'Zona buena')
  assert.equal(zonaACWR(1.31).texto, 'Atención')
  assert.equal(zonaACWR(1.5).texto, 'Atención')
  assert.equal(zonaACWR(1.51).texto, 'Carga alta')
  assert.equal(zonaACWR(null), null)
  assert.match(lecturaACWR(null), /Sin datos suficientes/)
  const r = resumenRPECategoria([{ jugador: ANA, resultado: { acwr: 1.7, nivel: 'alerta', cargaAguda: 900, cargaCronicaSemanal: 530 } }, { jugador: BEA, resultado: { acwr: 0.5, nivel: 'alerta' } }, { jugador: LUCIA, resultado: null }])
  assert.deepEqual([r.altas, r.bajas, r.conteo.sinDatos], [1, 1, 1])
})

test('CMJ: último, mejor, promedio del mes y tabla de las últimas 10 contra la anterior', () => {
  const historial = Array.from({ length: 12 }, (_, i) => ({ fecha: `2026-${i < 6 ? '10' : '11'}-${String(10 + (i % 6) * 3).padStart(2, '0')}`, valor_cm: 30 + (i % 3) }))
  const c = resumenCMJ(historial, new Date(2026, 10, 29))
  assert.equal(c.cantidad, 12)
  assert.equal(c.tabla.length, 10, 'Solo las últimas 10')
  assert.equal(c.ultimo.fecha, '2026-11-25')
  assert.equal(c.mejor.valor_cm, 32)
  assert.equal(c.tabla[0][0], '25/11/2026', 'La más nueva primero')
  assert.deepEqual(c.tabla[0][2], { sube: true, bueno: true, texto: '+1,0 cm' })
  assert.equal(textoCambioCMJ(4.2), 'Bajó 4,2 %')
  assert.equal(textoCambioCMJ(-1), 'Subió 1,0 %')
  assert.equal(textoCambioCMJ(null), '—')
  assert.equal(resumenCMJ([]).ultimo, null)
  const cat = resumenCMJCategoria([{ jugador: ANA, resultado: { ultimoValor: 28, nivel: 'alerta', bajaConsecutiva: true } }, { jugador: BEA, resultado: { ultimoValor: 33, nivel: 'normal' } }, { jugador: LUCIA, resultado: { ultimoValor: null } }])
  assert.equal(cat.promedioUltimo, 30.5)
  assert.equal(cat.mejor.jugador, BEA)
  assert.equal(cat.seguidas, 1)
})

test('Semáforo: fuentes con puntos, lo que más suma (empate: carga) y sin datos', () => {
  const resultado = { wellness: { z: 1.8, nivel: 'alerta' }, carga: { acwr: 1.6, nivel: 'alerta' }, cmj: { porcentaje: 1, nivel: 'normal' }, puntos: 4, semaforo: 'rojo' }
  const f = fuentesSemaforo(resultado)
  assert.deepEqual(f.map((x) => [x[0], x[1], x[3], x[4]]), [['Wellness', 'z 1,80', 'alerta', '2'], ['Carga (ACWR)', '1,60', 'alerta', '2'], ['Salto (CMJ)', 'Bajó 1,0 %', 'normal', '0']])
  assert.equal(motivoPrincipal(resultado), 'Carga (ACWR)')
  assert.equal(motivoPrincipal({ wellness: { nivel: 'moderado' }, carga: { nivel: 'normal' }, cmj: {} }), 'Wellness')
  assert.equal(motivoPrincipal({ wellness: {}, carga: {}, cmj: {} }), null)
  assert.deepEqual(fuentesSemaforo(null), [])
})

test('Los 8 PDF se arman con el estilo único: encabezado, pie y lo más importante de cada uno', async () => {
  const casos = [
    ['Wellness jugadora', await armarBienestarPDF(LUCIA, 'semana', METRICAS, OPC), [/\(WELLNESS · JUGADORA\)/, /\(MORALES, LUC.A\)/, /\(Fatiga\)/, /\(Subi.\)/, /Escala de 1 a 5/]],
    ['Wellness categoría', await generarBienestarCategoriaPDF('Primera', [
      { jugador: ANA, respuestas: 0, promedioSemanal: null, promedioMensual: null, nivel: null },
      { jugador: BEA, respuestas: 12, promedioSemanal: 3.4, promedioMensual: 3.1, nivel: 'alerta' },
    ], OPC), [/\(WELLNESS · CATEGOR.A\)/, /\(Alerta\)/, /\(PROMEDIO DE LA CATEGOR.A\)/, /1 sin respuestas en 28 d.as/]],
    ['Carga jugadora', await generarRPEIndividualPDF(LUCIA, { cargaAguda: 1800, cargaCronicaSemanal: 1500, acwr: 1.2, nivel: 'normal' }, OPC), [/\(CARGA · JUGADORA\)/, /\(1,20\)/, /\(Zona buena\)/, /en l.nea con su promedio/]],
    ['Carga sin datos', await generarRPEIndividualPDF(LUCIA, { cargaAguda: 0, cargaCronicaSemanal: 0, acwr: null, nivel: null }, OPC), [/Sin datos suficientes/]],
    ['Carga categoría', await generarRPECategoriaPDF('Primera', [{ jugador: ANA, resultado: { cargaAguda: 900, cargaCronicaSemanal: 500, acwr: 1.8, nivel: 'alerta' } }], OPC), [/\(CARGA · CATEGOR.A\)/, /\(Carga alta\)/, /\(Arce, Ana\)/]],
    ['CMJ jugadora', await generarCMJIndividualPDF(LUCIA, [{ fecha: '2026-11-01', valor_cm: 30 }, { fecha: '2026-11-20', valor_cm: 31.5 }], { porcentaje: -2, nivel: 'normal' }, OPC), [/SALTO \\\(CMJ\\\) · JUGADORA/, /\(31,5\)/, /\(\+1,5 cm\)/]],
    ['CMJ categoría', await generarCMJCategoriaPDF('Primera', [{ jugador: ANA, resultado: { ultimoValor: 28, porcentaje: 7.5, nivel: 'alerta', bajaConsecutiva: true } }], OPC), [/\(3 bajas seguidas\)/, /\(Baj. 7,5 %\)/]],
    ['Semáforo jugadora', await generarSemaforoIndividualPDF(LUCIA, { wellness: { z: 0.2, nivel: 'normal' }, carga: { acwr: 1.4, nivel: 'moderado' }, cmj: { porcentaje: null, nivel: null }, puntos: 1, semaforo: 'verde' }, OPC), [/\(Verde\)/, /\(1 de 6 puntos\)/, /\(Carga \\\(ACWR\\\)\)/, /Las que faltan no suman/]],
    ['Semáforo sin datos', await generarSemaforoIndividualPDF(LUCIA, null, OPC), [/No hay datos suficientes para calcular el sem.foro/]],
    ['Semáforo categoría', await generarSemaforoCategoriaPDF('Primera', [{ jugador: ANA, resultado: { wellness: { nivel: 'alerta' }, carga: { nivel: 'alerta' }, cmj: { nivel: 'normal' }, puntos: 4, semaforo: 'rojo' } }, { jugador: BEA, resultado: null }], OPC), [/\(Rojo\)/, /\(Sin datos\)/, /\(Carga \\\(ACWR\\\)\)/, /\(WELLNESS\)/]],
  ]
  for (const [nombre, doc, patrones] of casos) {
    const pdf = texto(doc)
    assert.match(pdf, /\(Generado el 29\/11\/2026\)/, `${nombre}: fecha en el pie`)
    assert.match(pdf, /\(P.gina 1 de \d+\)/, `${nombre}: número de página`)
    for (const patron of patrones) assert.match(pdf, patron, `${nombre}: ${patron}`)
  }
})

test('Categoría: la jugadora en rojo va primero aunque su apellido venga después', async () => {
  const pdf = texto(await generarSemaforoCategoriaPDF('Primera', [
    { jugador: { nombre: 'Ana', apellido: 'Arce' }, resultado: { puntos: 0, semaforo: 'verde', wellness: {}, carga: {}, cmj: {} } },
    { jugador: { nombre: 'Zoe', apellido: 'Zárate' }, resultado: { puntos: 5, semaforo: 'rojo', wellness: { nivel: 'alerta' }, carga: { nivel: 'alerta' }, cmj: { nivel: 'moderado' } } },
  ], OPC))
  const zarate = pdf.indexOf('rate, Zoe)'), arce = pdf.indexOf('(Arce, Ana)')
  assert.ok(zarate !== -1 && arce !== -1)
  assert.ok(zarate < arce, 'Zárate (rojo) antes que Arce (verde)')
})
