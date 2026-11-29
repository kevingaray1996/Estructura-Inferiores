// PDF de estadísticas de la temporada (Partidos → «PDF»), con el estilo único (docs/pdf-estilo.md).
// Se carga recién al exportar (exportarEstadisticas.js). Qué muestra: utils/pdf/contenidoPlanilla.js.
import { crearPdf, formatoNumero, nombreArchivo } from './pdf/estilo.js'
import { MINUTOS_MINIMOS, resumenEstadisticas, textoLider } from './pdf/contenidoPlanilla.js'

// filas: obtenerEstadisticasCategoria. opciones (tests): recursos, fecha, guardar.
export async function armarEstadisticasPDF(filas = [], categoriaNombre = '', opciones = {}) {
  const r = resumenEstadisticas(filas)
  const p = await crearPdf({ titulo: 'Estadísticas de la temporada', categoria: categoriaNombre, orientacion: 'landscape', fecha: opciones.fecha, recursos: opciones.recursos })

  const gol = textoLider(r.goleadora, 'goles'), asis = textoLider(r.asistidora, 'asistencias'), min = textoLider(r.masMinutos, 'minutos')
  p.tarjetas([
    { etiqueta: 'Goleadora', valor: gol.valor, unidad: r.goleadora ? (r.goleadora.valor === 1 ? 'gol' : 'goles') : '', nota: gol.nota, destacada: true },
    { etiqueta: 'Más asistencias', valor: asis.valor, nota: asis.nota },
    { etiqueta: 'Más minutos', valor: min.valor, unidad: r.masMinutos ? 'min' : '', nota: min.nota },
    { etiqueta: 'Goles del plantel', valor: formatoNumero(r.totales.goles, 0), nota: `${r.totales.asistencias} asistencias · ${r.totales.amarillas} amarillas · ${r.totales.rojas} rojas` },
  ], { alto: 64 })

  p.seccion('Jugadoras', 'Ordenadas por minutos jugados')
  p.tabla({
    columnas: [
      { titulo: 'Jugadora', peso: 3 }, { titulo: 'PJ', derecha: true, peso: 0.6 }, { titulo: 'Titular', derecha: true, peso: 0.8 },
      { titulo: 'Minutos', derecha: true }, { titulo: 'Goles', derecha: true, peso: 0.8 }, { titulo: 'Asist.', derecha: true, peso: 0.8 },
      { titulo: 'G+A cada 90', derecha: true, peso: 1.2 }, { titulo: 'Amarillas', derecha: true, peso: 1 }, { titulo: 'Rojas', derecha: true, peso: 0.8 },
    ],
    filas: r.filas,
    final: ['TOTAL DEL PLANTEL', '', String(r.totales.titularidades), formatoNumero(r.totales.minutos, 0), String(r.totales.goles), String(r.totales.asistencias), '', String(r.totales.amarillas), String(r.totales.rojas)],
    vacio: 'No hay jugadoras cargadas en esta categoría.',
    altoFila: 17,
  })
  p.parrafo(`PJ: partidos con planilla. G+A cada 90: goles más asistencias cada 90 minutos, solo con ${MINUTOS_MINIMOS} minutos o más (pocos datos)${r.conPocosMinutos ? `: ${r.conPocosMinutos} con menos` : ""}.`, { tam: 8 })

  return p.terminar(nombreArchivo('Estadisticas', categoriaNombre || 'categoria'), { guardar: opciones.guardar !== false })
}
