// PDF de Evaluaciones (Evaluaciones → Informes): el informe de una jugadora y el resumen del plantel, con el
// estilo único (docs/pdf-estilo.md, etapa 4). Antes se imprimían desde el navegador. Uso interno del cuerpo técnico.
import { COLOR, cargarFoto, crearPdf, formatoNumero, nombreArchivo } from './pdf/estilo.js'
import { informeEvaluacion, nombreJ, plantelEvaluaciones } from './evaluaciones.js'

// Promedios con una decimal y coma (es-AR); «—» si no hay.

const f1 = (n) => formatoNumero(n, 1)
const estadoRec = (rec) => (rec === 'Continuidad' ? 'bien' : rec === 'A evaluar' ? 'atencion' : rec === 'No continuidad' ? 'alerta' : null)

// datos: { j, criterios, evals, nombresEval, stats, modo: 'final' | 'mensual', periodo: 'aaaa-mm', anio }.
// opciones (tests): recursos, foto, fecha, guardar.
export async function generarInformeEvaluacionPDF(datos, opciones = {}) {
  const { j, criterios = [] } = datos
  const r = informeEvaluacion(datos)
  const [p, foto] = await Promise.all([
    crearPdf({ titulo: 'Evaluación · Jugadora', categoria: r.titulo, fecha: opciones.fecha, recursos: opciones.recursos }),
    cargarFoto(j.foto_url, opciones),
  ])
  const { doc, letra, relleno, margen: M } = p
  p.jugadora({ nombre: nombreJ(j), detalle: [j.posicion, r.titulo].filter(Boolean).join(' · '), fotoDataUrl: foto, iniciales: `${j.nombre?.[0] || ''}${j.apellido?.[0] || ''}`.toUpperCase() })

  if (!r.actuales.length) {
    p.sinDatos('Todavía no hay evaluaciones cargadas para este período.')
  } else {
    p.tarjetas([
      { etiqueta: 'Promedio general', valor: f1(r.general), unidad: '/ 5', nota: 'Promedio de los criterios', destacada: true },
      { etiqueta: 'Evaluadores', valor: String(r.actuales.length), nota: 'Del cuerpo técnico' },
      ...(datos.modo === 'final' ? [{ etiqueta: 'Recomendación', estado: estadoRec(r.recPredominante), valor: r.recPredominante, nota: r.recomendaciones || 'Sin recomendaciones' }] : []),
    ], { columnas: datos.modo === 'final' ? 3 : 2 })

    // Promedio por criterio: barras de 0 a 5.
    p.seccion('Por criterio', 'Promedio de los evaluadores, de 1 a 5')
    const bx = M + 190, bw = p.anchoUtil - 190 - 50
    r.porCrit.forEach((x, i) => {
      p.espacio(24)
      const y = p.y + 14
      if (i % 2 === 1) { relleno(COLOR.grisSuave); doc.rect(M, p.y, p.anchoUtil, 24, 'F') }
      letra('Barlow', 'semibold', 10, COLOR.texto); doc.text(p.recortar(x.c.nombre, 180), M + 8, y + 1)
      relleno(COLOR.grisBarra); doc.rect(bx, y - 6, bw, 9, 'F')
      if (x.prom != null) { relleno(COLOR.amarillo); doc.rect(bx, y - 6, (x.prom / 5) * bw, 9, 'F') }
      letra('BarlowCondensed', 'bold', 13, COLOR.texto); doc.text(f1(x.prom), p.ancho - M - 8, y + 2, { align: 'right' })
      p.y += 24
    })
    p.y += 8

    p.seccion('Detalle por evaluador')
    p.tabla({
      columnas: [{ titulo: 'Evaluador', peso: 1.6 }, ...criterios.map((c) => ({ titulo: c.nombre, derecha: true }))],
      filas: r.detalle,
    })

    if (r.comentarios.length) {
      p.seccion('Comentarios')
      for (const c of r.comentarios) {
        p.espacio(40)
        letra('Barlow', 'semibold', 10, COLOR.texto); doc.text(c.evaluador, M, p.y + 10)
        if (c.recomendacion) {
          const ancho = doc.getTextWidth(c.evaluador)
          letra('Barlow', 'semibold', 8.5, COLOR.texto)
          const w = doc.getTextWidth(c.recomendacion) + 14
          relleno(COLOR.amarilloClaro); doc.roundedRect(M + ancho + 10, p.y + 1, w, 13, 6, 6, 'F')
          doc.text(c.recomendacion, M + ancho + 17, p.y + 10.5)
        }
        p.y += 16
        for (const [titulo, texto] of c.partes) p.parrafo(`${titulo}: ${texto}`, { tam: 9, color: COLOR.texto })
        p.y += 4
      }
    }
  }

  if (r.evolucion.length >= 2) {
    p.seccion('Evolución en el año', 'Promedio de cada mes', 150)
    p.graficoLinea({ puntos: r.evolucion, min: 1, max: 5, alto: 110 })
  }

  if (r.temporada) {
    const t = r.temporada
    p.seccion('La temporada', 'Estadísticas oficiales')
    p.tarjetas([
      { etiqueta: 'Partidos', valor: String(t.pj), nota: `${t.titular} como titular`, destacada: true },
      { etiqueta: 'Minutos', valor: formatoNumero(t.min, 0) },
      { etiqueta: 'Goles · asistencias', valor: `${t.goles} · ${t.asist}` },
      { etiqueta: 'Tarjetas', valor: `${t.am} · ${t.ro}`, nota: 'Amarillas · rojas' },
    ], { alto: 64 })
  }
  p.parrafo('Uso interno del cuerpo técnico.', { tam: 8 })

  return p.terminar(nombreArchivo('Evaluacion', j.apellido, j.nombre, datos.modo === 'final' ? `final_${datos.anio}` : datos.periodo), { guardar: opciones.guardar !== false })
}

// datos: { jugadores, criterios, evals, stats, anio }. opciones (tests): recursos, fecha, guardar.
export async function generarPlantelEvaluacionesPDF(datos, opciones = {}) {
  const r = plantelEvaluaciones(datos)
  const p = await crearPdf({ titulo: 'Evaluación final · Plantel', categoria: `Temporada ${datos.anio}`, orientacion: 'landscape', fecha: opciones.fecha, recursos: opciones.recursos })
  p.tarjetas([
    { etiqueta: 'Promedio del plantel', valor: f1(r.promedio), unidad: r.promedio != null ? '/ 5' : '', nota: `${r.evaluadas} de ${r.filas.length} evaluadas`, destacada: true },
    { etiqueta: 'Continuidad', estado: 'bien', valor: String(r.continuidad), nota: 'Recomendación que más se repite' },
    { etiqueta: 'A evaluar', estado: 'atencion', valor: String(r.aEvaluar), nota: r.divididas ? `${r.divididas} con opiniones divididas` : 'Sin opiniones divididas' },
    { etiqueta: 'No continuidad', estado: 'alerta', valor: String(r.noContinuidad) },
  ], { alto: 64 })
  p.seccion('Jugadoras', 'De mayor a menor promedio')
  p.tabla({
    columnas: [
      { titulo: 'Jugadora', peso: 2.6 }, { titulo: 'Promedio', derecha: true, negrita: true }, { titulo: 'Evaluadores', derecha: true },
      { titulo: 'PJ', derecha: true, peso: 0.6 }, { titulo: 'Minutos', derecha: true }, { titulo: 'Goles', derecha: true, peso: 0.7 },
      { titulo: 'Asist.', derecha: true, peso: 0.7 }, { titulo: 'Recomendación', tipo: 'estado', peso: 1.4 },
    ],
    filas: r.filas.map((f) => [nombreJ(f.j), f1(f.g), String(f.n), String(f.st.pj), formatoNumero(f.st.min, 0), String(f.st.goles), String(f.st.asist), estadoRec(f.rec)]),
    final: ['PROMEDIO DEL PLANTEL', f1(r.promedio), '', '', '', '', '', ''],
    vacio: 'No hay jugadoras en esta categoría.',
    altoFila: 17,
  })
  p.parrafo('Recomendación: la que más eligieron los evaluadores (verde: continuidad; amarillo: a evaluar; rojo: no continuidad). «Sin datos»: todavía no tiene recomendación o están divididas. Uso interno del cuerpo técnico.', { tam: 8 })
  return p.terminar(nombreArchivo('Evaluacion_final_plantel', String(datos.anio)), { guardar: opciones.guardar !== false })
}
