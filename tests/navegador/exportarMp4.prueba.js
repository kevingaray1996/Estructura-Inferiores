// Prueba en un navegador real de la exportación a MP4 (etapa 6). La abre exportarMp4.html.
// 1) Genera con mediabunny un video de 6 s (30 cuadros por segundo) donde cada cuadro lleva su número en 8 franjas
//    blanco/negro. 2) Lo exporta con exportarMp4: pausa, cámara lenta, un anillo y un subtítulo (y una segunda vez con
//    desfase). 3) Lee el MP4 que sale y revisa, cuadro por cuadro, que cada uno muestre el número que dice el plan
//    (congelado en la pausa, repetido en la cámara lenta). Deja el resultado en window.__prueba.
import { BufferSource, BufferTarget, CanvasSource, Input, ALL_FORMATS, Mp4OutputFormat, Output, VideoSampleSink } from 'mediabunny'
import { exportarMp4, soporteExportar } from '../../src/utils/analisis/exportar/exportarMp4.js'
import { planExportacion } from '../../src/utils/analisis/exportar/plan.js'
import { normalizarDibujo } from '../../src/utils/analisis/dibujos/formato.js'

const FPS = 30
const BITS = 8
const detalle = document.getElementById('detalle')
const anotar = (t) => { detalle.textContent += `${t}\n` }

// Video de prueba: el número de cuadro en franjas (arriba) y una zona gris abajo para los dibujos.
async function videoDePrueba(segundos = 6, ancho = 640, alto = 360) {
  const canvas = document.createElement('canvas')
  canvas.width = ancho; canvas.height = alto
  const ctx = canvas.getContext('2d')
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const fuente = new CanvasSource(canvas, { codec: 'avc', bitrate: 2e6, keyFrameInterval: 1 })
  output.addVideoTrack(fuente, { frameRate: FPS })
  await output.start()
  for (let i = 0; i < segundos * FPS; i++) {
    ctx.fillStyle = '#404040'; ctx.fillRect(0, 0, ancho, alto)
    for (let b = 0; b < BITS; b++) {
      ctx.fillStyle = (i >> (BITS - 1 - b)) & 1 ? '#ffffff' : '#000000'
      ctx.fillRect((b * ancho) / BITS, 0, ancho / BITS, alto * 0.6)
    }
    await fuente.add(i / FPS, 1 / FPS)
  }
  await output.finalize()
  return new File([target.buffer], 'partido-prueba.mp4', { type: 'video/mp4' })
}

// Lee el número de cada cuadro de un MP4 (y la cantidad y duración).
async function leerNumeros(blob) {
  const input = new Input({ source: new BufferSource(await blob.arrayBuffer()), formats: ALL_FORMATS })
  const pista = await input.getPrimaryVideoTrack()
  const W = pista.displayWidth, H = pista.displayHeight
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const numeros = []
  for await (const muestra of new VideoSampleSink(pista).samples()) {
    muestra.draw(ctx, 0, 0, W, H)
    let n = 0
    for (let b = 0; b < BITS; b++) {
      const [r, g, bl] = ctx.getImageData(Math.round(((b + 0.5) * W) / BITS), Math.round(H * 0.3), 1, 1).data
      n = (n << 1) | ((r + g + bl) / 3 > 128 ? 1 : 0)
    }
    numeros.push(n)
    muestra.close()
  }
  return { numeros, ancho: W, alto: H, duracion: await input.computeDuration() }
}

function comparar(nombre, plan, numeros, desfase) {
  // El cuadro que está en pantalla en ese instante (en la cámara lenta se piden instantes entre dos cuadros).
  const esperado = plan.clips.flatMap((c) => c.cuadros.map((q) => Math.floor((q.t + desfase) * FPS + 0.001)))
  const errores = []
  let exactos = 0
  esperado.forEach((e, i) => {
    if (numeros[i] === e) exactos++
    else if (Math.abs(numeros[i] - e) > 1) errores.push(`cuadro ${i}: esperaba ${e}, salió ${numeros[i]}`)
  })
  const cuadros = plan.clips.flatMap((c) => c.cuadros)
  const pausa = numeros.filter((_, i) => cuadros[i]?.pausa)
  const lentos = numeros.filter((_, i) => cuadros[i]?.lento === 0.5)
  const repetidosEnLento = lentos.filter((n, i) => i > 0 && n === lentos[i - 1]).length
  const r = {
    nombre, cuadros: numeros.length, esperados: esperado.length, exactos, errores,
    pausaCongelada: pausa.length > 0 && pausa.every((n) => n === pausa[0]), cuadrosEnPausa: pausa.length,
    lentoRepite: lentos.length > 0 && repetidosEnLento >= lentos.length / 2 - 2, cuadrosLentos: lentos.length,
  }
  r.ok = r.cuadros === r.esperados && !errores.length && exactos === esperado.length && r.pausaCongelada && r.lentoRepite
  return r
}

async function correr() {
  const soporte = await soporteExportar(720)
  anotar(`Soporte: ${JSON.stringify(soporte)}`)
  if (!soporte.ok) throw new Error(soporte.motivo)
  const archivo = await videoDePrueba()
  anotar(`Video de prueba: ${archivo.size} bytes`)
  const dibujo = normalizarDibujo({
    version: 3, clip: { inicio: 1, fin: 4 },
    objetos: [{ id: 'a', tipo: 'anillo', desde: 1, hasta: 4, color: 'amarillo', grosor: 2, efectos: {}, pista: { fuente: 'manual', claves: [{ t: 1, x: 0.3, y: 0.85 }, { t: 4, x: 0.7, y: 0.85 }] } }],
    pausas: [{ id: 'p1', t: 2, duracion: 1 }],
    subtitulos: [{ id: 's1', desde: 1, hasta: 4, texto: 'Prueba de exportación' }],
    lentos: [{ id: 'l1', desde: 3, hasta: 3.5, velocidad: 0.5 }],
  }).dibujo
  const resultados = []
  for (const [nombre, desfase, inicio] of [['sin desfase', 0, 1], ['con desfase de 0,5 s', 0.5, 0.5]]) {
    const clips = [{ partidoId: 'p1', inicio, fin: inicio + 3, dibujo: { ...dibujo, pausas: dibujo.pausas.map((p) => ({ ...p, t: p.t - 1 + inicio })), lentos: dibujo.lentos.map((l) => ({ ...l, desde: l.desde - 1 + inicio, hasta: l.hasta - 1 + inicio })) }, rotulo: 'Clip 1/1 · Prueba' }]
    const opciones = { alto: 720, dibujos: true, rotulos: false, placa: false, escudo: false, sonido: false, titulo: 'Prueba' }
    const plan = planExportacion(clips, { placa: false, dibujos: true })
    const inicioMs = performance.now()
    let ultimo = null
    const { blob } = await exportarMp4({ clips, archivos: new Map([['p1', { archivo, desfase }]]), opciones, onProgreso: (p) => { ultimo = p } })
    const segundos = (performance.now() - inicioMs) / 1000
    const leido = await leerNumeros(blob)
    const r = comparar(nombre, plan, leido.numeros, desfase)
    Object.assign(r, { ancho: leido.ancho, alto: leido.alto, duracion: leido.duracion, duracionPlan: plan.duracion, segundosExportando: Math.round(segundos * 10) / 10, ultimoProgreso: ultimo, bytes: blob.size })
    anotar(JSON.stringify(r, null, 1))
    resultados.push(r)
  }
  // Con placa, rótulo y escudo (el escudo se baja del Storage del club: prueba que no «ensucie» el canvas).
  const { ESCUDO_URL, NOMBRE_CLUB_COMPLETO } = await import('../../src/config/club.js')
  const placa = await exportarMp4({
    clips: [{ partidoId: 'p1', inicio: 1, fin: 2, dibujo: null, rotulo: 'Clip 1/1 · Salida · vs Prueba' }], archivos: new Map([['p1', { archivo, desfase: 0 }]]),
    opciones: { alto: 720, dibujos: false, rotulos: true, placa: true, escudo: true, sonido: false, titulo: 'Prueba', escudoUrl: ESCUDO_URL, nombreClub: NOMBRE_CLUB_COMPLETO },
  })
  const conPlaca = { nombre: 'placa, rótulo y escudo', bytes: placa.blob.size, duracion: placa.duracion, ok: placa.blob.size > 0 && Math.abs(placa.duracion - 3.5) < 0.01 }
  anotar(JSON.stringify(conPlaca))
  resultados.push(conPlaca)
  // Cancelar.
  const control = new AbortController()
  let cancelado = false
  try {
    await exportarMp4({ clips: [{ partidoId: 'p1', inicio: 0, fin: 5, dibujo: null, rotulo: '' }], archivos: new Map([['p1', { archivo, desfase: 0 }]]),
      opciones: { alto: 720, dibujos: false, rotulos: false, placa: false, escudo: false, sonido: false }, onProgreso: (p) => { if (p.hechos >= 20) control.abort() }, senal: control.signal })
  } catch (e) { cancelado = e.name === 'AbortError' }
  resultados.push({ nombre: 'cancelar', ok: cancelado })
  anotar(`Cancelar: ${cancelado}`)
  window.__ultimoMp4 = placa.blob
  return resultados
}

const salida = document.getElementById('resultado')
correr().then((resultados) => {
  const ok = resultados.every((r) => r.ok)
  window.__prueba = { ok, resultados }
  salida.dataset.estado = ok ? 'ok' : 'error'
  salida.textContent = ok ? 'OK: la exportación respeta pausas, cámara lenta y desfase.' : 'FALLÓ: mirá el detalle.'
}).catch((e) => {
  window.__prueba = { ok: false, error: String(e?.stack || e) }
  salida.dataset.estado = 'error'
  salida.textContent = `Error: ${e.message}`
  anotar(String(e?.stack || e))
})
