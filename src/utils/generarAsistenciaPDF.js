// PDF de asistencia (Asistencia → elegir fechas → «Descargar PDF»), con el estilo único (docs/pdf-estilo.md).
// Resumen por jugadora con su porcentaje (el mismo cálculo de la portada del perfil) y una grilla día por día.
// Qué muestra: utils/pdf/contenidoPlanilla.js.
import { COLOR, crearPdf, fechaCorta, nombreArchivo } from './pdf/estilo.js'
import { AUSENCIAS_PARA_MARCAR, bloquesDeFechas, ESTADOS_ASISTENCIA, resumenAsistencia } from './pdf/contenidoPlanilla.js'

const fechaDe = (iso) => fechaCorta(new Date(`${iso}T12:00:00`))
const diaMes = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
// Color de cada casilla de la grilla: ausente en rojo (alerta), tarde en amarillo, justificadas en gris.
const CASILLA = {
  presente: { fondo: null, texto: COLOR.gris },
  tarde: { fondo: COLOR.amarilloClaro, texto: COLOR.texto },
  ausente: { fondo: COLOR.rojo, texto: COLOR.blanco },
  lesionado: { fondo: COLOR.grisBarra, texto: COLOR.texto },
  enfermo: { fondo: COLOR.grisBarra, texto: COLOR.texto },
}

export async function generarAsistenciaPDF(categoriaId, categoriaNombre, desdeISO, hastaISO, opciones = {}) {
  // La lectura de la base se carga recién acá (así este archivo se puede probar sin Supabase).
  const [{ supabase }, { obtenerJugadoresDeCategoria }] = await Promise.all([import('../supabaseClient'), import('./jugadoresCategoria')])
  const { data: categoriasData } = await supabase.from('categorias').select('id, es_reserva')
  const { data: jugadoresData } = await obtenerJugadoresDeCategoria(supabase, categoriaId, categoriasData)
  const jugadores = jugadoresData || []
  const ids = jugadores.map((j) => j.id)
  let asistencias = []
  if (ids.length > 0) {
    const { data } = await supabase
      .from('asistencias')
      .select('*')
      .in('jugador_id', ids)
      .gte('fecha', desdeISO)
      .lte('fecha', hastaISO)
      .order('fecha', { ascending: true })
    asistencias = data || []
  }
  return armarAsistenciaPDF({ jugadores, asistencias, categoriaNombre, desdeISO, hastaISO }, opciones)
}

// opciones (tests): recursos, fecha, guardar.
export async function armarAsistenciaPDF({ jugadores = [], asistencias = [], categoriaNombre = '', desdeISO, hastaISO }, opciones = {}) {
  const r = resumenAsistencia(jugadores, asistencias)
  const periodo = `${fechaDe(desdeISO)} al ${fechaDe(hastaISO)}`
  const p = await crearPdf({ titulo: 'Asistencia', categoria: [categoriaNombre, periodo].filter(Boolean).join(' · '), orientacion: 'landscape', fecha: opciones.fecha, recursos: opciones.recursos })
  const { doc, letra, relleno, recortar, margen: M } = p

  p.tarjetas([
    { etiqueta: 'Asistencia promedio', valor: r.promedio === null ? '—' : `${r.promedio} %`, nota: 'Presentes y tardes sobre las sesiones', destacada: true },
    { etiqueta: 'Sesiones registradas', valor: String(r.fechas.length), nota: periodo },
    { etiqueta: `Con ${AUSENCIAS_PARA_MARCAR} o más ausencias`, estado: 'alerta', valor: String(r.marcadas), nota: r.marcadas ? 'Ver la columna Aviso' : 'Ninguna jugadora' },
    { etiqueta: 'Ausencias justificadas', valor: String(r.justificadas), nota: 'Lesión o enfermedad (no cuentan)' },
  ], { alto: 64 })

  p.seccion('Resumen por jugadora', 'De menor a mayor asistencia')
  p.tabla({
    columnas: [
      { titulo: 'Jugadora', peso: 3 }, { titulo: 'Presente', derecha: true }, { titulo: 'Tarde', derecha: true }, { titulo: 'Ausente', derecha: true },
      { titulo: 'Lesionada', derecha: true }, { titulo: 'Enferma', derecha: true }, { titulo: 'Asistencia', derecha: true, negrita: true }, { titulo: 'Aviso', peso: 1.5 },
    ],
    filas: r.ordenadas.map((f) => [
      `${f.jugadora.apellido}, ${f.jugadora.nombre}`, String(f.conteo.presente), String(f.conteo.tarde), String(f.conteo.ausente),
      String(f.conteo.lesionado), String(f.conteo.enfermo), f.porcentaje === null ? '—' : `${f.porcentaje} %`,
      f.marcada ? `${f.conteo.ausente} ausencias` : f.registros ? '' : 'Sin registros',
    ]),
    final: ['PROMEDIO DE LA CATEGORÍA', '', '', '', '', '', r.promedio === null ? '—' : `${r.promedio} %`, ''],
    vacio: 'No hay jugadoras en esta categoría.',
    altoFila: 17,
  })

  // Grilla día por día: una fila por jugadora (mismo orden), una columna por sesión; si hay muchas, en bloques.
  if (r.fechas.length) {
    const anchoNombre = 170, anchoCasilla = 26, altoFila = 15
    const porBloque = Math.max(1, Math.floor((p.anchoUtil - anchoNombre) / anchoCasilla))
    const bloques = bloquesDeFechas(r.fechas, porBloque)
    bloques.forEach((fechas, b) => {
      p.seccion('Día por día', bloques.length > 1 ? `Parte ${b + 1} de ${bloques.length}` : 'P presente · T tarde · A ausente · L lesionada · E enferma', 24 + altoFila * 3)
      const anchoGrilla = anchoNombre + fechas.length * anchoCasilla
      const cabecera = () => {
        relleno(COLOR.negro); doc.rect(M, p.y, anchoGrilla, 20, 'F')
        letra('BarlowCondensed', 'bold', 9, COLOR.blanco); doc.text('JUGADORA', M + 8, p.y + 13.5)
        letra('BarlowCondensed', 'semibold', 8, COLOR.blanco)
        fechas.forEach((f, i) => doc.text(diaMes(f), M + anchoNombre + i * anchoCasilla + anchoCasilla / 2, p.y + 13.5, { align: 'center' }))
        p.y += 20
      }
      cabecera()
      r.ordenadas.forEach((f, n) => {
        if (p.espacio(altoFila)) cabecera()
        if (n % 2 === 1) { relleno(COLOR.grisSuave); doc.rect(M, p.y, anchoGrilla, altoFila, 'F') }
        letra('Barlow', 'semibold', 8.5, COLOR.texto)
        doc.text(recortar(`${f.jugadora.apellido}, ${f.jugadora.nombre}`, anchoNombre - 14), M + 8, p.y + 10.5)
        fechas.forEach((fecha, i) => {
          const estado = f.porFecha[fecha]
          if (!estado) return
          const x = M + anchoNombre + i * anchoCasilla
          const c = CASILLA[estado] || CASILLA.presente
          if (c.fondo) { relleno(c.fondo); doc.roundedRect(x + 3, p.y + 2, anchoCasilla - 6, altoFila - 4, 2, 2, 'F') }
          letra('BarlowCondensed', 'bold', 8.5, c.texto)
          doc.text(ESTADOS_ASISTENCIA[estado]?.letra || '?', x + anchoCasilla / 2, p.y + 10.5, { align: 'center' })
        })
        p.y += altoFila
      })
      p.y += 8
    })
  }
  p.parrafo('Asistencia: presentes y tardes sobre las sesiones registradas; lesión y enfermedad son ausencias justificadas y no cuentan. Es el mismo cálculo de la portada del perfil.', { tam: 8.5 })

  return p.terminar(nombreArchivo('Asistencia', categoriaNombre || 'categoria', desdeISO, 'a', hastaISO), { guardar: opciones.guardar !== false })
}
