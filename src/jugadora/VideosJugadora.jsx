import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { abrirVideo, marcarClipVisto, misVideos } from './portal'
import { cargarYouTubeAPI } from '../utils/analisis/youtubeApi'
import { normalizarDibujo } from '../utils/analisis/dibujos/formato'
import { CAMBIO_MARCA, lugarMarca, textoVence } from '../utils/analisis/compartir'
import CapaReproduccion from '../components/analisis/dibujo/CapaReproduccion'
import { useZoomContenedor } from '../components/analisis/dibujo/apoyo'
import '../components/analisis/dibujo/dibujo.css'

// «Videos» del portal (etapa 6, docs/analisis-etapa6.md §Parte B): las playlists que el cuerpo técnico le compartió y
// siguen vigentes. Todo sale de las funciones portal_* de la base (nunca de las tablas de Análisis).
export default function VideosJugadora() {
  const [lista, setLista] = useState(null) // null: cargando; { error } o array
  const [abierta, setAbierta] = useState(null) // id de la asignación que se está viendo

  const cargar = useCallback(async () => {
    const { data, error } = await misVideos()
    setLista(error ? { error: error.code === 'cuenta_inactiva' ? 'Tu cuenta no está activa.' : 'No se pudieron cargar los videos. Revisá la conexión.' } : data || [])
  }, [])
  // Lectura desde la base (sistema externo).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { cargar() }, [cargar])

  if (abierta) return <VerVideo id={abierta} onVolver={() => { setAbierta(null); cargar() }} />

  return (
    <div className="jg-pila">
      <h2 className="jg-subtitulo">Videos del cuerpo técnico</h2>
      {lista === null && <p className="jg-texto" role="status">Cargando…</p>}
      {lista?.error && <p className="jg-error" role="alert">{lista.error}</p>}
      {Array.isArray(lista) && lista.length === 0 && (
        <section className="jg-tarjeta"><p className="jg-texto">No tenés videos para ver ahora. Cuando el cuerpo técnico te comparta uno, te llega un aviso.</p></section>
      )}
      {Array.isArray(lista) && lista.map((v) => {
        const nuevo = v.vistos === 0
        return (
          <section key={v.id} className={`jg-tarjeta${nuevo ? ' jg-tarjeta-pendiente' : ''}`} aria-labelledby={`jg-video-${v.id}`}>
            <h3 id={`jg-video-${v.id}`} className="jg-video-nombre">{v.nombre}</h3>
            {v.mensaje && <p className="jg-texto jg-video-mensaje">«{v.mensaje}»</p>}
            <p className="jg-texto jg-texto-suave">{textoVence(v.vence_en)} · {v.clips} {v.clips === 1 ? 'clip' : 'clips'}
              {nuevo ? ' · Sin ver' : ` · Viste ${Math.min(v.vistos, v.clips)} de ${v.clips}`}</p>
            <button type="button" className="jg-boton jg-boton-principal" onClick={() => setAbierta(v.id)}>{nuevo ? 'Ver video' : 'Volver a verlo'}</button>
          </section>
        )
      })}
    </div>
  )
}

// Reproductor de la jugadora: sin enlaces a YouTube ni descarga, una capa encima que no deja tocar el video de
// YouTube, la interfaz de YouTube recortada, controles propios y su nombre sobreimpreso cambiando de lugar.
function VerVideo({ id, onVolver }) {
  const [video, setVideo] = useState(null) // null: cargando; { error } o el video
  const [indice, setIndice] = useState(0)
  const [listo, setListo] = useState(false)
  const [reproduciendo, setReproduciendo] = useState(false)
  const [segundos, setSegundos] = useState(0) // para mover la marca de agua
  const zonaRef = useRef(null)
  const playerRef = useRef(null)
  const vistosRef = useRef(new Set())
  const avanzadoRef = useRef(null)
  const [zoomRef, aplicarZoom] = useZoomContenedor()
  const clips = useMemo(() => (Array.isArray(video?.clips) ? video.clips : []), [video])
  const clip = clips[indice] || null
  const dibujo = useMemo(() => (clip?.dibujo ? normalizarDibujo(clip.dibujo) : null), [clip])
  const rango = useMemo(() => (clip ? { inicio: Number(clip.inicio), fin: Number(clip.fin) } : null), [clip])
  const obtenerPlayer = useCallback(() => playerRef.current, [])

  useEffect(() => {
    let vigente = true
    abrirVideo(id).then(({ data, error }) => {
      if (!vigente) return
      setVideo(error ? { error: error.code === 'no_disponible' ? error.mensaje : 'No se pudo abrir el video. Revisá la conexión.' } : data)
    })
    return () => { vigente = false }
  }, [id])

  // Reproductor de YouTube sin controles, sin teclado, sin pantalla completa de YouTube ni videos relacionados.
  useEffect(() => {
    if (!clips.length) return undefined
    let vigente = true
    const destino = document.createElement('div')
    zonaRef.current?.appendChild(destino)
    cargarYouTubeAPI().then((YT) => {
      if (!vigente) return
      playerRef.current = new YT.Player(destino, {
        width: '100%', height: '100%', videoId: clips[0].video_id,
        playerVars: { start: Math.floor(clips[0].inicio), controls: 0, disablekb: 1, fs: 0, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, origin: window.location.origin },
        events: {
          onReady: () => { if (vigente) setListo(true) },
          onStateChange: (e) => { if (vigente) setReproduciendo(e.data === YT.PlayerState.PLAYING) },
        },
      })
    }).catch(() => { if (vigente) setVideo({ error: 'No se pudo cargar el video. Revisá la conexión.' }) })
    return () => { vigente = false; try { playerRef.current?.destroy?.() } catch { /* nada */ } playerRef.current = null; destino.remove() }
  }, [clips])

  // Cambiar de clip: carga su video (si es otro partido) o salta al inicio.
  useEffect(() => {
    if (!listo || !clip) return
    const p = playerRef.current
    avanzadoRef.current = null
    try {
      if (p.getVideoData?.()?.video_id === clip.video_id) { p.seekTo(Number(clip.inicio), true); p.playVideo() }
      else p.loadVideoById({ videoId: clip.video_id, startSeconds: Number(clip.inicio) })
    } catch { /* El reproductor puede estar cambiando. */ }
  }, [listo, clip])

  // Fin del clip: anota que lo vio y pasa al siguiente (al final, queda en pausa). Mueve la marca de agua.
  useEffect(() => {
    if (!listo || !clip) return undefined
    const reloj = window.setInterval(() => {
      setSegundos((s) => s + 0.5)
      let t
      try { t = playerRef.current?.getCurrentTime?.() } catch { return }
      if (!Number.isFinite(t)) return
      const fin = Number(clip.fin)
      if (t >= Math.max(Number(clip.inicio) + 1, fin - 0.6) && !vistosRef.current.has(clip.id)) {
        vistosRef.current.add(clip.id)
        marcarClipVisto(id, clip.id)
      }
      if (t >= fin) {
        // Se avanza una sola vez por clip (el reloj puede volver a pasar antes de que cambie el clip).
        if (indice < clips.length - 1) {
          if (avanzadoRef.current !== clip.id) { avanzadoRef.current = clip.id; setIndice((i) => Math.min(i + 1, clips.length - 1)) }
        }
        else { try { playerRef.current.pauseVideo(); playerRef.current.seekTo(fin, true) } catch { /* nada */ } }
      }
    }, 500)
    return () => window.clearInterval(reloj)
  }, [listo, clip, indice, clips.length, id])

  function alternar() {
    const p = playerRef.current
    if (!p || !clip) return
    try {
      if (reproduciendo) p.pauseVideo()
      else {
        const t = p.getCurrentTime?.()
        if (!(t >= Number(clip.inicio) - 0.5 && t < Number(clip.fin))) p.seekTo(Number(clip.inicio), true)
        p.playVideo()
      }
    } catch { /* nada */ }
  }
  const repetir = () => { try { playerRef.current?.seekTo(Number(clip.inicio), true); playerRef.current?.playVideo() } catch { /* nada */ } }

  const marca = lugarMarca(segundos)
  return (
    <div className="jg-pila">
      <button type="button" className="jg-boton jg-video-volver" onClick={onVolver}>← Mis videos</button>
      {video === null && <p className="jg-texto" role="status">Abriendo el video…</p>}
      {video?.error && (
        <section className="jg-tarjeta"><p className="jg-error" role="alert">{video.error}</p></section>
      )}
      {video && !video.error && <>
        <div>
          <h2 className="jg-subtitulo">{video.nombre}</h2>
          <p className="jg-texto jg-texto-suave">{textoVence(video.vence_en)}</p>
        </div>
        {video.mensaje && <p className="jg-texto jg-video-mensaje">«{video.mensaje}»</p>}
        <div className="jg-video dib-marco" onContextMenu={(e) => e.preventDefault()}>
          <div ref={zoomRef} className="dib-zoom dib-sin-interfaz"><div ref={zonaRef} /></div>
          {dibujo?.ok && rango && <CapaReproduccion obtenerPlayer={obtenerPlayer} dibujo={dibujo.dibujo} rango={rango} onZoom={aplicarZoom} />}
          {/* Capa encima del video: no deja tocar el título ni el logo de YouTube. Tocar = pausa / sigue. */}
          <button type="button" className="jg-video-escudo" aria-label={reproduciendo ? 'Pausar' : 'Reproducir'} onClick={alternar} />
          <p className="jg-video-marca" aria-hidden="true" style={{ left: `${marca.x}%`, top: `${marca.y}%` }}>Visto por: {video.marca}</p>
          {!listo && <p className="jg-video-aviso">Cargando…</p>}
        </div>
        {clip && <p className="jg-texto jg-video-rotulo">Clip {indice + 1}/{clips.length}{clip.rotulo ? ` · ${clip.rotulo}` : ''}</p>}
        {clip?.nota && <p className="jg-texto jg-video-nota">{clip.nota}</p>}
        <div className="jg-video-controles" role="group" aria-label="Controles">
          <button type="button" className="jg-boton" aria-label="Clip anterior" disabled={indice <= 0} onClick={() => setIndice((i) => i - 1)}>⏮</button>
          <button type="button" className="jg-boton jg-boton-principal" aria-label={reproduciendo ? 'Pausar' : 'Reproducir'} disabled={!listo} onClick={alternar}>{reproduciendo ? '⏸' : '▶'}</button>
          <button type="button" className="jg-boton" aria-label="Clip siguiente" disabled={indice >= clips.length - 1} onClick={() => setIndice((i) => i + 1)}>⏭</button>
          <button type="button" className="jg-boton" disabled={!listo} onClick={repetir}>↻ Repetir</button>
        </div>
        <p className="jg-texto jg-texto-suave">Tu nombre aparece sobre el video y cambia de lugar cada {CAMBIO_MARCA} segundos. El video es solo para vos.</p>
      </>}
    </div>
  )
}
