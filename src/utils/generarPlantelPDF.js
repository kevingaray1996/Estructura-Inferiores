// PDF del plantel (Plantel → «Descargar PDF»), con el estilo único (docs/pdf-estilo.md).
// Recibe la misma lista que muestra la pantalla (la categoría, con dorsales y minutos/goles), así el PDF y la
// pantalla coinciden. Qué muestra: utils/pdf/contenidoPlanilla.js.
import { COLOR, crearPdf, formatoNumero, nombreArchivo } from './pdf/estilo.js'
import { resumenPlantel } from './pdf/contenidoPlanilla.js'
import { cargarImagenCuadradaDataURL } from './pdf/imagenes.js'

const iniciales = (j) => `${j?.nombre?.[0] || ''}${j?.apellido?.[0] || ''}`.toUpperCase()
const COLOR_ESTADO = { bien: COLOR.verde, alerta: COLOR.rojo }

// datos: { jugadores, dorsales, estadisticas, categoriaNombre }. opciones (tests): recursos, fotos ({ id: dataUrl }), fecha, guardar.
export async function generarPlantelPDF({ jugadores = [], dorsales = {}, estadisticas = {}, categoriaNombre = '' } = {}, opciones = {}) {
  const r = resumenPlantel(jugadores, { dorsales, estadisticas })
  const fotos = opciones.recursos ? (opciones.fotos || {}) : Object.fromEntries(await Promise.all(
    jugadores.filter((j) => j.foto_url).map(async (j) => [j.id, await cargarImagenCuadradaDataURL(j.foto_url)]),
  ))
  const p = await crearPdf({ titulo: 'Plantel', categoria: categoriaNombre, fecha: opciones.fecha, recursos: opciones.recursos })
  const { doc, letra, relleno, imagen, recortar, margen: M } = p

  p.tarjetas([
    { etiqueta: 'Jugadoras', valor: String(r.total), nota: categoriaNombre || 'Plantel', destacada: true },
    { etiqueta: 'Disponibles', estado: 'bien', valor: String(r.disponibles), nota: 'Para entrenar y jugar' },
    { etiqueta: 'Lesionadas', estado: 'alerta', valor: String(r.lesionadas), nota: 'Con lesión cargada' },
    { etiqueta: 'No disponibles', valor: String(r.noDisponibles), nota: 'Suspendidas y otras' },
  ], { alto: 70 })

  if (!r.lineas.length) p.sinDatos('Todavía no hay jugadoras cargadas en esta categoría.')

  // Fichas de a 3 por fila: foto con anillo, dorsal, nombre, puesto, estado y minutos/goles de la temporada.
  const columnas = 3, gap = 8, w = (p.anchoUtil - gap * (columnas - 1)) / columnas, h = 54
  for (const linea of r.lineas) {
    p.seccion(linea.titulo, `${linea.jugadoras.length} ${linea.jugadoras.length === 1 ? 'jugadora' : 'jugadoras'}`, h)
    linea.jugadoras.forEach((f, i) => {
      if (i % columnas === 0) { if (i > 0) p.y += h + gap; p.espacio(h + gap) }
      const x = M + (i % columnas) * (w + gap), y = p.y
      relleno(COLOR.grisSuave); doc.roundedRect(x, y, w, h, 6, 6, 'F')
      const cx = x + 28, cy = y + h / 2, rad = 19
      relleno(COLOR.amarillo); doc.circle(cx, cy, rad, 'F')
      const foto = fotos[f.jugadora.id]
      if (foto) {
        doc.saveGraphicsState(); doc.circle(cx, cy, rad - 2.5, null); doc.clip(); doc.discardPath()
        imagen(foto, cx - rad + 2.5, cy - rad + 2.5, 2 * (rad - 2.5), 2 * (rad - 2.5)); doc.restoreGraphicsState()
      } else {
        relleno(COLOR.blanco); doc.circle(cx, cy, rad - 2.5, 'F')
        letra('BarlowCondensed', 'bold', 14, COLOR.texto); doc.text(iniciales(f.jugadora), cx, cy + 5, { align: 'center' })
      }
      // Dorsal en un círculo negro sobre la foto.
      if (f.dorsal !== null) {
        relleno(COLOR.negro); doc.circle(cx + 15, cy - 13, 8.5, 'F')
        letra('BarlowCondensed', 'bold', 10, COLOR.amarillo); doc.text(String(f.dorsal), cx + 15, cy - 9.6, { align: 'center' })
      }
      const tx = x + 56, anchoTexto = w - 64
      letra('BarlowCondensed', 'bold', 12.5, COLOR.texto)
      doc.text(recortar(String(f.jugadora.apellido || '').toUpperCase(), anchoTexto), tx, y + 14)
      letra('Barlow', 'normal', 9, COLOR.texto)
      doc.text(recortar([f.jugadora.nombre, f.abreviatura].filter(Boolean).join(' · '), anchoTexto), tx, y + 26)
      // Estado: punto de color + palabra.
      relleno(COLOR_ESTADO[f.estado.clave] || COLOR.grisBarra); doc.circle(tx + 3.5, y + 35, 3.5, 'F')
      letra('Barlow', 'semibold', 8.5, COLOR.texto); doc.text(f.estado.texto, tx + 11, y + 38)
      letra('Barlow', 'normal', 8, COLOR.gris)
      doc.text(recortar(`${formatoNumero(f.minutos, 0)} min · ${f.goles} ${f.goles === 1 ? 'gol' : 'goles'}`, anchoTexto), tx, y + 49)
    })
    p.y += h + gap
  }
  p.parrafo('Dorsal: el último con el que fue citada. Minutos y goles: estadísticas oficiales de la temporada.', { tam: 8.5 })

  return p.terminar(nombreArchivo('Plantel', categoriaNombre), { guardar: opciones.guardar !== false })
}
