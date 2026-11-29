import { importarConRecarga } from './cargaDiferida'
import { supabase } from '../supabaseClient'

export async function obtenerEstadisticasCategoria(categoriaId) {
  const { data: jugadores } = await supabase
    .from('jugadores')
    .select('id, nombre, apellido')
    .eq('categoria_id', categoriaId)
    .order('apellido')

  const ids = (jugadores || []).map((j) => j.id)
  let estadisticas = []
  if (ids.length > 0) {
    const { data } = await supabase
      .from('estadisticas_jugador')
      .select('*')
      .in('jugador_id', ids)
    estadisticas = data || []
  }

  return (jugadores || []).map((j) => {
    const propias = estadisticas.filter((e) => e.jugador_id === j.id)
    const totales = propias.reduce(
      (acc, e) => ({
        partidos: acc.partidos + 1,
        titularidades: acc.titularidades + (e.titular ? 1 : 0),
        minutos: acc.minutos + (e.minutos_jugados || 0),
        goles: acc.goles + (e.goles || 0),
        asistencias: acc.asistencias + (e.asistencias || 0),
        amarillas: acc.amarillas + (e.tarjetas_amarillas || 0),
        rojas: acc.rojas + (e.tarjetas_rojas || 0),
      }),
      { partidos: 0, titularidades: 0, minutos: 0, goles: 0, asistencias: 0, amarillas: 0, rojas: 0 }
    )
    return { id: j.id, nombre: j.nombre, apellido: j.apellido, ...totales }
  })
}

export async function exportarEstadisticasPDF(categoriaId, categoriaNombre) {
  const filas = await obtenerEstadisticasCategoria(categoriaId)
  // El PDF (y jsPDF) se baja recién al exportar, no al abrir Partidos ni Plantel.
  const { armarEstadisticasPDF } = await importarConRecarga(() => import('./generarEstadisticasPDF'))
  return armarEstadisticasPDF(filas, categoriaNombre)
}

export async function exportarEstadisticasCSV(categoriaId, categoriaNombre) {
  const filas = await obtenerEstadisticasCategoria(categoriaId)

  const encabezado = ['Jugador', 'Partidos', 'Titularidades', 'Minutos', 'Goles', 'Asistencias', 'Amarillas', 'Rojas']
  const lineas = [encabezado.join(',')]
  filas.forEach((f) => {
    lineas.push(
      [
        `"${f.apellido}, ${f.nombre}"`,
        f.partidos,
        f.titularidades,
        f.minutos,
        f.goles,
        f.asistencias,
        f.amarillas,
        f.rojas,
      ].join(',')
    )
  })

  const csv = '﻿' + lineas.join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Estadisticas_${(categoriaNombre || 'categoria').replace(/\s+/g, '_')}.csv`
  a.click()
  URL.revokeObjectURL(url)
}
