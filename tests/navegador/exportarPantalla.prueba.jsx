// Monta la pantalla «Exportar MP4» con dos clips de un partido inventado (video de YouTube público de prueba) y genera
// un archivo de video de 40 s para elegir como «archivo del partido». Ver exportarPantalla.html.
import { createRoot } from 'react-dom/client'
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output } from 'mediabunny'
import ExportarMp4 from '../../src/components/analisis/ExportarMp4.jsx'

async function archivoDePrueba(segundos = 40) {
  const canvas = document.createElement('canvas')
  canvas.width = 640; canvas.height = 360
  const ctx = canvas.getContext('2d')
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const fuente = new CanvasSource(canvas, { codec: 'avc', bitrate: 1e6, keyFrameInterval: 2 })
  output.addVideoTrack(fuente, { frameRate: 30 })
  await output.start()
  for (let i = 0; i < segundos * 30; i++) {
    ctx.fillStyle = '#2f6b2f'; ctx.fillRect(0, 0, 640, 360)
    ctx.fillStyle = '#fff'; ctx.font = 'bold 64px sans-serif'; ctx.fillText(`${(i / 30).toFixed(1)} s`, 220, 200)
    await fuente.add(i / 30, 1 / 30)
  }
  await output.finalize()
  return new File([target.buffer], 'partido-prueba.mp4', { type: 'video/mp4' })
}

const dibujo = { version: 3, objetos: [], pausas: [{ id: 'p', t: 12, duracion: 1 }], subtitulos: [{ id: 's', desde: 10, hasta: 14, texto: 'Prueba' }], lentos: [{ id: 'l', desde: 31, hasta: 32, velocidad: 0.5 }] }
const clips = [
  { clave: 'a', eventoId: 'e1', espejo: false, partidoId: 'p1', videoId: 'aqz-KE-bpKQ', inicio: 10, fin: 15, etiqueta: 'Salida', partido: 'vs Prueba', minuto: "1T 1'", conDibujos: true },
  { clave: 'b', eventoId: 'e2', espejo: false, partidoId: 'p1', videoId: 'aqz-KE-bpKQ', inicio: 30, fin: 34, etiqueta: 'Pérdida', partido: 'vs Prueba', minuto: "1T 2'", conDibujos: true },
]
const dibujos = { tiene: () => true, cargar: async () => ({ dibujo }) }

window.__archivoPrueba = await archivoDePrueba()
createRoot(document.getElementById('root')).render(<ExportarMp4 titulo="Prueba de exportación" clips={clips} dibujos={dibujos} onCerrar={() => {}} />)
