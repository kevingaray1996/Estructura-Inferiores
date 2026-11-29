// PDF del perfil de la jugadora (Perfil → «Descargar PDF»), con el estilo único (docs/pdf-estilo.md, etapa 3).
// Dos versiones: deportiva (se puede compartir; nunca lleva salud) y completa (suma médico, nutrición y
// psicología; «CONFIDENCIAL» en cada pie). La estadística individual se compara con la categoría y la posición
// usando los cálculos de Rendimiento. Qué muestra: utils/pdf/contenidoPerfil.js.
import { COLOR, cargarFoto, crearPdf, fechaCorta, formatoNumero, nombreArchivo } from './pdf/estilo.js'
import { GRUPO_PLURAL, rendimientoPerfil, seccionesSegunVersion, subtituloMetrica, tarjetasResumen, textoCambio, textoValorMetrica } from './pdf/contenidoPerfil.js'
import { calcularEdad } from './pdf/portadaPerfil.js'

const fechaDe = (iso) => (iso ? fechaCorta(new Date(`${String(iso).slice(0, 10)}T12:00:00`)) : '—')

// Lee lo que falta para comparar (la categoría en Rendimiento) y arma el PDF. datos.version: 'deportiva' | 'completa'.
export async function generarPerfilPDF(datos, secciones, opciones = {}) {
  const anio = opciones.anio || new Date().getFullYear()
  let rendimiento = null, errorRendimiento = false
  if (secciones.estadisticas && datos.jugador?.categoria_id) {
    try {
      const [{ supabase }, { leerDatosRendimiento }] = await Promise.all([import('../supabaseClient'), import('./rendimiento/lecturas.js')])
      const [lectura, { data: jugadoras, error }] = await Promise.all([
        leerDatosRendimiento(supabase, datos.jugador.categoria_id),
        supabase.from('jugadores').select('id,nombre,apellido,posicion').eq('categoria_id', datos.jugador.categoria_id),
      ])
      if (error) throw error
      const lista = jugadoras?.some((j) => j.id === datos.jugador.id) ? jugadoras : [...(jugadoras || []), datos.jugador]
      rendimiento = rendimientoPerfil({ datos: lectura, jugadoras: lista, jugadora: datos.jugador, anio })
    } catch {
      errorRendimiento = true
    }
  }
  return armarPerfilPDF(datos, secciones, { ...opciones, anio, rendimiento, errorRendimiento })
}

// opciones: rendimiento, errorRendimiento, anio; tests: recursos, foto, fecha, guardar.
export async function armarPerfilPDF(datos, seccionesElegidas, opciones = {}) {
  const {
    jugador, dorsal, totales = {}, fichasMedicas = [], fichasNutricion = [], fichasPsicologicas = [], historialCategorias = [],
    resumenAsistencia, totalAsistenciaMarcada = 0, sesionesFisicas = [], cmjHistorial = [], resumenBienestarMensual, asistenciaReciente,
  } = datos
  const completa = datos.version === 'completa'
  const s = seccionesSegunVersion(seccionesElegidas, datos.version)
  const { rendimiento, anio = new Date().getFullYear() } = opciones
  const categoria = jugador.categorias?.nombre || ''
  const [p, foto] = await Promise.all([
    crearPdf({ titulo: 'Perfil · Resumen', categoria: [categoria, `Temporada ${anio}`].filter(Boolean).join(' · '), version: completa ? 'confidencial' : 'deportiva', conPortada: true, fecha: opciones.fecha, recursos: opciones.recursos }),
    cargarFoto(jugador.foto_url, opciones),
  ])
  const { doc, letra, relleno, trazo, recortar, margen: M } = p
  const iniciales = `${jugador.nombre?.[0] || ''}${jugador.apellido?.[0] || ''}`.toUpperCase()
  const edad = calcularEdad(jugador.fecha_nacimiento, opciones.fecha || new Date())

  // ===== Portada =====
  p.portada({
    antetitulo: completa ? 'Informe de la jugadora · Confidencial' : 'Informe de la jugadora',
    lineasTitulo: [jugador.nombre || '', jugador.apellido || ''],
    subtitulo: [jugador.posicion, dorsal ? `Dorsal ${dorsal}` : ''].filter(Boolean).join(' · '),
    detalle: [edad !== null ? `${edad} años` : '', jugador.pie_habil ? `Pie ${String(jugador.pie_habil).toLowerCase()}` : '', categoria].filter(Boolean).join(' · '),
    jugadora: { fotoDataUrl: foto, iniciales },
    datos: [[String(totales.partidos ?? 0), 'Partidos'], [formatoNumero(totales.minutos ?? 0, 0), 'Minutos'], [String(totales.goles ?? 0), 'Goles'], [String(totales.asistencias ?? 0), 'Asistencias']],
  })

  // ===== Resumen =====
  if (s.generales || s.estadisticas) {
    p.seccion('La temporada', rendimiento ? `${rendimiento.minutosPorPartido.length} partidos de la categoría en ${anio}` : '')
    p.tarjetas(tarjetasResumen({ totales, rendimiento, resumenAsistencia, totalAsistenciaMarcada, cmjHistorial, resumenBienestarMensual }))
  }

  if (s.estadisticas) {
    const filaRanking = (f, fuerte) => {
      p.espacio(32)
      const y = p.y + 18
      relleno(fuerte ? COLOR.amarillo : COLOR.grisSuave); doc.roundedRect(M, y - 17, 50, 26, 5, 5, 'F')
      letra('BarlowCondensed', 'bold', 15, COLOR.texto); doc.text(`${f.puesto}.ª`, M + 25, y + 1, { align: 'center' })
      letra('Barlow', 'normal', 8, COLOR.gris); doc.text(`de ${f.de}`, M + 58, y + 1)
      letra('Barlow', 'semibold', 10.5, COLOR.texto); doc.text(recortar(`${f.metrica.etiqueta} (${subtituloMetrica(f)})`, p.anchoUtil - 300), M + 92, y + 1)
      letra('BarlowCondensed', 'bold', 15, COLOR.texto); doc.text(textoValorMetrica(f), p.ancho - M - 120, y + 1, { align: 'right' })
      letra('Barlow', 'normal', 8.5, COLOR.gris); doc.text(`Categoría: ${textoValorMetrica(f, f.promedioCategoria)}`, p.ancho - M, y + 1, { align: 'right' })
      p.y += 32
    }
    if (rendimiento?.filas.some((f) => f.puesto !== null)) {
      p.seccion('Dónde se destaca', `Puesto en la categoría (${rendimiento.jugadorasEnRanking} jugadoras con datos) · tercio de arriba`, 100)
      if (rendimiento.destaca.length) rendimiento.destaca.forEach((f) => filaRanking(f, true))
      else p.sinDatos('En las métricas de su puesto todavía no está en el tercio de arriba de la categoría.')
      if (rendimiento.margen.length) {
        p.seccion('Dónde tiene más margen', '', 70)
        rendimiento.margen.forEach((f) => filaRanking(f, false))
      }
      if ([...rendimiento.destaca, ...rendimiento.margen].some((f) => f.muestraPequena)) p.aviso('Algunos puestos salen de pocos datos (menos de 180 minutos, 3 partidos o 10 intentos): tomarlos con cuidado.')
    } else {
      p.seccion('Dónde se destaca')
      p.sinDatos(opciones.errorRendimiento ? 'No se pudieron leer los datos de Análisis para comparar con la categoría.' : 'Todavía no hay acciones etiquetadas en Análisis para compararla con la categoría.')
    }

    // Minutos partido a partido: barras (los últimos 5 en amarillo) y el promedio de las que jugaron, punteado.
    const mpp = (rendimiento?.minutosPorPartido || []).slice(-20)
    if (mpp.length >= 2) {
      const promedioCat = mpp.map((m) => m.promedioQuienesJugaron).filter((v) => v !== null)
      const ref = promedioCat.length ? promedioCat.reduce((a, b) => a + b, 0) / promedioCat.length : null
      p.seccion('Minutos partido a partido', mpp.length < rendimiento.minutosPorPartido.length ? 'Últimos 20 partidos' : '', 150)
      const gx = M + 26, gy = p.y + 6, gw = p.anchoUtil - 26, gh = 100
      const px = (i) => gx + 10 + (i / (mpp.length - 1)) * (gw - 20), py = (v) => gy + gh - (Math.min(90, v) / 90) * gh
      letra('Barlow', 'normal', 8, COLOR.gris)
      for (const v of [0, 45, 90]) { trazo(COLOR.grisLinea, 0.6); doc.line(gx, py(v), gx + gw, py(v)); doc.text(`${v}'`, gx - 6, py(v) + 3, { align: 'right' }) }
      const ancho = Math.min(16, (gw - 20) / mpp.length - 3)
      mpp.forEach((m, i) => {
        if (m.minutos === null) return
        if (m.minutos === 0) { letra('Barlow', 'normal', 6.5, COLOR.gris); doc.text('No jugó', px(i), py(0) - 4, { align: 'center' }); return }
        relleno(i >= mpp.length - 5 ? COLOR.amarillo : COLOR.grisBarra); doc.rect(px(i) - ancho / 2, py(m.minutos), ancho, py(0) - py(m.minutos), 'F')
      })
      if (ref !== null) { doc.setLineDashPattern([3, 3], 0); trazo(COLOR.negro, 0.9); doc.line(gx, py(ref), gx + gw, py(ref)); doc.setLineDashPattern([], 0) }
      letra('Barlow', 'normal', 7.5, COLOR.gris)
      const cada = Math.max(1, Math.ceil(mpp.length / 8))
      mpp.forEach((m, i) => { if (i % cada === 0 || i === mpp.length - 1) doc.text(`${String(m.fecha).slice(8, 10)}/${String(m.fecha).slice(5, 7)}`, px(i), gy + gh + 12, { align: 'center' }) })
      const ly = gy + gh + 26
      relleno(COLOR.amarillo); doc.rect(M, ly - 7, 8, 8, 'F'); letra('Barlow', 'normal', 8, COLOR.gris); doc.text('Últimos 5 partidos', M + 12, ly)
      if (ref !== null) {
        doc.setLineDashPattern([3, 3], 0); trazo(COLOR.negro, 0.9); doc.line(M + 110, ly - 3, M + 130, ly - 3); doc.setLineDashPattern([], 0)
        doc.text(`Promedio de las que jugaron: ${formatoNumero(ref, 0)}'`, M + 136, ly)
      }
      p.y = ly + 12
    }

    // ===== Rendimiento en el video =====
    if (rendimiento?.filas.some((f) => f.valor !== null)) {
      p.nuevaPagina(undefined, 'Perfil · Rendimiento en el video')
      p.parrafo(`Sobre los ${rendimiento.partidosConAnalisis} partidos analizados de los ${rendimiento.partidosTemporada} de la temporada: ella tiene acciones en ${rendimiento.partidosAnalizados}, con ${formatoNumero(rendimiento.minutosAnalizados, 0)} minutos y ${rendimiento.totalAcciones} acciones. «Cada 90 minutos» se calcula sobre los partidos analizados que jugó cada una. Métricas de su puesto (${GRUPO_PLURAL[rendimiento.grupo] || 'todas las posiciones'}). Los goles del video no se suman a los oficiales.`)
      const ly = p.y + 6
      letra('Barlow', 'normal', 8.5, COLOR.texto)
      relleno(COLOR.amarillo); doc.rect(M, ly - 7, 18, 8, 'F'); doc.text(jugador.nombre || 'Ella', M + 23, ly)
      relleno(COLOR.negro); doc.rect(M + 80, ly - 10, 2, 13, 'F'); doc.text('Promedio de la categoría', M + 87, ly)
      doc.triangle(M + 214, ly + 2, M + 222, ly + 2, M + 218, ly - 5, 'F'); doc.text(`Promedio de las ${GRUPO_PLURAL[rendimiento.grupo] || 'de su puesto'}`, M + 227, ly)
      doc.text('Derecha: 2.ª mitad contra la 1.ª', p.ancho - M, ly, { align: 'right' })
      p.y = ly + 18
      const bx = M + 198, bw = p.anchoUtil - 198 - 90
      rendimiento.filas.forEach((f, i) => {
        const alto = f.muestraPequena ? 50 : 42
        p.espacio(alto)
        const y = p.y + 18
        if (i % 2 === 1) { relleno(COLOR.grisSuave); doc.rect(M, p.y, p.anchoUtil, alto, 'F') }
        letra('Barlow', 'semibold', 10.5, COLOR.texto); doc.text(f.metrica.etiqueta, M + 8, y)
        letra('Barlow', 'normal', 8, COLOR.gris); doc.text(subtituloMetrica(f) + (f.puesto ? ` · ${f.puesto}.ª de ${f.de}` : ''), M + 8, y + 12)
        letra('BarlowCondensed', 'bold', 18, COLOR.texto); doc.text(textoValorMetrica(f), bx - 12, y + 5, { align: 'right' })
        const tope = f.metrica.porcentaje ? 100 : Math.max(f.maximo || 0, f.valor || 0, f.promedioCategoria || 0, 0.1)
        const x = (v) => bx + (Math.min(tope, Math.max(0, v)) / tope) * bw
        relleno(COLOR.grisBarra); doc.rect(bx, y - 4, bw, 9, 'F')
        if (f.valor !== null) { relleno(COLOR.amarillo); doc.rect(bx, y - 4, x(f.valor) - bx, 9, 'F') }
        if (f.promedioCategoria !== null) { relleno(COLOR.negro); doc.rect(x(f.promedioCategoria) - 1, y - 8, 2, 17, 'F') }
        if (f.promedioPosicion !== null) { relleno(COLOR.negro); const t = x(f.promedioPosicion); doc.triangle(t - 4, y + 16, t + 4, y + 16, t, y + 9, 'F') }
        const cambio = textoCambio(f)
        if (cambio) p.tendencia(p.ancho - M - 70, y + 3, cambio)
        if (f.muestraPequena) p.aviso(`Pocos datos${f.denominador !== null ? `: ${f.denominador} intentos` : ''}`, bx, y + 26)
        p.y += alto
      })
      p.parrafo('Las barras van de 0 al máximo de la categoría (en porcentajes, de 0 a 100). El puesto y los promedios salen de los mismos cálculos de la pantalla Rendimiento.', { tam: 8 })

      // Mapa de acciones: coordenadas tal como se cargaron (la dirección de ataque no se normaliza, como en la app).
      const mapa = rendimiento.mapa
      if (mapa.puntos.length) {
        const fw = p.anchoUtil - 160, fh = fw * 64 / 100
        p.seccion('Mapa de acciones', `${mapa.puntos.length} de ${mapa.total} acciones con ubicación`, fh)
        const fx = M, fy = p.y + 4
        trazo(COLOR.grisLinea, 1.2); relleno([250, 250, 247]); doc.rect(fx, fy, fw, fh, 'FD')
        doc.line(fx + fw / 2, fy, fx + fw / 2, fy + fh); doc.circle(fx + fw / 2, fy + fh / 2, fh * 0.14, 'S')
        doc.rect(fx, fy + fh * 0.19, fw * 0.165, fh * 0.62, 'S'); doc.rect(fx + fw * 0.835, fy + fh * 0.19, fw * 0.165, fh * 0.62, 'S')
        for (const { e, punto } of mapa.puntos) {
          const ax = fx + (punto.x / 100) * fw, ay = fy + (punto.y / 100) * fh
          if (['Exitoso', 'Gol', 'Atajada'].includes(e.resultado)) { relleno(COLOR.amarillo); trazo(COLOR.negro, 0.6); doc.circle(ax, ay, 3, 'FD') }
          else if (['Fallido', 'Fuera', 'Bloqueado'].includes(e.resultado)) { trazo(COLOR.gris, 1); doc.circle(ax, ay, 3, 'S') }
          else { relleno(COLOR.grisBarra); doc.circle(ax, ay, 2.2, 'F') }
        }
        const rx = fx + fw + 16
        letra('Barlow', 'normal', 8.5, COLOR.texto)
        relleno(COLOR.amarillo); trazo(COLOR.negro, 0.6); doc.circle(rx + 4, fy + 12, 4, 'FD'); doc.text('Lograda', rx + 14, fy + 15)
        trazo(COLOR.gris, 1); doc.circle(rx + 4, fy + 30, 4, 'S'); doc.text('Fallada', rx + 14, fy + 33)
        relleno(COLOR.grisBarra); doc.circle(rx + 4, fy + 48, 3, 'F'); doc.text('Sin evaluar', rx + 14, fy + 51)
        if (mapa.evaluados) {
          letra('BarlowCondensed', 'bold', 26, COLOR.texto); doc.text(`${Math.round((mapa.exitosos / mapa.evaluados) * 100)} %`, rx, fy + 96)
          letra('Barlow', 'normal', 8.5, COLOR.gris); doc.text(doc.splitTextToSize('de las acciones evaluadas salieron bien', 130), rx, fy + 110)
        }
        p.y = fy + fh + 10
        p.parrafo('Coordenadas tal como se cargaron en Análisis: la dirección de ataque de cada partido no está normalizada, igual que en la pantalla.', { tam: 8 })
      }
    }
  }

  // ===== Físico =====
  p.cambiarTitulo('Perfil · Físico y compromiso')
  if (s.cmj) {
    p.seccion('Salto (CMJ)', `${cmjHistorial.length} ${cmjHistorial.length === 1 ? 'medición' : 'mediciones'}`, 150)
    const serie = [...cmjHistorial].filter((m) => m?.fecha && Number.isFinite(Number(m.valor_cm))).sort((a, b) => (a.fecha < b.fecha ? -1 : 1))
      .map((m) => ({ etiqueta: `${m.fecha.slice(8, 10)}/${m.fecha.slice(5, 7)}`, valor: Number(m.valor_cm) }))
    if (serie.length) p.graficoLinea({ puntos: serie, alto: 110, sufijo: ' cm' })
    else p.sinDatos('Sin mediciones de CMJ cargadas.')
  }
  if (s.wellness) {
    p.seccion('Wellness', 'Últimos 30 días · escala de 1 a 5 (más alto, más atención)')
    if (resumenBienestarMensual?.length) p.tarjetas(resumenBienestarMensual.map((m) => ({ etiqueta: m.label, valor: formatoNumero(m.promedio) })), { columnas: resumenBienestarMensual.length, alto: 60 })
    else p.sinDatos('Sin respuestas de wellness en los últimos 30 días.')
  }
  if (s.fisico) {
    const conDatos = sesionesFisicas.filter((x) => ['distancia_total_m', 'distancia_alta_intensidad_m', 'sprints', 'velocidad_maxima_kmh', 'player_load'].some((k) => x[k] !== null && x[k] !== undefined))
    p.seccion('Físico (GPS)', conDatos.length > 10 ? `Últimas 10 de ${conDatos.length} sesiones` : '')
    const n = (v, d = 0) => (v === null || v === undefined ? '—' : formatoNumero(Number(v), d))
    p.tabla({
      columnas: [{ titulo: 'Fecha' }, { titulo: 'Sesión', peso: 2 }, { titulo: 'Distancia (m)', derecha: true, peso: 1.2 }, { titulo: 'Alta int. (m)', derecha: true, peso: 1.2 }, { titulo: 'Sprints', derecha: true, peso: 0.8 }, { titulo: 'Vel. máx (km/h)', derecha: true, peso: 1.3 }, { titulo: 'Load', derecha: true, peso: 0.8 }],
      filas: conDatos.slice(-10).reverse().map((x) => [fechaDe(x.fecha), x.partidos ? `Partido vs ${x.partidos.rival}` : x.tipo || '—', n(x.distancia_total_m), n(x.distancia_alta_intensidad_m), n(x.sprints), n(x.velocidad_maxima_kmh, 1), n(x.player_load)]),
      vacio: 'Sin datos de GPS cargados.',
    })
  }
  if (s.asistencia) {
    p.seccion('Asistencia a entrenamientos')
    if (!totalAsistenciaMarcada) p.sinDatos('Sin registros de asistencia.')
    else {
      const r = resumenAsistencia || {}
      p.tarjetas([
        { etiqueta: 'Presente', valor: String(r.presente || 0), destacada: true }, { etiqueta: 'Tarde', valor: String(r.tarde || 0) },
        { etiqueta: 'Ausente', valor: String(r.ausente || 0) }, { etiqueta: 'Lesión o enfermedad', valor: String((r.lesionado || 0) + (r.enfermo || 0)), nota: 'Justificadas: no cuentan' },
      ], { alto: 60 })
      if (asistenciaReciente?.total > 0) {
        const q = asistenciaReciente.resumen
        p.parrafo(`Últimos 14 días: ${q.presente} presente · ${q.tarde} tarde · ${q.ausente} ausente · ${q.lesionado + q.enfermo} justificadas.`)
      }
    }
  }
  if (s.trayectoria) {
    p.seccion('Trayectoria entre categorías')
    p.tabla({
      columnas: [{ titulo: 'Fecha' }, { titulo: 'De', peso: 1.5 }, { titulo: 'A', peso: 1.5 }, { titulo: 'Temporada' }],
      filas: historialCategorias.map((h) => [fechaDe(h.fecha), h.categoria_anterior?.nombre || '—', h.categoria_nueva?.nombre || '—', h.temporada ? String(h.temporada) : '—']),
      vacio: 'Sin cambios de categoría registrados.',
    })
  }

  // ===== Salud (solo la versión completa) =====
  const registros = (titulo, fichas, vacio, extra) => {
    p.seccion(titulo)
    if (!fichas.length) { p.sinDatos(vacio); return }
    for (const f of fichas) {
      p.espacio(30)
      letra('Barlow', 'semibold', 9.5, COLOR.texto); doc.text(fechaDe(f.fecha), M, p.y + 10)
      const detalle = extra?.(f)
      if (detalle?.texto) { letra('Barlow', 'semibold', 9, detalle.color || COLOR.gris); doc.text(detalle.texto, M + 80, p.y + 10) }
      p.y += 14
      if (f.descripcion) p.parrafo(f.descripcion, { tam: 9, color: COLOR.texto })
      else p.y += 4
    }
  }
  if (completa && (s.medico || s.nutricion || s.psicologia)) {
    p.nuevaPagina(undefined, 'Perfil · Salud (confidencial)')
    if (s.medico) registros('Historial médico', fichasMedicas, 'Sin registros médicos.', (f) => ({ texto: f.recuperado ? 'Recuperada' : 'Activa', color: f.recuperado ? COLOR.verde : COLOR.rojo }))
    if (s.nutricion) registros('Nutrición', fichasNutricion, 'Sin registros nutricionales.', (f) => ({ texto: [f.peso ? `${f.peso} kg` : '', f.altura ? `${f.altura} cm` : '', f.alerta_peso ? 'Alerta de peso' : ''].filter(Boolean).join(' · '), color: f.alerta_peso ? COLOR.rojo : COLOR.gris }))
    if (s.psicologia) registros('Psicología', fichasPsicologicas, 'Sin registros de psicología.')
  }

  return p.terminar(nombreArchivo('Perfil', jugador.apellido, jugador.nombre, completa ? 'completo' : 'deportivo'), { guardar: opciones.guardar !== false })
}
