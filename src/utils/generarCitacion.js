// PDF de la citación (Partidos → tarjeta del partido → PDF), con el estilo único (docs/pdf-estilo.md).
// Una hoja: partido, fecha/hora/lugar, titulares con la cancha, suplentes y cuerpo técnico.
// Qué muestra: utils/pdf/contenidoPlanilla.js.
import { COLOR, crearPdf, nombreArchivo } from './pdf/estilo.js'
import { armarCitacion, etiquetaCancha, fechaPartido, horaPartido, lineaDe, textoCitada } from './pdf/contenidoPlanilla.js'
import { cargarImagenCuadradaDataURL, cargarImagenReducidaDataURL } from './pdf/imagenes.js'
import { NOMBRE_CLUB } from '../config/club.js'

const inicialesDe = (texto) => String(texto || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()

export async function generarCitacionPDF(partidoId, opciones = {}) {
  // La lectura de la base se carga recién acá (así el dibujo se puede probar sin Supabase).
  const { supabase } = await import('../supabaseClient')
  const { data: partido } = await supabase.from('partidos').select('*, categorias(nombre)').eq('id', partidoId).single()
  const { data: citaciones } = await supabase.from('citaciones').select('*, jugadores(nombre, apellido, foto_url, posicion)').eq('partido_id', partidoId)
  if (!partido || !citaciones || citaciones.length === 0) {
    alert('Todavía no hay convocatoria cargada para este partido.')
    return null
  }
  const { data: staffData } = await supabase.from('perfiles').select('*').eq('aparece_en_pdf', true).order('orden_pdf', { ascending: true, nullsFirst: false })
  const staff = staffData || []
  const [escudoRival, fotosJugadoras, fotosStaff] = await Promise.all([
    partido.escudo_url ? cargarImagenReducidaDataURL(partido.escudo_url, 240) : null,
    Promise.all(citaciones.map(async (c) => [c.jugador_id, c.jugadores?.foto_url ? await cargarImagenCuadradaDataURL(c.jugadores.foto_url) : null])),
    Promise.all(staff.map(async (s) => [s.email, s.foto_url ? await cargarImagenCuadradaDataURL(s.foto_url) : null])),
  ])
  return armarCitacionPDF({ partido, citaciones, staff }, { ...opciones, escudoRival, fotos: Object.fromEntries(fotosJugadoras), fotosStaff: Object.fromEntries(fotosStaff) })
}

// opciones: escudoRival, fotos ({ jugador_id: dataUrl }), fotosStaff ({ email: dataUrl }); tests: recursos, fecha, guardar.
export async function armarCitacionPDF({ partido, citaciones = [], staff = [] }, opciones = {}) {
  const cit = armarCitacion(citaciones)
  const fotos = opciones.fotos || {}, fotosStaff = opciones.fotosStaff || {}
  const categoriaNombre = partido.categorias?.nombre || ''
  const p = await crearPdf({ titulo: 'Citación', categoria: [categoriaNombre, partido.formacion].filter(Boolean).join(' · '), fecha: opciones.fecha, recursos: opciones.recursos })
  const { doc, letra, relleno, trazo, imagen, recortar, margen: M } = p
  const W = p.ancho

  // Foto en círculo (o iniciales) con anillo de color.
  const avatar = (foto, cx, cy, r, ini, anillo = COLOR.amarillo, fondo = COLOR.grisSuave) => {
    relleno(anillo); doc.circle(cx, cy, r, 'F')
    const ri = r - Math.max(1.5, r * 0.12)
    if (foto) {
      doc.saveGraphicsState(); doc.circle(cx, cy, ri, null); doc.clip(); doc.discardPath()
      imagen(foto, cx - ri, cy - ri, 2 * ri, 2 * ri); doc.restoreGraphicsState()
    } else {
      relleno(fondo); doc.circle(cx, cy, ri, 'F')
      letra('BarlowCondensed', 'bold', Math.max(6, r * 0.8), COLOR.texto); doc.text(ini || '–', cx, cy + r * 0.28, { align: 'center' })
    }
  }
  const escudoOLetra = (dataUrl, cx, cy, tam, letraRespaldo) => {
    if (dataUrl) { imagen(dataUrl, cx - tam / 2, cy - tam / 2, tam, tam); return }
    relleno(COLOR.grisBarra); doc.circle(cx, cy, tam / 2, 'F')
    letra('BarlowCondensed', 'bold', tam * 0.45, COLOR.texto); doc.text(letraRespaldo, cx, cy + tam * 0.16, { align: 'center' })
  }

  // ===== Partido =====
  const fy = p.y + 26, tam = 46
  const anchoNombre = W / 2 - 25 - (M + tam + 12)
  // Nombre del equipo: la letra se achica hasta 13 pt antes de cortar el texto.
  const nombreEquipo = (texto, x, alinear) => {
    let t = 20
    letra('BarlowCondensed', 'bold', t, COLOR.texto)
    while (t > 13 && doc.getTextWidth(texto) > anchoNombre) { t -= 1; letra('BarlowCondensed', 'bold', t, COLOR.texto) }
    doc.text(recortar(texto, anchoNombre), x, fy + 7, alinear ? { align: alinear } : undefined)
  }
  escudoOLetra(p.escudo, M + tam / 2, fy, tam, 'C')
  nombreEquipo(NOMBRE_CLUB.toUpperCase(), M + tam + 12)
  escudoOLetra(opciones.escudoRival || null, W - M - tam / 2, fy, tam, (partido.rival?.[0] || '?').toUpperCase())
  nombreEquipo(String(partido.rival || 'Rival').toUpperCase(), W - M - tam - 12, 'right')
  relleno(COLOR.amarillo); doc.circle(W / 2, fy, 19, 'F')
  letra('BarlowCondensed', 'extrabolditalic', 15, COLOR.negro); doc.text('VS', W / 2, fy + 5.5, { align: 'center' })
  const sub = [partido.numero_fecha ? `Fecha ${partido.numero_fecha}` : '', partido.local_visitante === 'visitante' ? 'De visitante' : partido.local_visitante === 'local' ? 'De local' : ''].filter(Boolean).join(' · ')
  if (sub) { letra('Barlow', 'semibold', 9, COLOR.gris); doc.text(sub, W / 2, fy + 34, { align: 'center' }) }
  p.y = fy + 46

  // ===== Fecha, hora y lugar =====
  p.tarjetas([
    { etiqueta: 'Fecha', valor: fechaPartido(partido.fecha), destacada: true },
    { etiqueta: 'Hora', valor: horaPartido(partido.hora), peso: 0.7 },
    { etiqueta: 'Lugar', valor: partido.lugar || '—', peso: 1.8 },
  ], { columnas: 3, alto: 58 })

  // ===== Titulares · cancha · suplentes =====
  p.seccion('Convocadas', `${cit.total} en total · ${cit.titulares.length} titulares · ${cit.suplentes.length} suplentes`)
  const gap = 14, canchaW = 196, canchaH = canchaW * 1.45
  const colW = (p.anchoUtil - canchaW - gap * 2) / 2
  const xTit = M, xCancha = M + colW + gap, xSup = xCancha + canchaW + gap
  const y0 = p.y + 4

  // Cancha oscura con líneas blancas y fichas con anillo amarillo.
  relleno([30, 30, 27]); doc.roundedRect(xCancha, y0, canchaW, canchaH, 8, 8, 'F')
  trazo(COLOR.blanco, 0.7)
  doc.rect(xCancha + 8, y0 + 8, canchaW - 16, canchaH - 16)
  doc.line(xCancha + 8, y0 + canchaH / 2, xCancha + canchaW - 8, y0 + canchaH / 2)
  doc.circle(xCancha + canchaW / 2, y0 + canchaH / 2, canchaW * 0.14, 'S')
  doc.rect(xCancha + canchaW * 0.25, y0 + 8, canchaW * 0.5, canchaH * 0.13)
  doc.rect(xCancha + canchaW * 0.25, y0 + canchaH - 8 - canchaH * 0.13, canchaW * 0.5, canchaH * 0.13)
  if (!cit.enCancha.length) {
    letra('Barlow', 'normal', 9, COLOR.grisSobreNegro); doc.text('Formación no definida', xCancha + canchaW / 2, y0 + canchaH / 2 - 8, { align: 'center' })
  }
  cit.enCancha.forEach(({ c, pos }) => {
    const px = xCancha + 10 + (pos.x / 100) * (canchaW - 20), py = y0 + 10 + (pos.y / 100) * (canchaH - 20), r = 12
    avatar(fotos[c.jugador_id], px, py, r, inicialesDe(`${c.jugadores?.nombre || ''} ${c.jugadores?.apellido || ''}`))
    relleno(COLOR.amarillo); doc.circle(px + r * 0.78, py - r * 0.78, 6.5, 'F')
    letra('BarlowCondensed', 'bold', 7.5, COLOR.negro); doc.text(c.dorsal ? String(c.dorsal) : '–', px + r * 0.78, py - r * 0.78 + 2.6, { align: 'center' })
    letra('Barlow', 'semibold', 6.5, COLOR.texto)
    const et = recortar(etiquetaCancha(c), 58), ancho = doc.getTextWidth(et) + 8
    relleno(COLOR.blanco); doc.roundedRect(px - ancho / 2, py + r + 2, ancho, 10, 3, 3, 'F')
    doc.text(et, px, py + r + 9.3, { align: 'center' })
  })

  // Listas: dorsal en círculo negro, foto, nombre y puesto.
  const lista = (titulo, citadas, x, vacio) => {
    letra('BarlowCondensed', 'bold', 11, COLOR.texto); doc.text(titulo, x, y0 + 8)
    relleno(COLOR.amarillo); doc.rect(x, y0 + 12, 22, 2.5, 'F')
    let y = y0 + 22
    if (!citadas.length) { letra('Barlow', 'normal', 8.5, COLOR.gris); doc.text(vacio, x, y + 12); return y + 20 }
    citadas.forEach((c, i) => {
      const h = 25
      if (i % 2 === 0) { relleno(COLOR.grisSuave); doc.roundedRect(x, y, colW, h, 4, 4, 'F') }
      relleno(COLOR.negro); doc.circle(x + 12, y + h / 2, 8.5, 'F')
      letra('BarlowCondensed', 'bold', 9, COLOR.amarillo); doc.text(c.dorsal ? String(c.dorsal) : '–', x + 12, y + h / 2 + 3.2, { align: 'center' })
      avatar(fotos[c.jugador_id], x + 32, y + h / 2, 9, inicialesDe(`${c.jugadores?.nombre || ''} ${c.jugadores?.apellido || ''}`), COLOR.grisBarra, COLOR.blanco)
      const abrev = lineaDe(c.jugadores?.posicion).abreviatura
      letra('Barlow', 'semibold', 8.5, COLOR.texto)
      doc.text(recortar(textoCitada(c), colW - 50 - (abrev ? 26 : 0)), x + 46, y + h / 2 + 3)
      if (abrev) { letra('BarlowCondensed', 'semibold', 8, COLOR.gris); doc.text(abrev, x + colW - 6, y + h / 2 + 3, { align: 'right' }) }
      y += h + 2
    })
    return y
  }
  const finTit = lista('TITULARES', cit.titulares, xTit, 'Sin formación armada')
  const finSup = lista('SUPLENTES', cit.suplentes, xSup, 'Sin suplentes cargadas')
  p.y = Math.max(y0 + canchaH, finTit, finSup) + 8

  // ===== Cuerpo técnico =====
  if (staff.length) {
    const colS = 84, porFila = Math.max(1, Math.floor(p.anchoUtil / colS)), filas = Math.ceil(staff.length / porFila)
    p.seccion('Cuerpo técnico', '', filas * 72)
    staff.forEach((s, i) => {
      if (i > 0 && i % porFila === 0) p.y += 72
      const cx = M + (i % porFila) * colS + colS / 2, cy = p.y + 22
      avatar(fotosStaff[s.email], cx, cy, 20, inicialesDe(s.nombre || s.email))
      letra('Barlow', 'semibold', 8, COLOR.texto); doc.text(recortar(s.nombre || s.email || '', colS - 6), cx, cy + 32, { align: 'center' })
      if (s.cargo_pdf) { letra('Barlow', 'normal', 7, COLOR.gris); doc.text(recortar(s.cargo_pdf, colS - 6), cx, cy + 42, { align: 'center' }) }
    })
    p.y += 72
  }

  return p.terminar(nombreArchivo('Citacion', 'vs', partido.rival || 'rival'), { guardar: opciones.guardar !== false })
}
