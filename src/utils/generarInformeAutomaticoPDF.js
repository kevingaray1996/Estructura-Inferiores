// PDF de un Informe automático (Informes → «Descargar PDF»), con el estilo único (docs/pdf-estilo.md, etapa 4).
// Recibe la misma tabla que muestra la pantalla (columnas y filas ya calculadas), así coinciden. Antes se imprimía
// desde el navegador.
import { crearPdf, formatoNumero, nombreArchivo } from './pdf/estilo.js'

const NUMERICAS = new Set(['minutos', 'partidosRegistrados', 'goles', 'asistencias', 'registrosActivos'])

// datos: { titulo, periodo (texto), nota (aclaración de la consulta o ''), columnas [{ key, label }], filas }.
// opciones (tests): recursos, fecha, guardar.
export async function generarInformeAutomaticoPDF({ titulo, periodo = '', nota = '', columnas = [], filas = [] }, opciones = {}) {
  const p = await crearPdf({ titulo: `Informe · ${titulo}`, categoria: periodo, fecha: opciones.fecha, recursos: opciones.recursos })
  const suma = (key) => filas.reduce((s, f) => s + (Number(f[key]) || 0), 0)
  const tarjetas = [{ etiqueta: 'Resultados', valor: String(filas.length), nota: filas.length === 1 ? 'jugadora' : 'jugadoras', destacada: true }]
  for (const c of columnas.filter((c) => NUMERICAS.has(c.key)).slice(0, 3)) {
    tarjetas.push({ etiqueta: `Total · ${c.label}`, valor: formatoNumero(suma(c.key), 0) })
  }
  p.tarjetas(tarjetas, { columnas: Math.max(2, tarjetas.length), alto: 64 })
  if (nota) p.parrafo(nota, { tam: 9 })
  p.seccion(titulo, periodo)
  p.tabla({
    columnas: columnas.map((c, i) => ({ titulo: c.label, derecha: NUMERICAS.has(c.key), peso: i === 0 ? 2.4 : 1 })),
    filas: filas.map((f) => columnas.map((c) => (NUMERICAS.has(c.key) ? formatoNumero(Number(f[c.key]) || 0, 0) : String(f[c.key] ?? '')))),
    vacio: 'No hay resultados para esta consulta y temporada.',
  })
  p.parrafo('Los informes dependen de que las estadísticas y los registros estén completos. Los minutos se suman desde los registros de partidos disponibles.', { tam: 8 })
  return p.terminar(nombreArchivo('Informe', titulo, periodo), { guardar: opciones.guardar !== false })
}
