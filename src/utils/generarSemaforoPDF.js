// PDF del semáforo de riesgo de una jugadora y de la categoría (Físico → Semáforo), con el estilo único
// (docs/pdf-estilo.md). Resultado y reglas: utils/semaforoRiesgo.js (combinarSemaforo).
import { cargarFoto, crearPdf, nombreArchivo } from './pdf/estilo.js'
import { detalleJugadora, fuentesSemaforo, inicialesDe, motivoPrincipal, nombreJugadora, REGLA_SEMAFORO, resumenSemaforoCategoria } from './pdf/contenidoFisico.js'

// resultado: { wellness, carga, cmj, puntos, semaforo } o null. opciones (tests): recursos, foto, fecha, guardar.
export async function generarSemaforoIndividualPDF(jugador, resultado, opciones = {}) {
  const [p, foto] = await Promise.all([
    crearPdf({ titulo: 'Semáforo · Jugadora', categoria: jugador.categorias?.nombre || '', fecha: opciones.fecha, recursos: opciones.recursos }),
    cargarFoto(jugador.foto_url, opciones),
  ])
  p.jugadora({ nombre: nombreJugadora(jugador), detalle: detalleJugadora(jugador, 'Semáforo de riesgo'), fotoDataUrl: foto, iniciales: inicialesDe(jugador) })

  if (!resultado) {
    p.sinDatos('No hay datos suficientes para calcular el semáforo.')
  } else {
    const fuentes = fuentesSemaforo(resultado)
    const conDatos = fuentes.filter((f) => f[3]).length
    const motivo = motivoPrincipal(resultado)
    p.tarjetas([
      { etiqueta: 'Semáforo', estado: resultado.semaforo, nota: `${resultado.puntos} de 6 puntos`, destacada: true },
      { etiqueta: 'Lo que más suma', valor: motivo || 'Nada', nota: motivo ? 'La fuente con más puntos' : 'Ninguna fuente suma puntos' },
      { etiqueta: 'Fuentes con datos', valor: String(conDatos), unidad: 'de 3', nota: conDatos < 3 ? 'Las que faltan no suman' : 'Wellness, carga y salto' },
    ], { columnas: 3 })

    p.seccion('De dónde sale')
    p.tabla({
      columnas: [{ titulo: 'Fuente', peso: 1.3 }, { titulo: 'Valor', peso: 1.1 }, { titulo: 'Qué compara', peso: 3 }, { titulo: 'Nivel', tipo: 'estado', peso: 1.2 }, { titulo: 'Puntos', derecha: true, peso: 0.8 }],
      filas: fuentes,
      final: ['TOTAL', '', '', resultado.semaforo, `${resultado.puntos} de 6`],
    })
  }
  p.parrafo(REGLA_SEMAFORO, { tam: 8.5 })

  return p.terminar(nombreArchivo('Semaforo', jugador.apellido, jugador.nombre), { guardar: opciones.guardar !== false })
}

// filas: [{ jugador, resultado }]. opciones (tests): recursos, fecha, guardar.
export async function generarSemaforoCategoriaPDF(categoriaNombre, filas = [], opciones = {}) {
  const r = resumenSemaforoCategoria(filas)
  const p = await crearPdf({ titulo: 'Semáforo · Categoría', categoria: categoriaNombre || '', orientacion: 'landscape', fecha: opciones.fecha, recursos: opciones.recursos })

  p.tarjetas([
    { etiqueta: 'En rojo', estado: 'rojo', valor: String(r.conteo.alerta), nota: 'De 4 a 6 puntos', destacada: true },
    { etiqueta: 'En amarillo', estado: 'amarillo', valor: String(r.conteo.moderado), nota: 'De 2 a 3 puntos' },
    { etiqueta: 'En verde', estado: 'verde', valor: String(r.conteo.normal), nota: 'De 0 a 1 punto' },
    { etiqueta: 'Sin datos', valor: String(r.conteo.sinDatos), nota: 'No se pudo calcular' },
  ], { alto: 74 })

  p.seccion('Jugadoras', 'De más a menos urgente')
  p.tabla({
    columnas: [
      { titulo: 'Jugadora', peso: 2.6 }, { titulo: 'Wellness', tipo: 'estado', peso: 1.1 }, { titulo: 'Carga', tipo: 'estado', peso: 1.1 },
      { titulo: 'Salto', tipo: 'estado', peso: 1.1 }, { titulo: 'Semáforo', tipo: 'estado', peso: 1.1 }, { titulo: 'Puntos', derecha: true, peso: 0.7 },
      { titulo: 'Lo que más suma', peso: 1.5 },
    ],
    filas: r.ordenadas.map(({ jugador, resultado }) => [
      nombreJugadora(jugador), resultado?.wellness?.nivel || null, resultado?.carga?.nivel || null, resultado?.cmj?.nivel || null,
      resultado?.semaforo || null, Number.isFinite(resultado?.puntos) ? String(resultado.puntos) : '—', motivoPrincipal(resultado) || '—',
    ]),
    vacio: 'No hay jugadoras en esta categoría.',
  })
  p.parrafo(REGLA_SEMAFORO, { tam: 8.5 })

  return p.terminar(nombreArchivo('Semaforo', categoriaNombre || 'categoria'), { guardar: opciones.guardar !== false })
}
