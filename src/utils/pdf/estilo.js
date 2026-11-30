// Estilo único de los PDF de la app (diseño en docs/pdf-estilo.md).
// Una sola base para todos: colores y letras del club, portada, encabezado, pie, secciones, tarjetas,
// tablas (siguen en la página siguiente si no entran), gráficos y avisos. Cada generador arma su contenido
// con estas piezas y no dibuja encabezados ni pies propios.
import { jsPDF } from 'jspdf'
import { ESCUDO_URL, NOMBRE_CLUB_COMPLETO } from '../../config/club.js'
import { cargarImagenCuadradaDataURL, cargarImagenReducidaDataURL } from './imagenes.js'

// ---------- Colores (RGB para jsPDF; los mismos de src/appearance/apariencia.css) ----------
export const COLOR = Object.freeze({
  negro: [11, 11, 10], // --marca-negro
  amarillo: [244, 196, 0], // --marca-amarillo
  amarilloClaro: [253, 243, 204],
  blanco: [255, 255, 255],
  texto: [28, 28, 26],
  gris: [104, 103, 98],
  grisSobreNegro: [168, 166, 158],
  grisSuave: [245, 244, 240],
  grisLinea: [224, 222, 215],
  grisBarra: [204, 202, 195],
  verde: [34, 139, 76], // solo semáforo y tendencias
  rojo: [204, 51, 51], // solo semáforo, alertas y tendencias
})

// Estados: siempre punto de color + palabra (se entiende también impreso en blanco y negro). Las palabras son las
// mismas que usa la app en cada pantalla (niveles Normal/Moderado/Alerta; semáforo Verde/Amarillo/Rojo).
export const ESTADOS = Object.freeze({
  bien: { texto: 'Bien', color: COLOR.verde },
  atencion: { texto: 'Atención', color: COLOR.amarillo },
  alerta: { texto: 'Alerta', color: COLOR.rojo },
  normal: { texto: 'Normal', color: COLOR.verde },
  moderado: { texto: 'Moderado', color: COLOR.amarillo },
  verde: { texto: 'Verde', color: COLOR.verde },
  amarillo: { texto: 'Amarillo', color: COLOR.amarillo },
  rojo: { texto: 'Rojo', color: COLOR.rojo },
})

export const MEDIDAS = Object.freeze({ margen: 40, inicioContenido: 84, reservaPie: 48 })

// ---------- Formatos (es-AR) ----------
export function formatoNumero(valor, decimales = 1) {
  if (valor === null || valor === undefined || valor === '' || !Number.isFinite(Number(valor))) return '—'
  return Number(valor).toLocaleString('es-AR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })
}
export function fechaCorta(fecha = new Date()) {
  const d = fecha instanceof Date ? fecha : new Date(fecha)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
}
// Texto del pie según la versión del documento.
export function textoPie(version) {
  if (version === 'deportiva') return `${NOMBRE_CLUB_COMPLETO} · Versión deportiva (sin datos de salud)`
  if (version === 'confidencial') return `${NOMBRE_CLUB_COMPLETO} · CONFIDENCIAL · Uso interno`
  return `${NOMBRE_CLUB_COMPLETO} · Fútbol femenino`
}
// Nombre de archivo sin espacios, tildes ni caracteres raros.
export function nombreArchivo(...partes) {
  const limpio = partes.filter(Boolean).join('_').normalize('NFD').replace(/[̀-ͯ]/g, '')
  return (limpio.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'documento') + '.pdf'
}
// Ancho de cada columna: número = puntos fijos; el resto se reparte entre las demás (según `peso`, 1 por defecto).
export function anchosColumnas(columnas, anchoTotal) {
  const fijo = columnas.reduce((s, c) => s + (typeof c.ancho === 'number' ? c.ancho : 0), 0)
  const pesos = columnas.reduce((s, c) => s + (typeof c.ancho === 'number' ? 0 : (c.peso || 1)), 0)
  const libre = Math.max(0, anchoTotal - fijo)
  return columnas.map((c) => (typeof c.ancho === 'number' ? c.ancho : (libre * (c.peso || 1)) / (pesos || 1)))
}
// Escala redonda para un eje: mínimo, máximo y paso.
export function escalaEje(valores, { desdeCero = false, divisiones = 4 } = {}) {
  const v = valores.filter((x) => Number.isFinite(x))
  if (!v.length) return { min: 0, max: 1, paso: 0.25 }
  let min = desdeCero ? Math.min(0, ...v) : Math.min(...v)
  let max = Math.max(...v)
  if (min === max) { min = desdeCero ? Math.min(0, min) : min - 1; max = max + 1 }
  const crudo = (max - min) / divisiones
  const pot = 10 ** Math.floor(Math.log10(crudo))
  const paso = [1, 2, 2.5, 5, 10].map((f) => f * pot).find((x) => x >= crudo) || 10 * pot
  return { min: Math.floor(min / paso) * paso, max: Math.ceil(max / paso) * paso, paso }
}

// ---------- Letras (Barlow, la de la app) ----------
const ARCHIVOS_LETRA = [
  ['BarlowCondensed-ExtraBoldItalic.ttf', 'BarlowCondensed', 'extrabolditalic'],
  ['BarlowCondensed-Bold.ttf', 'BarlowCondensed', 'bold'],
  ['BarlowCondensed-SemiBold.ttf', 'BarlowCondensed', 'semibold'],
  ['Barlow-Regular.ttf', 'Barlow', 'normal'],
  ['Barlow-SemiBold.ttf', 'Barlow', 'semibold'],
]
// Si no se pueden bajar las letras, sale con Helvetica (peso parecido).
const RESPALDO = {
  'BarlowCondensed/extrabolditalic': 'bolditalic', 'BarlowCondensed/bold': 'bold', 'BarlowCondensed/semibold': 'bold',
  'Barlow/normal': 'normal', 'Barlow/semibold': 'bold',
}

function aBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let binario = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return btoa(binario)
}
let letrasEnMemoria = null // se bajan una sola vez por sesión
async function leerLetras() {
  if (letrasEnMemoria) return letrasEnMemoria
  const base = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/')
  const datos = await Promise.all(ARCHIVOS_LETRA.map(async ([archivo]) => {
    const res = await fetch(`${base}fonts/${archivo}`)
    if (!res.ok) throw new Error(archivo)
    return aBase64(await res.arrayBuffer())
  }))
  letrasEnMemoria = datos
  return datos
}
// Recursos del navegador: letras y escudo achicado (para que el PDF pese poco). Los tests pasan los suyos.
export async function cargarRecursos() {
  const [letras, escudo] = await Promise.all([leerLetras().catch(() => null), cargarImagenReducidaDataURL(ESCUDO_URL, 240)])
  return { letras, escudo }
}

// Foto de la jugadora (cuadrada, para el círculo). Con `opciones.recursos` (tests) no se baja nada y se usa
// `opciones.foto` si viene.
export async function cargarFoto(url, opciones = {}) {
  if (opciones.recursos) return opciones.foto ?? null
  return url ? cargarImagenCuadradaDataURL(url) : null
}

// ---------- El documento ----------
// titulo: va en el encabezado; categoria: a la derecha del encabezado y en la portada;
// orientacion: 'portrait' | 'landscape'; version: null | 'deportiva' | 'confidencial';
// conPortada: la primera hoja es la portada (no lleva encabezado; llamar a p.portada antes que nada);
// recursos: { letras, escudo } ya cargados (si falta, se bajan).
export async function crearPdf({ titulo, categoria = '', orientacion = 'portrait', version = null, fecha = new Date(), conPortada = false, recursos } = {}) {
  const { letras, escudo } = recursos || await cargarRecursos()
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: orientacion })
  const conLetras = Array.isArray(letras) && letras.length === ARCHIVOS_LETRA.length
  if (conLetras) ARCHIVOS_LETRA.forEach(([archivo, familia, estilo], i) => { doc.addFileToVFS(archivo, letras[i]); doc.addFont(archivo, familia, estilo) })

  const M = MEDIDAS.margen
  const ancho = () => doc.internal.pageSize.getWidth()
  const alto = () => doc.internal.pageSize.getHeight()
  const letra = (familia, estilo, tam, color = COLOR.texto) => {
    if (conLetras) doc.setFont(familia, estilo)
    else doc.setFont('helvetica', RESPALDO[`${familia}/${estilo}`] || 'normal')
    doc.setFontSize(tam); doc.setTextColor(...color)
  }
  const relleno = (c) => doc.setFillColor(...c)
  const trazo = (c, grosor = 1) => { doc.setDrawColor(...c); doc.setLineWidth(grosor) }
  const imagen = (dataUrl, x, y, w, h) => {
    if (!dataUrl) return
    try { doc.addImage(dataUrl, /^data:image\/png/i.test(dataUrl) ? 'PNG' : 'JPEG', x, y, w, h) } catch { /* sin imagen */ }
  }

  // Una línea que no entra se corta con «…» (con la letra que esté puesta).
  const recortar = (texto, maxAncho) => {
    if (doc.getTextWidth(texto) <= maxAncho) return texto
    let t = texto
    while (t.length > 1 && doc.getTextWidth(`${t}…`) > maxAncho) t = t.slice(0, -1)
    return `${t.trimEnd()}…`
  }

  const p = {
    doc, version, letra, relleno, trazo, imagen, conLetras, recortar, escudo,
    y: MEDIDAS.inicioContenido,
    margen: M,
    get ancho() { return ancho() },
    get alto() { return alto() },
    get anchoUtil() { return ancho() - 2 * M },
  }
  const paginasConPie = new Set()
  let tituloActual = titulo

  function encabezado() {
    const W = ancho()
    relleno(COLOR.negro); doc.rect(0, 0, W, 52, 'F')
    relleno(COLOR.amarillo); doc.rect(0, 52, W, 3, 'F')
    imagen(escudo, M, 10, 32, 32)
    letra('BarlowCondensed', 'bold', 16, COLOR.blanco)
    doc.text(String(tituloActual || '').toUpperCase(), escudo ? 84 : M, 32)
    if (categoria) { letra('Barlow', 'semibold', 10, COLOR.amarillo); doc.text(categoria, W - M, 31, { align: 'right' }) }
    p.y = MEDIDAS.inicioContenido
    paginasConPie.add(doc.getNumberOfPages())
  }

  // Portada negra con la franja amarilla (solo en los PDF de varias páginas). Se dibuja sobre la primera hoja
  // y deja lista la siguiente. jugadora: { fotoDataUrl, iniciales } va en grande a la derecha;
  // datos: hasta 4 pares [valor, etiqueta].
  p.portada = ({ antetitulo = '', lineasTitulo = [], subtitulo = '', detalle = '', jugadora = null, datos = [] } = {}) => {
    const W = ancho(), H = alto()
    paginasConPie.delete(doc.getNumberOfPages())
    relleno(COLOR.negro); doc.rect(0, 0, W, H, 'F')
    relleno(COLOR.amarillo)
    doc.lines([[W, -110], [0, 72], [-W, 110]], 0, H - 200, [1, 1], 'F', true)
    doc.lines([[W, -110], [0, 7], [-W, 110]], 0, H - 110, [1, 1], 'F', true)
    imagen(escudo, M + 8, 56, 56, 56)
    letra('BarlowCondensed', 'semibold', 11, COLOR.grisSobreNegro)
    doc.text(`${NOMBRE_CLUB_COMPLETO} · Fútbol femenino`.toUpperCase(), escudo ? 124 : M + 8, 90, { charSpace: 1.2 })
    if (jugadora) {
      relleno(COLOR.amarillo); doc.circle(W - 150, 270, 96, 'F')
      relleno([38, 38, 35]); doc.circle(W - 150, 270, 88, 'F')
      if (jugadora.fotoDataUrl) {
        doc.saveGraphicsState()
        doc.circle(W - 150, 270, 88, null); doc.clip(); doc.discardPath()
        imagen(jugadora.fotoDataUrl, W - 238, 182, 176, 176)
        doc.restoreGraphicsState()
      } else {
        letra('BarlowCondensed', 'bold', 70, COLOR.blanco); doc.text(jugadora.iniciales || '', W - 150, 295, { align: 'center' })
      }
    }
    if (antetitulo) { letra('BarlowCondensed', 'semibold', 13, COLOR.amarillo); doc.text(antetitulo.toUpperCase(), M + 8, 200, { charSpace: 1 }) }
    letra('BarlowCondensed', 'extrabolditalic', 56, COLOR.blanco)
    const maxAncho = jugadora ? W - 2 * M - 230 : W - 2 * M - 16
    let ty = 262
    for (const linea of lineasTitulo) {
      for (const parte of doc.splitTextToSize(String(linea).toUpperCase(), maxAncho)) { doc.text(parte, M + 6, ty); ty += 54 }
    }
    ty -= 14
    if (subtitulo) { letra('Barlow', 'semibold', 15, COLOR.amarillo); doc.text(subtitulo, M + 8, ty + 8); ty += 30 }
    if (detalle) { letra('Barlow', 'normal', 11, COLOR.grisSobreNegro); doc.text(doc.splitTextToSize(detalle, W - 2 * M - 16), M + 8, ty); ty += 20 }
    const base = Math.max(ty + 70, 462)
    datos.slice(0, 4).forEach(([valor, etiqueta], i) => {
      const x = M + 8 + i * 124
      trazo([60, 60, 56], 1); if (i > 0) doc.line(x - 14, base - 32, x - 14, base + 12)
      letra('BarlowCondensed', 'bold', 34, COLOR.blanco); doc.text(String(valor), x, base)
      letra('Barlow', 'semibold', 8, COLOR.grisSobreNegro); doc.text(String(etiqueta).toUpperCase(), x, base + 16, { charSpace: 0.8 })
    })
    letra('Barlow', 'normal', 9, COLOR.grisSobreNegro)
    if (categoria) doc.text(categoria, M + 8, H - 40)
    const marca = version === 'deportiva' ? ' · Versión deportiva' : version === 'confidencial' ? ' · Confidencial' : ''
    doc.text(`Generado el ${fechaCorta(fecha)}${marca}`, W - M - 8, H - 40, { align: 'right' })
    p.nuevaPagina()
  }

  // Página nueva con encabezado (misma orientación que la actual, salvo que se pida otra).
  p.nuevaPagina = (orient, nuevoTitulo) => {
    doc.addPage('a4', orient || (ancho() > alto() ? 'landscape' : 'portrait'))
    if (nuevoTitulo) tituloActual = nuevoTitulo
    encabezado()
  }
  // Título del encabezado para las páginas que vengan (la actual no cambia).
  p.cambiarTitulo = (nuevoTitulo) => { tituloActual = nuevoTitulo }
  // Asegura lugar para `altoNecesario`; si no entra, pasa a otra página y devuelve true.
  p.espacio = (altoNecesario) => {
    if (p.y + altoNecesario > alto() - MEDIDAS.reservaPie) { p.nuevaPagina(); return true }
    return false
  }

  // Título de sección: barrita amarilla + mayúsculas; `nota` chica a la derecha. `reservar`: lugar que necesita
  // lo que viene debajo (por ejemplo, un gráfico), para que el título no quede solo al pie de la página.
  p.seccion = (texto, nota = '', reservar = 70) => {
    p.espacio(Math.max(70, reservar + 30))
    if (p.y > MEDIDAS.inicioContenido) p.y += 14
    relleno(COLOR.amarillo); doc.rect(M, p.y - 12, 4, 15, 'F')
    letra('BarlowCondensed', 'bold', 14, COLOR.texto); doc.text(String(texto).toUpperCase(), M + 12, p.y, { charSpace: 0.4 })
    if (nota) { letra('Barlow', 'normal', 8.5, COLOR.gris); doc.text(nota, ancho() - M, p.y, { align: 'right' }) }
    p.y += 16
  }
  // Párrafo con corte de línea.
  p.parrafo = (texto, { tam = 9.5, color = COLOR.gris } = {}) => {
    letra('Barlow', 'normal', tam, color)
    const lineas = doc.splitTextToSize(String(texto), p.anchoUtil)
    p.espacio(lineas.length * tam * 1.35 + 6)
    doc.text(lineas, M, p.y + tam)
    p.y += lineas.length * tam * 1.35 + 6
  }
  // Una sola línea en lugar de una sección vacía.
  p.sinDatos = (texto) => {
    p.espacio(34)
    relleno(COLOR.grisSuave); doc.roundedRect(M, p.y, p.anchoUtil, 26, 5, 5, 'F')
    letra('Barlow', 'normal', 9, COLOR.gris); doc.text(String(texto), M + 12, p.y + 16.5)
    p.y += 34
  }
  // Aviso de pocos datos: «!» en círculo amarillo + texto. Sin `y`, va en la línea siguiente del contenido.
  p.aviso = (texto, x = M, yFija = null) => {
    let y = yFija
    if (y === null) { p.espacio(16); y = p.y + 10 }
    relleno(COLOR.amarillo); doc.circle(x + 4.5, y - 3, 4.5, 'F')
    letra('BarlowCondensed', 'bold', 8, COLOR.negro); doc.text('!', x + 4.5, y - 0.2, { align: 'center' })
    letra('Barlow', 'normal', 8, COLOR.gris); doc.text(String(texto), x + 13, y)
    if (yFija === null) p.y += 16
  }
  // Punto de color + palabra.
  p.estado = (x, y, clave) => {
    const e = ESTADOS[clave]
    if (!e) { letra('Barlow', 'normal', 9, COLOR.gris); doc.text('Sin datos', x, y); return }
    relleno(e.color); doc.circle(x + 4, y - 3.2, 4, 'F')
    letra('Barlow', 'semibold', 9, COLOR.texto); doc.text(e.texto, x + 13, y)
  }
  // Tendencia: sube (el número subió; null = igual); bueno: true (verde), false (rojo) o null (gris: el cambio
  // no es ni bueno ni malo por sí solo, como el RPE); y el texto.
  p.tendencia = (x, y, { sube, bueno, texto }) => {
    if (sube === null || sube === undefined) { relleno(COLOR.gris); doc.rect(x, y - 4, 7, 2, 'F') } else {
      relleno(bueno === null || bueno === undefined ? COLOR.gris : bueno ? COLOR.verde : COLOR.rojo)
      if (sube) doc.triangle(x, y, x + 7, y, x + 3.5, y - 6, 'F')
      else doc.triangle(x, y - 6, x + 7, y - 6, x + 3.5, y, 'F')
    }
    letra('Barlow', 'normal', 9, COLOR.texto); doc.text(String(texto ?? ''), x + 13, y)
  }

  // Bloque de la jugadora: foto en círculo con anillo amarillo (o iniciales), nombre y una línea de datos.
  p.jugadora = ({ nombre, detalle = '', fotoDataUrl = null, iniciales = '' }) => {
    p.espacio(72)
    const cx = M + 30, cy = p.y + 24, r = 28
    relleno(COLOR.amarillo); doc.circle(cx, cy, r, 'F')
    if (fotoDataUrl) {
      doc.saveGraphicsState(); doc.circle(cx, cy, r - 3.5, null); doc.clip(); doc.discardPath()
      imagen(fotoDataUrl, cx - r + 3.5, cy - r + 3.5, 2 * (r - 3.5), 2 * (r - 3.5)); doc.restoreGraphicsState()
    } else {
      relleno(COLOR.grisSuave); doc.circle(cx, cy, r - 3.5, 'F')
      letra('BarlowCondensed', 'bold', 20, COLOR.texto); doc.text(String(iniciales), cx, cy + 7, { align: 'center' })
    }
    letra('BarlowCondensed', 'bold', 24, COLOR.texto); doc.text(String(nombre).toUpperCase(), M + 74, cy - 2)
    if (detalle) { letra('Barlow', 'normal', 10, COLOR.gris); doc.text(String(detalle), M + 74, cy + 15) }
    p.y += 72
  }

  // Tarjetas de datos: [{ etiqueta, valor, unidad, nota, destacada, estado, peso }], de a `columnas` por fila.
  // `peso` (1 por defecto) hace una tarjeta más ancha que las otras de su fila.
  p.tarjetas = (items, { columnas = 4, alto: h = 80 } = {}) => {
    const gap = 10
    const chica = h < 70
    for (let i = 0; i < items.length; i += columnas) {
      p.espacio(h + gap)
      const fila = items.slice(i, i + columnas)
      const pesos = fila.map((t) => t.peso || 1), totalPeso = pesos.reduce((s, x) => s + x, 0) + (columnas - fila.length)
      const libre = p.anchoUtil - gap * (columnas - 1)
      let cursor = M
      fila.forEach((t, j) => {
        const w = (libre * pesos[j]) / totalPeso, x = cursor, y = p.y
        cursor += w + gap
        relleno(COLOR.grisSuave); doc.roundedRect(x, y, w, h, 6, 6, 'F')
        if (t.destacada) { relleno(COLOR.amarillo); doc.rect(x, y + h - 4, w, 4, 'F') }
        letra('Barlow', 'semibold', 7.5, COLOR.gris)
        doc.text(doc.splitTextToSize(String(t.etiqueta).toUpperCase(), w - 22)[0] || '', x + 11, y + 17, { charSpace: 0.4 })
        let vx = x + 11
        const est = t.estado ? ESTADOS[t.estado] : null
        if (est) { relleno(est.color); doc.circle(vx + 6, y + (chica ? 33 : 39), 6, 'F'); vx += 18 }
        const valor = est && (t.valor === undefined || t.valor === null) ? est.texto : String(t.valor ?? '—')
        const vy = y + (chica ? 40 : 47)
        // El número se achica si no entra en la tarjeta (con su unidad al lado).
        letra('Barlow', 'semibold', 10, COLOR.gris)
        const anchoUnidad = t.unidad ? doc.getTextWidth(String(t.unidad)) + 4 : 0
        let tam = chica ? 22 : 27
        letra('BarlowCondensed', 'bold', tam, COLOR.texto)
        while (tam > 14 && doc.getTextWidth(valor) + anchoUnidad > x + w - 11 - vx) { tam -= 1; letra('BarlowCondensed', 'bold', tam, COLOR.texto) }
        const valorVisible = recortar(valor, x + w - 11 - vx - anchoUnidad)
        doc.text(valorVisible, vx, vy)
        if (t.unidad) { const a = doc.getTextWidth(valorVisible); letra('Barlow', 'semibold', 10, COLOR.gris); doc.text(String(t.unidad), vx + a + 4, vy) }
        if (t.nota) { letra('Barlow', 'normal', 8, COLOR.gris); doc.text(recortar(String(t.nota), w - 22), x + 11, y + h - 11) }
      })
      p.y += h + gap
    }
  }

  // Registro con texto: tarjeta gris con barra de color a la izquierda, título, una línea de datos y un texto que
  // se corta en varias líneas (por ejemplo, las observaciones de un registro médico). Si no entra en la página,
  // pasa a la siguiente; si es más largo que una página entera, se corta con «…».
  p.bloque = ({ titulo, detalle = '', texto = '', color = COLOR.amarillo } = {}) => {
    const anchoTexto = p.anchoUtil - 30
    letra('Barlow', 'normal', 8.5, COLOR.gris)
    const lineasDetalle = detalle ? doc.splitTextToSize(String(detalle), anchoTexto) : []
    letra('Barlow', 'normal', 9.5, COLOR.texto)
    let lineasTexto = texto ? doc.splitTextToSize(String(texto), anchoTexto) : []
    const fijo = 14 + 14 + lineasDetalle.length * 11 + 10
    const maxLineas = Math.max(1, Math.floor((alto() - MEDIDAS.inicioContenido - MEDIDAS.reservaPie - fijo - 14) / 12.5))
    if (lineasTexto.length > maxLineas) lineasTexto = [...lineasTexto.slice(0, maxLineas - 1), `${lineasTexto[maxLineas - 1].replace(/\s+\S*$/, '')}…`]
    const h = fijo + (lineasTexto.length ? 4 + lineasTexto.length * 12.5 : 0)
    p.espacio(h + 8)
    relleno(COLOR.grisSuave); doc.roundedRect(M, p.y, p.anchoUtil, h, 5, 5, 'F')
    relleno(color); doc.rect(M, p.y + 3, 4, h - 6, 'F')
    let y = p.y + 20
    letra('Barlow', 'semibold', 10.5, COLOR.texto); doc.text(recortar(String(titulo), anchoTexto), M + 16, y)
    y += 4
    if (lineasDetalle.length) { letra('Barlow', 'normal', 8.5, COLOR.gris); doc.text(lineasDetalle, M + 16, y + 9); y += lineasDetalle.length * 11 }
    if (lineasTexto.length) { letra('Barlow', 'normal', 9.5, COLOR.texto); doc.text(lineasTexto, M + 16, y + 14) }
    p.y += h + 8
  }

  // Tabla. columnas: [{ titulo, ancho | peso, derecha, tipo: 'estado' | 'tendencia', negrita }];
  // filas: arrays de celdas (texto; clave de estado; o { sube, bueno, texto } para tendencia);
  // final: fila de total o promedio (amarillo claro). Si no entra, sigue en otra página repitiendo el encabezado.
  p.tabla = ({ columnas, filas, final = null, vacio = 'Sin datos para mostrar.', altoFila = 21 }) => {
    if (!filas?.length) { p.sinDatos(vacio); return }
    const anchos = anchosColumnas(columnas, p.anchoUtil)
    const posX = anchos.map((_, i) => M + anchos.slice(0, i).reduce((s, a) => s + a, 0))
    const celda = (texto, i, y, { familia = 'Barlow', estilo = 'normal', tam = 9 } = {}) => {
      const c = columnas[i]
      letra(familia, estilo, tam, COLOR.texto)
      const t = doc.splitTextToSize(String(texto ?? ''), Math.max(10, anchos[i] - 16))[0] || ''
      doc.text(t, c.derecha ? posX[i] + anchos[i] - 8 : posX[i] + 8, y, { align: c.derecha ? 'right' : 'left' })
    }
    const cabecera = () => {
      relleno(COLOR.negro); doc.rect(M, p.y, p.anchoUtil, 24, 'F')
      columnas.forEach((c, i) => {
        letra('BarlowCondensed', 'bold', 9.5, COLOR.blanco)
        const t = doc.splitTextToSize(String(c.titulo).toUpperCase(), Math.max(10, anchos[i] - 12))[0] || ''
        doc.text(t, c.derecha ? posX[i] + anchos[i] - 8 : posX[i] + 8, p.y + 15.5, { align: c.derecha ? 'right' : 'left', charSpace: 0.3 })
      })
      p.y += 24
    }
    p.espacio(24 + altoFila * Math.min(3, filas.length))
    cabecera()
    filas.forEach((fila, f) => {
      if (p.espacio(altoFila)) cabecera()
      if (f % 2 === 1) { relleno(COLOR.grisSuave); doc.rect(M, p.y, p.anchoUtil, altoFila, 'F') }
      const ty = p.y + altoFila / 2 + 3.5
      columnas.forEach((c, i) => {
        const v = fila[i]
        if (c.tipo === 'estado') p.estado(posX[i] + 8, ty, v)
        else if (c.tipo === 'tendencia' && v && typeof v === 'object') p.tendencia(posX[i] + 8, ty, v)
        else celda(v, i, ty, { estilo: c.negrita || i === 0 ? 'semibold' : 'normal' })
      })
      p.y += altoFila
    })
    if (final) {
      if (p.espacio(23)) cabecera()
      relleno(COLOR.amarilloClaro); doc.rect(M, p.y, p.anchoUtil, 23, 'F')
      relleno(COLOR.amarillo); doc.rect(M, p.y, p.anchoUtil, 1.5, 'F')
      columnas.forEach((c, i) => {
        if (final[i] === undefined || final[i] === null || final[i] === '') return
        if (c.tipo === 'estado') p.estado(posX[i] + 8, p.y + 15.5, final[i])
        else celda(final[i], i, p.y + 15.5, i === 0 ? { familia: 'BarlowCondensed', estilo: 'bold', tam: 10 } : { estilo: 'semibold' })
      })
      p.y += 23
    }
    p.y += 12
  }

  // Gráfico de línea: puntos [{ etiqueta, valor }] (sin valor = sin dato, corta la línea), área amarilla suave,
  // referencia punteada (por defecto el promedio) y el último valor marcado.
  p.graficoLinea = ({ puntos, alto: h = 160, min, max, decimales = 1, referencia, etiquetasCada, sufijo = '' }) => {
    const validos = puntos.map((q) => q.valor).filter((v) => Number.isFinite(v))
    if (validos.length < 2) { p.sinDatos('Hacen falta al menos 2 registros para mostrar el gráfico.'); return }
    const esc = escalaEje(validos)
    const lo = min ?? esc.min, hi = max ?? esc.max, paso = (hi - lo) / 4
    p.espacio(h + 34)
    const gx = M + 26, gy = p.y + 6, gw = p.anchoUtil - 26, n = puntos.length
    const px = (i) => gx + (n === 1 ? gw / 2 : (i / (n - 1)) * gw)
    const py = (v) => gy + h - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo || 1)) * h
    letra('Barlow', 'normal', 8, COLOR.gris)
    for (let k = 0; k <= 4; k++) {
      const v = lo + k * paso
      trazo(COLOR.grisLinea, 0.6); doc.line(gx, py(v), gx + gw, py(v))
      doc.text(formatoNumero(v, Number.isInteger(paso) && Number.isInteger(lo) ? 0 : 1), gx - 6, py(v) + 3, { align: 'right' })
    }
    relleno(COLOR.amarilloClaro)
    for (let i = 0; i < n - 1; i++) {
      const a = puntos[i].valor, b = puntos[i + 1].valor
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue
      doc.lines([[px(i + 1) - px(i), py(b) - py(a)], [0, py(lo) - py(b)], [px(i) - px(i + 1), 0]], px(i), py(a), [1, 1], 'F', true)
    }
    const ref = referencia || { valor: validos.reduce((s, v) => s + v, 0) / validos.length, texto: 'Promedio' }
    doc.setLineDashPattern([3, 3], 0); trazo(COLOR.gris, 0.8); doc.line(gx, py(ref.valor), gx + gw, py(ref.valor)); doc.setLineDashPattern([], 0)
    letra('Barlow', 'semibold', 8, COLOR.gris); doc.text(`${ref.texto} ${formatoNumero(ref.valor, decimales)}${sufijo}`, gx + 4, py(ref.valor) - 5)
    trazo(COLOR.negro, 1.8)
    for (let i = 0; i < n - 1; i++) {
      const a = puntos[i].valor, b = puntos[i + 1].valor
      if (Number.isFinite(a) && Number.isFinite(b)) doc.line(px(i), py(a), px(i + 1), py(b))
    }
    relleno(COLOR.negro); puntos.forEach((q, i) => { if (Number.isFinite(q.valor)) doc.circle(px(i), py(q.valor), 1.8, 'F') })
    let u = n - 1
    while (u > 0 && !Number.isFinite(puntos[u].valor)) u--
    relleno(COLOR.amarillo); trazo(COLOR.negro, 1.5); doc.circle(px(u), py(puntos[u].valor), 5, 'FD')
    // Último valor con fondo blanco, para que no se pise con la línea.
    letra('BarlowCondensed', 'bold', 13, COLOR.texto)
    const etiquetaFinal = `${formatoNumero(puntos[u].valor, decimales)}${sufijo}`
    const anchoEtiqueta = doc.getTextWidth(etiquetaFinal)
    const ey = Math.max(gy + 12, py(puntos[u].valor) - 9)
    relleno(COLOR.blanco); doc.roundedRect(px(u) - 10 - anchoEtiqueta, ey - 11, anchoEtiqueta + 6, 15, 3, 3, 'F')
    doc.text(etiquetaFinal, px(u) - 7, ey, { align: 'right' })
    letra('Barlow', 'normal', 8, COLOR.gris)
    const cada = etiquetasCada || Math.max(1, Math.ceil(n / 7))
    puntos.forEach((q, i) => { if (i % cada === 0 || i === n - 1) doc.text(String(q.etiqueta ?? ''), px(i), gy + h + 14, { align: 'center' }) })
    p.y += h + 34
  }

  // Barras comparadas: grupos [{ etiqueta, actual, anterior }]; nombres de las dos series.
  p.barrasComparadas = ({ grupos, nombres = ['Este período', 'Anterior'], alto: h = 90, max, decimales = 1 }) => {
    const valores = grupos.flatMap((g) => [g.actual, g.anterior]).filter((v) => Number.isFinite(v))
    if (!valores.length) { p.sinDatos('Sin datos para comparar.'); return }
    p.espacio(h + 44)
    const W = ancho(), tope = max ?? escalaEje(valores, { desdeCero: true }).max
    letra('Barlow', 'normal', 8.5, COLOR.texto)
    relleno(COLOR.amarillo); doc.rect(W - M - 190, p.y - 22, 10, 10, 'F'); doc.text(nombres[0], W - M - 175, p.y - 14)
    relleno(COLOR.grisBarra); doc.rect(W - M - 95, p.y - 22, 10, 10, 'F'); doc.text(nombres[1], W - M - 80, p.y - 14)
    const base = p.y + h + 14, ancho1 = p.anchoUtil / grupos.length
    grupos.forEach((g, i) => {
      const x = M + i * ancho1 + 10
      const barra = (v, dx, color, destacado) => {
        if (!Number.isFinite(v)) return
        const hb = (Math.max(0, v) / (tope || 1)) * h
        relleno(color); doc.rect(x + dx, base - hb, 24, hb, 'F')
        letra(destacado ? 'BarlowCondensed' : 'Barlow', destacado ? 'bold' : 'normal', destacado ? 10 : 8, destacado ? COLOR.texto : COLOR.gris)
        doc.text(formatoNumero(v, decimales), x + dx + 12, base - hb - 4, { align: 'center' })
      }
      barra(g.anterior, 0, COLOR.grisBarra, false)
      barra(g.actual, 27, COLOR.amarillo, true)
      letra('Barlow', 'semibold', 8.5, COLOR.texto)
      doc.text(doc.splitTextToSize(String(g.etiqueta), Math.max(20, ancho1 - 66))[0] || '', x + 58, base - 4)
    })
    trazo(COLOR.grisLinea, 0.75); doc.line(M, base, W - M, base)
    p.y = base + 16
  }

  // Escala con zonas de color y una marca en el valor (por ejemplo, el ACWR). zonas: [{ desde, hasta, clave, texto }]
  // con clave de ESTADOS; valor fuera de la escala se marca en el borde.
  p.escalaZonas = ({ min, max, zonas, valor, textoValor, decimales = 2 }) => {
    p.espacio(70)
    const x0 = M, w = p.anchoUtil, y = p.y + 22, h = 12
    const px = (v) => x0 + ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * w
    // Barra de zonas; abajo, los cortes y los nombres; arriba, solo la marca del valor (así no se pisan).
    zonas.forEach((z) => {
      const e = ESTADOS[z.clave]
      relleno(e ? e.color : COLOR.grisBarra); doc.rect(px(z.desde), y, px(z.hasta) - px(z.desde), h, 'F')
      letra('Barlow', 'normal', 7.5, COLOR.gris)
      if (z.desde > min) doc.text(formatoNumero(z.desde, decimales), px(z.desde), y + h + 10, { align: 'center' })
      letra('Barlow', 'semibold', 8.5, COLOR.texto)
      doc.text(String(z.texto), (px(z.desde) + px(z.hasta)) / 2, y + h + 24, { align: 'center' })
    })
    if (Number.isFinite(valor)) {
      const vx = px(valor)
      relleno(COLOR.negro); doc.triangle(vx - 6, y - 12, vx + 6, y - 12, vx, y - 2, 'F')
      doc.rect(vx - 1, y - 2, 2, h + 4, 'F')
      letra('BarlowCondensed', 'bold', 13, COLOR.texto)
      doc.text(textoValor ?? formatoNumero(valor, decimales), Math.min(x0 + w - 20, Math.max(x0 + 20, vx)), y - 16, { align: 'center' })
    }
    p.y += 76
  }

  // Termina: pie en todas las páginas con encabezado ("Página n de N") y guarda.
  // Con { guardar: false } solo devuelve el documento (tests y vistas previas).
  p.terminar = (archivo, { guardar = true } = {}) => {
    const total = doc.getNumberOfPages()
    for (let n = 1; n <= total; n++) {
      if (!paginasConPie.has(n)) continue
      doc.setPage(n)
      const W = ancho(), H = alto()
      trazo(COLOR.grisLinea, 0.75); doc.line(M, H - 34, W - M, H - 34)
      letra('Barlow', version === 'confidencial' ? 'semibold' : 'normal', 8, version === 'confidencial' ? COLOR.rojo : COLOR.gris)
      doc.text(textoPie(version), M, H - 20)
      letra('Barlow', 'normal', 8, COLOR.gris)
      doc.text(`Generado el ${fechaCorta(fecha)}`, W / 2 + 40, H - 20, { align: 'center' })
      doc.text(`Página ${n} de ${total}`, W - M, H - 20, { align: 'right' })
    }
    if (guardar) doc.save(archivo)
    return doc
  }

  if (!conPortada) encabezado()
  return p
}
