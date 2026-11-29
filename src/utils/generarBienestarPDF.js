// PDF de wellness de una jugadora (Físico → Wellness y perfil de la jugadora), con el estilo único
// (docs/pdf-estilo.md). Qué muestra: utils/pdf/contenidoFisico.js.
import { cargarFoto, crearPdf, formatoNumero, nombreArchivo } from './pdf/estilo.js'
import { detalleJugadora, inicialesDe, nombreJugadora, plural, resumenBienestar } from './pdf/contenidoFisico.js'

const PERIODOS = { semana: { texto: 'Últimos 7 días', dias: 7 }, mes: { texto: 'Últimos 30 días', dias: 30 } }

export async function generarBienestarPDF(jugador, periodo, opciones = {}) {
  // La lectura de la base se carga recién acá (así este archivo se puede probar sin Supabase).
  const { cargarDatosBienestar } = await import('./bienestar')
  const { metricas } = await cargarDatosBienestar(jugador.id, periodo)
  return armarBienestarPDF(jugador, periodo, metricas, opciones)
}

// opciones (tests): recursos, foto, fecha, guardar.
export async function armarBienestarPDF(jugador, periodo, metricas, opciones = {}) {
  const per = PERIODOS[periodo] || PERIODOS.semana
  const r = resumenBienestar(metricas)
  const [p, foto] = await Promise.all([
    crearPdf({ titulo: 'Wellness · Jugadora', categoria: [jugador.categorias?.nombre, per.texto].filter(Boolean).join(' · '), fecha: opciones.fecha, recursos: opciones.recursos }),
    cargarFoto(jugador.foto_url, opciones),
  ])
  p.jugadora({ nombre: nombreJugadora(jugador), detalle: detalleJugadora(jugador, per.texto), fotoDataUrl: foto, iniciales: inicialesDe(jugador) })

  const cambio = r.cambio === null ? 'Sin período anterior'
    : Math.abs(r.cambio) < 0.05 ? 'Igual que el anterior'
      : `${r.cambio > 0 ? '+' : '−'}${formatoNumero(Math.abs(r.cambio))} contra el anterior`
  const sesionesRpe = r.rpe?.serie?.length || 0
  p.tarjetas([
    { etiqueta: 'Wellness promedio', valor: formatoNumero(r.promedioActual), unidad: r.promedioActual !== null ? '/ 5' : '', nota: cambio, destacada: true },
    { etiqueta: 'Días con respuesta', valor: String(r.diasConRegistro), unidad: `de ${per.dias}`, nota: 'Formularios completados' },
    { etiqueta: 'RPE promedio', valor: formatoNumero(r.rpe?.promedioActual), unidad: sesionesRpe ? '/ 10' : '', nota: sesionesRpe ? `${plural(sesionesRpe, 'sesión', 'sesiones')} con RPE` : 'Sin RPE en el período' },
    { etiqueta: 'Lo más alto', valor: formatoNumero(r.masAlta?.promedioActual), unidad: r.masAlta ? '/ 5' : '', nota: r.masAlta ? r.masAlta.label : 'Sin respuestas' },
  ])

  p.seccion('Cómo viene', 'Promedio diario de las 5 preguntas', 154)
  p.graficoLinea({ puntos: r.serieDiaria, min: 1, max: 5, alto: 120 })
  p.parrafo('Escala de 1 a 5. Como en las alertas de la app, un valor más alto es una señal de atención: si sube, la flecha va en rojo; si baja, en verde.', { tam: 8.5 })

  p.seccion('Detalle por pregunta')
  p.tabla({
    columnas: [{ titulo: 'Indicador', peso: 2 }, { titulo: 'Este período', derecha: true }, { titulo: 'Período anterior', derecha: true }, { titulo: 'Tendencia', tipo: 'tendencia' }],
    filas: r.filas,
    vacio: 'Sin respuestas de wellness en este período.',
  })

  p.seccion('Esfuerzo percibido (RPE)', 'De 1 a 10, por sesión', 114)
  p.graficoLinea({ puntos: r.serieRpe, min: 0, max: 10, alto: 80 })

  return p.terminar(nombreArchivo('Wellness', jugador.apellido, jugador.nombre, periodo), { guardar: opciones.guardar !== false })
}
