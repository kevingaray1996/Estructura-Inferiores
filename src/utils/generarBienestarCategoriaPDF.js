// PDF de wellness de la categoría (Físico → Wellness, sin jugadora elegida), con el estilo único
// (docs/pdf-estilo.md). Las jugadoras van de más a menos urgente.
import { crearPdf, formatoNumero, nombreArchivo } from './pdf/estilo.js'
import { nombreJugadora, resumenBienestarCategoria } from './pdf/contenidoFisico.js'

// filas: [{ jugador, respuestas, promedioSemanal, promedioMensual, nivel }] (las arma BienestarComparativo).
// opciones (tests): recursos, fecha, guardar.
export async function generarBienestarCategoriaPDF(categoriaNombre, filas = [], opciones = {}) {
  const r = resumenBienestarCategoria(filas)
  const p = await crearPdf({ titulo: 'Wellness · Categoría', categoria: categoriaNombre || '', orientacion: 'landscape', fecha: opciones.fecha, recursos: opciones.recursos })

  p.tarjetas([
    { etiqueta: 'Promedio de la semana', valor: formatoNumero(r.promedioSemanal), unidad: r.promedioSemanal !== null ? '/ 5' : '', nota: `Promedio del mes: ${formatoNumero(r.promedioMensual)}`, destacada: true },
    { etiqueta: 'Respondieron', valor: String(r.respondieron), unidad: `de ${filas.length}`, nota: r.sinRespuestas ? `${r.sinRespuestas} sin respuestas en 28 días` : 'Todas respondieron en 28 días' },
    { etiqueta: 'Moderado', estado: 'moderado', valor: String(r.conteo.moderado), nota: 'Algo fuera de lo habitual' },
    { etiqueta: 'En alerta', estado: 'alerta', valor: String(r.conteo.alerta), nota: r.conteo.alerta ? 'Están primeras en la tabla' : 'Ninguna jugadora en alerta' },
  ], { alto: 74 })

  p.seccion('Jugadoras', 'De más a menos urgente')
  p.tabla({
    columnas: [
      { titulo: 'Jugadora', peso: 3 }, { titulo: 'Respuestas (28 días)', derecha: true, peso: 1.4 },
      { titulo: 'Promedio semana', derecha: true, peso: 1.3 }, { titulo: 'Promedio mes', derecha: true, peso: 1.3 },
      { titulo: 'Estado', tipo: 'estado', peso: 1.3 },
    ],
    filas: r.ordenadas.map((f) => [nombreJugadora(f.jugador), String(f.respuestas ?? 0), formatoNumero(f.promedioSemanal), formatoNumero(f.promedioMensual), f.nivel || null]),
    final: ['PROMEDIO DE LA CATEGORÍA', '', formatoNumero(r.promedioSemanal), formatoNumero(r.promedioMensual), ''],
    vacio: 'No hay jugadoras en esta categoría.',
  })
  p.parrafo('Estado: la respuesta de hoy de cada jugadora contra su propio promedio habitual (la misma regla del semáforo). Escala de 1 a 5: un valor más alto es una señal de atención.', { tam: 8.5 })

  return p.terminar(nombreArchivo('Wellness', categoriaNombre || 'categoria'), { guardar: opciones.guardar !== false })
}
