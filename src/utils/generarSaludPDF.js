// Informes de salud en PDF con el estilo único (docs/pdf-estilo.md): el de una jugadora (desde su ficha médica) y el
// del área de Médicos. Son CONFIDENCIALES (uso interno) e incluyen las observaciones del médico.
// Qué muestran: utils/pdf/contenidoSalud.js. Los ven solo médico, preparador físico y coordinación.
import { COLOR, cargarFoto, crearPdf, nombreArchivo } from './pdf/estilo.js'
import { PERIODOS_INFORME, datosInformeArea, datosInformeJugadora } from './pdf/contenidoSalud.js'
import { hoyISO } from './vueltaJugar.js'

const inicialesDe = (j) => `${j?.nombre?.[0] || ''}${j?.apellido?.[0] || ''}`.toUpperCase()

// datos: { jugadora, fichas, resumen (resumenSalud), nutricion, disponibilidad (resumenDisponibilidad o null), hoy }.
// opciones (tests): recursos, foto, fecha, guardar.
export async function generarInformeSaludJugadoraPDF(datos, opciones = {}) {
  const { jugadora } = datos
  const d = datosInformeJugadora({ ...datos, hoy: datos.hoy || hoyISO() })
  const [p, foto] = await Promise.all([
    crearPdf({ titulo: 'Informe de salud', categoria: jugadora.categorias?.nombre || '', version: 'confidencial', fecha: opciones.fecha, recursos: opciones.recursos }),
    cargarFoto(jugadora.foto_url, opciones),
  ])
  p.jugadora({ nombre: d.nombre, detalle: d.detalle, fotoDataUrl: foto, iniciales: inicialesDe(jugadora) })
  p.tarjetas(d.tarjetas, { columnas: 4, alto: 74 })

  p.seccion('Situación de hoy')
  if (!d.situacion.length) p.sinDatos('Sin situaciones abiertas: no tiene molestias ni lesiones en seguimiento.')
  for (const x of d.situacion) p.bloque({ titulo: x.titulo, detalle: x.detalle, color: x.vencida ? COLOR.rojo : COLOR.amarillo })

  p.seccion('Cuerpo', 'Datos de Nutrición')
  if (!d.cuerpo.tarjetas.length) p.sinDatos('Sin peso ni altura cargados en Nutrición.')
  else p.tarjetas(d.cuerpo.tarjetas, { columnas: 3, alto: 68 })
  if (d.cuerpo.aviso) p.aviso(d.cuerpo.aviso)

  p.seccion('Historial de lesiones y molestias', 'De la más reciente a la más antigua')
  if (!d.historial.length) p.sinDatos('Sin registros médicos cargados.')
  for (const h of d.historial) p.bloque({ titulo: h.titulo, detalle: h.detalle, texto: h.texto, color: h.grave ? COLOR.rojo : h.abierta ? COLOR.amarillo : COLOR.grisBarra })

  if (d.repetidas.length) {
    p.seccion('Zonas que se repiten')
    for (const r of d.repetidas) p.aviso(r)
  }
  p.parrafo('Informe confidencial de uso interno. Resume los datos cargados en la app: no es un diagnóstico ni reemplaza la evaluación de un profesional.', { tam: 8.5 })

  return p.terminar(nombreArchivo('Informe_salud', jugadora.apellido, jugadora.nombre), { guardar: opciones.guardar !== false })
}

// datos: { fichas, jugadores (las del filtro de la pantalla), periodo ('anio' | '90' | 'todo'), categoria (texto), hoy }.
export async function generarInformeMedicoAreaPDF(datos, opciones = {}) {
  const periodo = datos.periodo in PERIODOS_INFORME ? datos.periodo : 'anio'
  const d = datosInformeArea({ ...datos, periodo, hoy: datos.hoy || hoyISO() })
  const p = await crearPdf({ titulo: 'Informe médico', categoria: datos.categoria || 'Todas las categorías', version: 'confidencial', fecha: opciones.fecha, recursos: opciones.recursos })

  p.tarjetas(d.tarjetas, { columnas: 4, alto: 76 })

  p.seccion('Zonas con más registros', d.periodo)
  p.tabla({ columnas: [{ titulo: 'Zona', peso: 3 }, { titulo: 'Registros', derecha: true, peso: 1 }], filas: d.zonas, vacio: 'Sin registros en este período.' })

  if (d.categorias.length) {
    p.seccion('Por categoría', d.periodo)
    p.tabla({ columnas: [{ titulo: 'Categoría', peso: 3 }, { titulo: 'Registros', derecha: true, peso: 1 }, { titulo: 'Días sin jugar', derecha: true, peso: 1.2 }], filas: d.categorias })
  }

  p.seccion('Zonas que se repiten', 'Últimos 6 meses')
  p.tabla({
    columnas: [{ titulo: 'Jugadora', peso: 2.4 }, { titulo: 'Zona', peso: 2 }, { titulo: 'Veces', derecha: true, peso: 0.8 }, { titulo: 'Último registro', derecha: true, peso: 1.3 }],
    filas: d.repetidas, vacio: 'Ninguna jugadora repite zona.',
  })

  p.seccion('Afuera hoy', 'Marcadas como lesionadas')
  p.tabla({
    columnas: [{ titulo: 'Jugadora', peso: 2.2 }, { titulo: 'Categoría', peso: 1.6 }, { titulo: 'Etapa', peso: 1.4 }, { titulo: 'Vuelta estimada', derecha: true, peso: 1.3 }, { titulo: 'Días afuera', derecha: true, peso: 1 }],
    filas: d.afuera, vacio: 'No hay jugadoras lesionadas.',
  })
  p.parrafo('Informe confidencial de uso interno. Cuenta lo cargado en las fichas médicas: no es un diagnóstico.', { tam: 8.5 })

  return p.terminar(nombreArchivo('Informe_medico', datos.categoria || 'area'), { guardar: opciones.guardar !== false })
}
