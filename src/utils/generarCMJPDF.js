// PDF de salto (CMJ) de una jugadora y de la categoría (Físico → CMJ), con el estilo único
// (docs/pdf-estilo.md). El estado es el mismo que calcula utils/semaforoRiesgo.js (cmjDesdeFilas).
import { cargarFoto, crearPdf, fechaCorta, formatoNumero, nombreArchivo } from './pdf/estilo.js'
import { detalleJugadora, inicialesDe, nombreJugadora, plural, resumenCMJ, resumenCMJCategoria, textoCambioCMJ } from './pdf/contenidoFisico.js'

const REGLA = 'Estado: el último salto contra el promedio de sus 3 mediciones anteriores. Normal: baja menor a 3 %; moderado: de 3 % a 6 %; alerta: más de 6 %.'
const fechaDe = (iso) => (iso ? fechaCorta(new Date(`${iso}T12:00:00`)) : '')

// historial: [{ fecha, valor_cm }]; resultado: { porcentaje, nivel, ultimoValor, bajaConsecutiva } o null.
// opciones (tests): recursos, foto, fecha, guardar.
export async function generarCMJIndividualPDF(jugador, historial = [], resultado = null, opciones = {}) {
  const c = resumenCMJ(historial, opciones.fecha || new Date())
  const [p, foto] = await Promise.all([
    crearPdf({ titulo: 'Salto (CMJ) · Jugadora', categoria: jugador.categorias?.nombre || '', fecha: opciones.fecha, recursos: opciones.recursos }),
    cargarFoto(jugador.foto_url, opciones),
  ])
  p.jugadora({ nombre: nombreJugadora(jugador), detalle: detalleJugadora(jugador, plural(c.cantidad, 'medición', 'mediciones')), fotoDataUrl: foto, iniciales: inicialesDe(jugador) })

  const notaEstado = resultado?.nivel
    ? resultado.bajaConsecutiva ? '3 bajas seguidas' : textoCambioCMJ(resultado.porcentaje)
    : 'Faltan mediciones'
  p.tarjetas([
    { etiqueta: 'Último salto', valor: formatoNumero(c.ultimo?.valor_cm), unidad: c.ultimo ? 'cm' : '', nota: c.ultimo ? fechaDe(c.ultimo.fecha) : 'Sin mediciones', destacada: true },
    { etiqueta: 'Promedio del mes', valor: formatoNumero(c.promedioMensual), unidad: c.promedioMensual !== null ? 'cm' : '', nota: 'Últimos 28 días' },
    { etiqueta: 'Mejor marca', valor: formatoNumero(c.mejor?.valor_cm), unidad: c.mejor ? 'cm' : '', nota: c.mejor ? fechaDe(c.mejor.fecha) : '' },
    { etiqueta: 'Estado', estado: resultado?.nivel || null, valor: resultado?.nivel ? undefined : '—', nota: notaEstado },
  ])

  p.seccion('Evolución', 'Todas las mediciones', 194)
  p.graficoLinea({ puntos: c.serie, sufijo: ' cm' })

  p.seccion('Últimas mediciones', c.cantidad > 10 ? `Las 10 más nuevas de ${c.cantidad}` : '')
  p.tabla({
    columnas: [{ titulo: 'Fecha' }, { titulo: 'Salto', derecha: true }, { titulo: 'Contra la anterior', tipo: 'tendencia', peso: 1.4 }],
    filas: c.tabla,
    vacio: 'Sin mediciones de CMJ cargadas.',
  })
  p.parrafo(REGLA, { tam: 8.5 })

  return p.terminar(nombreArchivo('CMJ', jugador.apellido, jugador.nombre), { guardar: opciones.guardar !== false })
}

// filas: [{ jugador, resultado }]. opciones (tests): recursos, fecha, guardar.
export async function generarCMJCategoriaPDF(categoriaNombre, filas = [], opciones = {}) {
  const r = resumenCMJCategoria(filas)
  const p = await crearPdf({ titulo: 'Salto (CMJ) · Categoría', categoria: categoriaNombre || '', orientacion: 'landscape', fecha: opciones.fecha, recursos: opciones.recursos })

  p.tarjetas([
    { etiqueta: 'Promedio del último salto', valor: formatoNumero(r.promedioUltimo), unidad: r.promedioUltimo !== null ? 'cm' : '', nota: 'De las jugadoras con medición', destacada: true },
    { etiqueta: 'Mejor salto', valor: formatoNumero(r.mejor?.resultado?.ultimoValor), unidad: r.mejor ? 'cm' : '', nota: r.mejor ? nombreJugadora(r.mejor.jugador) : 'Sin mediciones' },
    { etiqueta: 'En alerta', estado: 'alerta', valor: String(r.conteo.alerta), nota: 'Bajaron más de 6 %' },
    { etiqueta: '3 bajas seguidas', valor: String(r.seguidas), nota: 'Tres mediciones en baja' },
  ], { alto: 74 })

  p.seccion('Jugadoras', 'De más a menos urgente')
  p.tabla({
    columnas: [
      { titulo: 'Jugadora', peso: 3 }, { titulo: 'Último salto', derecha: true, peso: 1.2 },
      { titulo: 'Contra su promedio', peso: 1.5 }, { titulo: 'Estado', tipo: 'estado', peso: 1.2 }, { titulo: 'Aviso', peso: 1.4 },
    ],
    filas: r.ordenadas.map(({ jugador, resultado }) => [
      nombreJugadora(jugador),
      resultado?.ultimoValor !== null && resultado?.ultimoValor !== undefined ? `${formatoNumero(Number(resultado.ultimoValor))} cm` : '—',
      textoCambioCMJ(resultado?.porcentaje), resultado?.nivel || null, resultado?.bajaConsecutiva ? '3 bajas seguidas' : '',
    ]),
    final: ['PROMEDIO DE LA CATEGORÍA', r.promedioUltimo !== null ? `${formatoNumero(r.promedioUltimo)} cm` : '—', '', '', ''],
    vacio: 'No hay jugadoras en esta categoría.',
  })
  p.parrafo(REGLA, { tam: 8.5 })

  return p.terminar(nombreArchivo('CMJ', categoriaNombre || 'categoria'), { guardar: opciones.guardar !== false })
}
