// PDF de carga (RPE / ACWR) de una jugadora y de la categoría (Físico → RPE), con el estilo único
// (docs/pdf-estilo.md). Mismos cálculos y cortes que utils/semaforoRiesgo.js.
import { cargarFoto, crearPdf, formatoNumero, nombreArchivo } from './pdf/estilo.js'
import { detalleJugadora, inicialesDe, lecturaACWR, nombreJugadora, resumenRPECategoria, ZONAS_ACWR, zonaACWR } from './pdf/contenidoFisico.js'

const COMO_SE_CALCULA = 'Carga de cada día = minutos reales (entrenamiento o partido) × RPE de ese día, en unidades arbitrarias (UA). ' +
  'ACWR = carga de los últimos 7 días dividida por el promedio semanal de las últimas 4 semanas. ' +
  'Entre 0,8 y 1,3 es la zona buena; de 1,3 a 1,5, atención; menos de 0,8 o más de 1,5, alerta.'

// resultado: { cargaAguda, cargaCronicaSemanal, acwr, nivel } (calcularCargaJugador). opciones (tests): recursos, foto, fecha, guardar.
export async function generarRPEIndividualPDF(jugador, resultado, opciones = {}) {
  const [p, foto] = await Promise.all([
    crearPdf({ titulo: 'Carga · Jugadora', categoria: [jugador.categorias?.nombre, 'Últimas 4 semanas'].filter(Boolean).join(' · '), fecha: opciones.fecha, recursos: opciones.recursos }),
    cargarFoto(jugador.foto_url, opciones),
  ])
  p.jugadora({ nombre: nombreJugadora(jugador), detalle: detalleJugadora(jugador, 'Carga de entrenamiento (sRPE)'), fotoDataUrl: foto, iniciales: inicialesDe(jugador) })

  const acwr = resultado?.acwr ?? null
  const zona = zonaACWR(acwr)
  p.tarjetas([
    { etiqueta: 'Carga de la semana', valor: formatoNumero(resultado?.cargaAguda, 0), unidad: 'UA', nota: 'Últimos 7 días' },
    { etiqueta: 'Promedio semanal', valor: formatoNumero(resultado?.cargaCronicaSemanal, 0), unidad: 'UA', nota: 'Últimas 4 semanas' },
    { etiqueta: 'ACWR', valor: formatoNumero(acwr, 2), nota: zona ? zona.texto : 'Sin datos suficientes', destacada: true },
    { etiqueta: 'Estado', estado: resultado?.nivel || null, valor: resultado?.nivel ? undefined : '—', nota: resultado?.nivel ? 'Igual que en la app' : 'Falta RPE o minutos' },
  ])

  p.seccion('Dónde está la carga de esta semana')
  p.escalaZonas({ min: 0, max: 2.2, zonas: ZONAS_ACWR, valor: acwr })
  p.parrafo(lecturaACWR(acwr), { tam: 10.5 })

  p.seccion('Cómo se calcula')
  p.parrafo(COMO_SE_CALCULA, { tam: 9 })

  return p.terminar(nombreArchivo('Carga', jugador.apellido, jugador.nombre), { guardar: opciones.guardar !== false })
}

// filas: [{ jugador, resultado }]. opciones (tests): recursos, fecha, guardar.
export async function generarRPECategoriaPDF(categoriaNombre, filas = [], opciones = {}) {
  const r = resumenRPECategoria(filas)
  const p = await crearPdf({ titulo: 'Carga · Categoría', categoria: [categoriaNombre, 'Últimas 4 semanas'].filter(Boolean).join(' · '), orientacion: 'landscape', fecha: opciones.fecha, recursos: opciones.recursos })

  p.tarjetas([
    { etiqueta: 'ACWR promedio', valor: formatoNumero(r.acwrPromedio, 2), nota: zonaACWR(r.acwrPromedio)?.texto || 'Sin datos suficientes', destacada: true },
    { etiqueta: 'Carga alta', estado: 'alerta', valor: String(r.altas), nota: 'ACWR mayor a 1,5' },
    { etiqueta: 'Carga baja', estado: 'alerta', valor: String(r.bajas), nota: 'ACWR menor a 0,8' },
    { etiqueta: 'Sin datos', valor: String(r.conteo.sinDatos), nota: 'Falta RPE o minutos' },
  ], { alto: 74 })

  p.seccion('Jugadoras', 'De más a menos urgente')
  p.tabla({
    columnas: [
      { titulo: 'Jugadora', peso: 3 }, { titulo: 'Carga semana (UA)', derecha: true, peso: 1.3 },
      { titulo: 'Promedio semanal (UA)', derecha: true, peso: 1.5 }, { titulo: 'ACWR', derecha: true },
      { titulo: 'Zona', peso: 1.2 }, { titulo: 'Estado', tipo: 'estado', peso: 1.2 },
    ],
    filas: r.ordenadas.map(({ jugador, resultado }) => [
      nombreJugadora(jugador), formatoNumero(resultado?.cargaAguda, 0), formatoNumero(resultado?.cargaCronicaSemanal, 0),
      formatoNumero(resultado?.acwr, 2), zonaACWR(resultado?.acwr)?.texto || '—', resultado?.nivel || null,
    ]),
    final: ['PROMEDIO DE LA CATEGORÍA', formatoNumero(r.agudaPromedio, 0), formatoNumero(r.cronicaPromedio, 0), formatoNumero(r.acwrPromedio, 2), zonaACWR(r.acwrPromedio)?.texto || '', ''],
    vacio: 'No hay jugadoras en esta categoría.',
  })
  p.parrafo(COMO_SE_CALCULA, { tam: 8.5 })

  return p.terminar(nombreArchivo('Carga', categoriaNombre || 'categoria'), { guardar: opciones.guardar !== false })
}
