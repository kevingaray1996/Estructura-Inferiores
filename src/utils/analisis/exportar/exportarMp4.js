// Exportar a MP4 en el navegador (etapa 6, docs/analisis-etapa6.md §Parte A). El archivo del partido se lee de a
// pedazos desde la compu (mediabunny BlobSource) y nunca se sube a ningún lado. Se decodifica y se codifica con
// WebCodecs (H.264). Cada cuadro se arma en un canvas: el video (con el zoom de cámara), los dibujos (la misma capa SVG
// del reproductor), el subtítulo, el rótulo y el escudo.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  ALL_FORMATS, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, CanvasSource, Input, Mp4OutputFormat, Output, StreamTarget,
  VideoSampleSink, canEncodeAudio, canEncodeVideo,
} from 'mediabunny'
import CapaDibujos from '../../../components/analisis/dibujo/CapaDibujos'
import { escenaEn } from '../dibujos/escena'
import { textoVelocidad } from '../dibujos/lentos'
import { FPS, planExportacion, tiempoRestante } from './plan'

export const MENSAJE_NAVEGADOR = 'Para exportar a MP4 usá Chrome o Edge actualizados en la compu.'
export const ALTOS = Object.freeze({ 720: [1280, 720], 1080: [1920, 1080] })
const MARGEN_MUESTRA = 0.0005

// ¿Este navegador puede exportar? { ok, motivo, guardarDirecto (elige dónde guardar y escribe en el disco) }.
export async function soporteExportar(alto = 1080) {
  const [ancho] = ALTOS[alto] || ALTOS[1080]
  if (typeof window === 'undefined' || typeof window.VideoEncoder === 'undefined' || typeof window.VideoDecoder === 'undefined') {
    return { ok: false, motivo: MENSAJE_NAVEGADOR }
  }
  try {
    if (!(await canEncodeVideo('avc', { width: ancho, height: alto }))) return { ok: false, motivo: `${MENSAJE_NAVEGADOR} (este no puede crear video H.264).` }
  } catch {
    return { ok: false, motivo: MENSAJE_NAVEGADOR }
  }
  let sonido
  try { sonido = await canEncodeAudio('aac') } catch { sonido = false }
  return { ok: true, motivo: '', sonido, guardarDirecto: typeof window.showSaveFilePicker === 'function' }
}

// Abre un archivo de video de la compu para leerlo por partes. Devuelve { input, video, audio, duracion }.
export async function abrirArchivo(archivo) {
  const input = new Input({ source: new BlobSource(archivo), formats: ALL_FORMATS })
  const video = await input.getPrimaryVideoTrack()
  if (!video) throw new Error(`«${archivo.name}» no tiene video.`)
  if (!(await video.canDecode())) throw new Error(`Este navegador no puede leer el video de «${archivo.name}». ${MENSAJE_NAVEGADOR}`)
  const audio = await input.getPrimaryAudioTrack()
  let duracion
  try { duracion = await input.computeDuration() } catch { duracion = null }
  return { input, video, audio: audio && (await audio.canDecode()) ? audio : null, duracion }
}

// Dibuja en un canvas el cuadro del archivo en el segundo t (para comparar con YouTube al sincronizar).
export async function cuadroDelArchivo(abierto, t, canvas) {
  const sink = new VideoSampleSink(abierto.video)
  const muestra = await sink.getSample(Math.max(0, t))
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  if (muestra) {
    dibujarEncajado(ctx, muestra, canvas.width, canvas.height)
    muestra.close()
  }
  return Boolean(muestra)
}

function dibujarEncajado(ctx, muestra, W, H) {
  const w = muestra.displayWidth || W, h = muestra.displayHeight || H
  const k = Math.min(W / w, H / h)
  const dw = w * k, dh = h * k
  muestra.draw(ctx, (W - dw) / 2, (H - dh) / 2, dw, dh)
}

// ---------- Capa de dibujos como imagen (la misma capa SVG del reproductor) ----------
function resolverVariables(markup) {
  const estilos = getComputedStyle(document.documentElement)
  return markup.replace(/var\((--[\w-]+)\)/g, (_, nombre) => estilos.getPropertyValue(nombre).trim() || '#ffffff')
}

function crearCacheImagenes(maximo = 40) {
  const cache = new Map()
  return async (markup) => {
    if (cache.has(markup)) return cache.get(markup)
    const promesa = new Promise((resolve) => {
      const img = new Image()
      const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }))
      img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
      img.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
      img.src = url
    })
    cache.set(markup, promesa)
    if (cache.size > maximo) cache.delete(cache.keys().next().value)
    return promesa
  }
}

async function cargarImagen(url) {
  if (!url) return null
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

// Caja de texto con fondo oscuro (subtítulo, rótulo).
function caja(ctx, texto, { x, y, tam, alinear = 'izquierda', borde = null, maximo }) {
  ctx.font = `800 ${tam}px system-ui, "Segoe UI", sans-serif`
  let t = texto
  while (ctx.measureText(t).width > maximo && t.length > 4) t = `${t.slice(0, -2)}…`
  const ancho = ctx.measureText(t).width + tam * 1.2, alto = tam * 1.7
  const x0 = alinear === 'centro' ? x - ancho / 2 : x
  ctx.fillStyle = 'rgba(11, 11, 10, 0.82)'
  ctx.beginPath()
  ctx.roundRect?.(x0, y, ancho, alto, tam * 0.35)
  if (!ctx.roundRect) ctx.rect(x0, y, ancho, alto)
  ctx.fill()
  if (borde) { ctx.fillStyle = borde; ctx.fillRect(x0, y, Math.max(3, tam * 0.22), alto) }
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(t, x0 + tam * 0.6, y + alto / 2)
}

// Exporta. clips: [{ partidoId, inicio, fin, dibujo, rotulo }] en orden. archivos: Map partidoId → { archivo, desfase }.
// opciones: { alto: 720 | 1080, dibujos, rotulos, placa, escudo, sonido, titulo, escudoUrl, nombreClub }.
// destino: FileSystemFileHandle (escribe directo en el disco) o null (arma en memoria y devuelve un Blob).
// onProgreso({ hechos, total, restante, fase }). senal: AbortSignal para cancelar.
export async function exportarMp4({ clips, archivos, opciones, destino = null, onProgreso = () => {}, senal = null }) {
  const [W, H] = ALTOS[opciones.alto] || ALTOS[1080]
  const plan = planExportacion(clips, { placa: opciones.placa, dibujos: opciones.dibujos, fps: FPS })
  if (!plan.total) throw new Error('No hay nada para exportar.')

  // Archivos abiertos por partido (se leen de a pedazos).
  const abiertos = new Map()
  for (const clip of clips) {
    if (abiertos.has(clip.partidoId)) continue
    const a = archivos.get(clip.partidoId)
    if (!a?.archivo) throw new Error('Falta elegir el archivo de un partido.')
    abiertos.set(clip.partidoId, { ...(await abrirArchivo(a.archivo)), desfase: Number(a.desfase) || 0 })
  }
  const conSonido = Boolean(opciones.sonido) && [...abiertos.values()].every((a) => a.audio)

  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d', { alpha: false })
  const escudo = opciones.escudo || opciones.placa ? await cargarImagen(opciones.escudoUrl) : null
  const imagenDe = crearCacheImagenes()

  let escritor = null
  const target = destino ? new StreamTarget((escritor = await destino.createWritable()), { chunked: true }) : new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: destino ? false : 'in-memory' }), target })
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate: H >= 1080 ? 8e6 : 5e6, keyFrameInterval: 2, latencyMode: 'quality' })
  output.addVideoTrack(video, { frameRate: FPS })
  let audio = null
  if (conSonido) { audio = new AudioSampleSource({ codec: 'aac', bitrate: 128e3 }); output.addAudioTrack(audio) }
  await output.start()

  const inicio = performance.now()
  let hechos = 0
  let enUso = null // cuadro del archivo en uso (se libera si se cancela a mitad de un clip)
  const avisar = (fase) => onProgreso({ hechos, total: plan.total, fase, restante: tiempoRestante(hechos, plan.total, (performance.now() - inicio) / 1000) })
  const cancelado = () => senal?.aborted
  const agregar = async () => {
    await video.add(hechos / FPS, 1 / FPS)
    hechos++
    if (hechos % 10 === 0) avisar('video')
  }

  try {
    // Placa de inicio: escudo y nombre de la playlist.
    for (let i = 0; i < plan.placa; i++) {
      if (cancelado()) throw new DOMException('Cancelado', 'AbortError')
      ctx.fillStyle = '#0b0b0a'; ctx.fillRect(0, 0, W, H)
      const u = Math.min(1, i / (FPS * 0.5))
      ctx.globalAlpha = u
      if (escudo) { const lado = H * 0.32; ctx.drawImage(escudo, (W - lado) / 2, H * 0.2, lado, lado) }
      ctx.fillStyle = '#f4c400'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.font = `900 ${Math.round(H * 0.065)}px system-ui, "Segoe UI", sans-serif`
      ctx.fillText(String(opciones.titulo || 'Playlist').slice(0, 60), W / 2, H * 0.66)
      ctx.fillStyle = '#ffffff'; ctx.font = `700 ${Math.round(H * 0.032)}px system-ui, "Segoe UI", sans-serif`
      ctx.fillText(opciones.nombreClub || '', W / 2, H * 0.75)
      ctx.globalAlpha = 1
      await agregar()
    }

    for (let c = 0; c < clips.length; c++) {
      const clip = clips[c]
      const { cuadros } = plan.clips[c]
      const a = abiertos.get(clip.partidoId)
      const sink = new VideoSampleSink(a.video)
      // Un pedido por instante distinto (las pausas repiten el mismo cuadro).
      const instantes = []
      for (const q of cuadros) if (!instantes.length || instantes[instantes.length - 1] !== q.t) instantes.push(q.t)
      // Medio milisegundo de margen: el plan redondea a 6 decimales (1,033333) y el cuadro del archivo está en
      // 1,0333333…; sin margen el decodificador daría el cuadro anterior.
      const muestras = sink.samplesAtTimestamps(instantes.map((t) => Math.max(0, t + a.desfase + MARGEN_MUESTRA)))
      let actual = null, instante = null
      for (const q of cuadros) {
        if (cancelado()) throw new DOMException('Cancelado', 'AbortError')
        if (q.t !== instante) {
          const r = await muestras.next()
          if (actual && r.value !== actual) actual.close()
          actual = r.done ? actual : r.value
          enUso = actual
          instante = q.t
        }
        const escena = opciones.dibujos && clip.dibujo ? escenaEn(clip.dibujo, q.t, { pausa: q.pausa }) : null
        ctx.save()
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H)
        if (escena?.zoom) {
          const ox = escena.zoom.origen.x * W, oy = escena.zoom.origen.y * H
          ctx.translate(ox, oy); ctx.scale(escena.zoom.escala, escena.zoom.escala); ctx.translate(-ox, -oy)
        }
        if (actual) dibujarEncajado(ctx, actual, W, H)
        if (escena?.elementos.length) {
          const markup = resolverVariables(renderToStaticMarkup(createElement(CapaDibujos, {
            escena, ancho: W, alto: H, cuadro: { izquierda: 0, arriba: 0, ancho: W, alto: H }, className: 'dib-svg',
          }))).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
          const img = await imagenDe(markup)
          if (img) ctx.drawImage(img, 0, 0, W, H)
        }
        ctx.restore()
        const tam = Math.round(H * 0.032)
        if (escena?.subtitulo) caja(ctx, escena.subtitulo, { x: W / 2, y: H - tam * 3.2, tam: Math.round(H * 0.038), alinear: 'centro', borde: '#f4c400', maximo: W * 0.85 })
        if (opciones.rotulos && clip.rotulo) caja(ctx, clip.rotulo, { x: tam * 0.8, y: tam * 0.8, tam, maximo: W * 0.7 })
        if (escena?.lento && !q.pausa) caja(ctx, `Cámara lenta ${textoVelocidad(escena.lento)}`, { x: tam * 0.8, y: tam * (opciones.rotulos && clip.rotulo ? 3 : 0.8), tam: Math.round(tam * 0.85), maximo: W * 0.4 })
        if (opciones.escudo && escudo) { const lado = H * 0.08; ctx.globalAlpha = 0.85; ctx.drawImage(escudo, W - lado - tam * 0.8, H - lado - tam * 0.8, lado, lado); ctx.globalAlpha = 1 }
        await agregar()
      }
      if (actual) actual.close()
      enUso = null
      await muestras.return?.()
      // Sonido de este clip: solo los tramos a velocidad normal, corridos al momento del MP4 donde van (en las pausas
      // y la cámara lenta queda en silencio). Se agrega clip por clip, intercalado con el video.
      if (audio) {
        const sink = new AudioSampleSink(a.audio)
        let ultimo = -1
        for (const tramo of plan.clips[c].sonido) {
          for await (const muestra of sink.samples(tramo.desde + a.desfase, tramo.hasta + a.desfase)) {
            if (cancelado()) { muestra.close(); throw new DOMException('Cancelado', 'AbortError') }
            const t = muestra.timestamp - (tramo.desde + a.desfase) + tramo.salida
            if (t >= tramo.salida - 0.05 && t > ultimo) { muestra.setTimestamp(Math.max(0, t)); await audio.add(muestra); ultimo = t }
            muestra.close()
          }
        }
      }
    }
    avisar('cerrando')
    await output.finalize()
    for (const a of abiertos.values()) a.input.dispose?.()
    if (destino) return { blob: null, duracion: plan.duracion }
    return { blob: new Blob([target.buffer], { type: 'video/mp4' }), duracion: plan.duracion }
  } catch (e) {
    try { enUso?.close() } catch { /* Ya liberado. */ }
    try { await output.cancel() } catch { /* Ya cerrado. */ }
    try { await escritor?.abort?.() } catch { /* nada */ }
    for (const a of abiertos.values()) a.input.dispose?.()
    throw e
  }
}
