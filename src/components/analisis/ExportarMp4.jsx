import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cargarYouTubeAPI } from '../../utils/analisis/youtubeApi'
import { rotuloClip } from '../../utils/analisis/reproductorPlaylist'
import { formatearTiempo } from '../../utils/analisis/formato'
import { desfaseGuardado, guardarDesfase, moverDesfase, nombreArchivo, planExportacion, textoRestante } from '../../utils/analisis/exportar/plan'
import { abrirArchivo, cuadroDelArchivo, exportarMp4, soporteExportar } from '../../utils/analisis/exportar/exportarMp4'
import { ESCUDO_URL, NOMBRE_CLUB_COMPLETO } from '../../config/club'
import './dibujo/dibujo.css'
import './compartir.css'

const pesoArchivo = (bytes) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2).replace('.', ',')} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`)
const textoDesfase = (d) => `${d > 0 ? '+' : ''}${String(d.toFixed(1)).replace('.', ',')} s`

// «Exportar MP4» (etapa 6, docs/analisis-etapa6.md §Parte A). Solo coordinación y en la compu (lo decide quien la
// abre). clips: ya preparados para reproducir (videoId, inicio, fin, etiqueta, partido, minuto, partidoId, eventoId,
// espejo, conDibujos). dibujos: { tiene, cargar } de useDibujos. El video sale del archivo del partido que está en la
// compu: no se baja de YouTube ni se sube a ningún lado.
export default function ExportarMp4({ titulo, clips, dibujos = null, onCerrar }) {
  const [soporte, setSoporte] = useState(null)
  const [archivos, setArchivos] = useState(() => new Map()) // partidoId → { archivo, desfase, abierto, error, listo }
  const [opciones, setOpciones] = useState({ alto: 1080, dibujos: true, rotulos: true, placa: clips.length > 1, escudo: true, sonido: false })
  const [estado, setEstado] = useState({ tipo: 'config' })
  const controlRef = useRef(null)
  const urlRef = useRef(null)
  const raizRef = useRef(null)

  // Un partido por cada video distinto de la playlist, con sus clips (para sincronizar en un momento de un clip).
  const partidos = useMemo(() => {
    const m = new Map()
    for (const c of clips) {
      if (!m.has(c.partidoId)) m.set(c.partidoId, { id: c.partidoId, nombre: c.partido || 'Partido', videoId: c.videoId, momentos: [] })
      m.get(c.partidoId).momentos.push(Number(c.inicio) + Math.min(1, (Number(c.fin) - Number(c.inicio)) / 2))
    }
    return [...m.values()]
  }, [clips])
  // Dibujos de cada clip (los que van con dibujos en la playlist), leídos al abrir: así la duración ya cuenta las pausas
  // y la cámara lenta.
  const [clipsConDibujos, setClipsConDibujos] = useState(null)
  useEffect(() => {
    let vigente = true
    Promise.all(clips.map(async (c, i) => {
      let dibujo = null
      if (c.conDibujos !== false && dibujos?.tiene?.(c.eventoId, c.espejo)) {
        try { dibujo = (await dibujos.cargar(c.eventoId, c.espejo))?.dibujo || null } catch { dibujo = null }
      }
      return { partidoId: c.partidoId, inicio: Number(c.inicio), fin: Number(c.fin), dibujo, rotulo: rotuloClip({ indice: i, total: clips.length, etiqueta: c.etiqueta, partido: c.partido, minuto: c.minuto }) }
    })).then((lista) => { if (vigente) setClipsConDibujos(lista) })
    return () => { vigente = false }
  }, [clips, dibujos])
  const plan = useMemo(() => planExportacion(clipsConDibujos || clips, { placa: opciones.placa, dibujos: opciones.dibujos }), [clipsConDibujos, clips, opciones.placa, opciones.dibujos])

  useEffect(() => { let v = true; soporteExportar(opciones.alto).then((s) => { if (v) setSoporte(s) }); return () => { v = false } }, [opciones.alto])
  useEffect(() => () => { controlRef.current?.abort(); if (urlRef.current) URL.revokeObjectURL(urlRef.current) }, [])
  useEffect(() => {
    const tecla = (e) => { if (e.key === 'Escape' && estado.tipo !== 'exportando') onCerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [onCerrar, estado.tipo])

  const cambiarArchivo = useCallback((id, cambios) => setArchivos((m) => new Map(m).set(id, { ...(m.get(id) || {}), ...cambios })), [])

  async function elegirArchivo(partido, archivo) {
    if (!archivo) return
    cambiarArchivo(partido.id, { archivo, abierto: null, error: '', listo: false, desfase: desfaseGuardado(partido.id, archivo) })
    try {
      const abierto = await abrirArchivo(archivo)
      cambiarArchivo(partido.id, { abierto })
    } catch (e) {
      cambiarArchivo(partido.id, { error: e.message || 'No se pudo leer el archivo.' })
    }
  }

  const todosListos = partidos.every((p) => archivos.get(p.id)?.abierto && archivos.get(p.id)?.listo)
  const sinSonido = opciones.sonido && partidos.some((p) => archivos.get(p.id)?.abierto && !archivos.get(p.id).abierto.audio)

  async function exportar() {
    let destino = null
    const nombre = nombreArchivo(titulo)
    if (soporte?.guardarDirecto) {
      try {
        destino = await window.showSaveFilePicker({ suggestedName: nombre, types: [{ description: 'Video MP4', accept: { 'video/mp4': ['.mp4'] } }] })
      } catch (e) {
        if (e?.name === 'AbortError') return
        destino = null
      }
    }
    const control = new AbortController()
    controlRef.current = control
    setEstado({ tipo: 'exportando', hechos: 0, total: plan.total, restante: null, fase: 'preparando' })
    try {
      const conDibujos = clipsConDibujos.map((c) => (opciones.dibujos ? c : { ...c, dibujo: null }))
      const mapa = new Map(partidos.map((p) => [p.id, { archivo: archivos.get(p.id).archivo, desfase: archivos.get(p.id).desfase || 0 }]))
      const r = await exportarMp4({
        clips: conDibujos, archivos: mapa, destino, senal: control.signal,
        opciones: { ...opciones, sonido: opciones.sonido && !sinSonido, titulo, escudoUrl: ESCUDO_URL, nombreClub: NOMBRE_CLUB_COMPLETO },
        onProgreso: (p) => setEstado({ tipo: 'exportando', ...p }),
      })
      if (r.blob) {
        if (urlRef.current) URL.revokeObjectURL(urlRef.current)
        urlRef.current = URL.createObjectURL(r.blob)
      }
      setEstado({ tipo: 'listo', nombre, url: r.blob ? urlRef.current : null, duracion: r.duracion })
    } catch (e) {
      if (e?.name === 'AbortError') setEstado({ tipo: 'config', aviso: 'Exportación cancelada. No se guardó nada.' })
      else setEstado({ tipo: 'error', texto: e?.message || 'No se pudo exportar.' })
    } finally {
      controlRef.current = null
    }
  }

  const porcentaje = estado.tipo === 'exportando' && estado.total ? Math.floor((estado.hechos / estado.total) * 100) : 0
  return (
    <div className="cmp-fondo" role="presentation">
      <section ref={raizRef} className="cmp-ventana cmp-ancha" role="dialog" aria-modal="true" aria-labelledby="exp-titulo">
        <header className="cmp-cabecera">
          <h2 id="exp-titulo">Exportar MP4 · {titulo}</h2>
          <button type="button" className="et-boton" disabled={estado.tipo === 'exportando'} onClick={onCerrar}>Cerrar</button>
        </header>
        <p className="cmp-dato">{clips.length} {clips.length === 1 ? 'clip' : 'clips'} · {formatearTiempo(Math.round(plan.duracion))} de video
          (con pausas y cámara lenta). El video sale del archivo del partido que tenés en la compu: no se sube a ningún lado.</p>

        {soporte && !soporte.ok && <p className="cmp-error" role="alert">{soporte.motivo}</p>}

        {estado.tipo === 'exportando' ? (
          <div className="cmp-campo" role="status" aria-live="polite">
            <p className="cmp-dato">Exportando… {porcentaje} % · faltan {textoRestante(estado.restante)}{estado.fase === 'cerrando' ? ' · terminando el archivo' : ''}</p>
            <div className="exp-barra" aria-hidden="true"><span style={{ width: `${porcentaje}%` }} /></div>
            <p className="cmp-ayuda">Podés seguir usando la compu, pero no cierres esta pestaña.</p>
            <div className="cmp-botones"><button type="button" className="et-boton pls-peligro" onClick={() => controlRef.current?.abort()}>Cancelar</button></div>
          </div>
        ) : estado.tipo === 'listo' ? (
          <div className="cmp-listo" role="status">
            <p>Listo: «{estado.nombre}» ({formatearTiempo(Math.round(estado.duracion))} de video).</p>
            {estado.url
              ? <a className="pls-principal" href={estado.url} download={estado.nombre}>Descargar «{estado.nombre}»</a>
              : <p className="cmp-ayuda">Quedó guardado donde elegiste. Ya lo podés mandar por WhatsApp o mostrar en la charla.</p>}
            <button type="button" className="et-boton" onClick={onCerrar}>Cerrar</button>
          </div>
        ) : <>
          <div className="cmp-campo">
            <span>1) Archivo de cada partido</span>
            <p className="cmp-ayuda">Elegí el video original del partido (el que subiste a YouTube). Puede pesar varios GB: se lee de a partes.</p>
            {partidos.map((p) => (
              <Partido key={p.id} partido={p} estado={archivos.get(p.id)} onArchivo={(f) => elegirArchivo(p, f)}
                onDesfase={(d) => cambiarArchivo(p.id, { desfase: d, listo: false })}
                onListo={() => { const a = archivos.get(p.id); guardarDesfase(p.id, a.archivo, a.desfase || 0); cambiarArchivo(p.id, { listo: true }) }} />
            ))}
          </div>

          <fieldset className="cmp-campo">
            <legend>2) Opciones</legend>
            <div className="cmp-grupos" role="group" aria-label="Calidad">
              {[720, 1080].map((a) => <button key={a} type="button" aria-pressed={opciones.alto === a} onClick={() => setOpciones((o) => ({ ...o, alto: a }))}>{a}p</button>)}
            </div>
            {[['dibujos', 'Con dibujos, pausas y cámara lenta'], ['rotulos', 'Con el rótulo de cada clip («Clip 2/8 · Salida · vs …»)'],
              ['placa', 'Placa de inicio con el escudo y el nombre'], ['escudo', 'Escudo chico en una esquina'], ['sonido', 'Con sonido']].map(([k, texto]) => (
              <label key={k} className="cmp-check">
                <input type="checkbox" checked={opciones[k]} disabled={k === 'sonido' && soporte && !soporte.sonido}
                  onChange={(e) => setOpciones((o) => ({ ...o, [k]: e.target.checked }))} />
                {texto}
              </label>
            ))}
            {sinSonido && <p className="cmp-ayuda">Algún archivo no tiene sonido: el MP4 va a salir sin sonido.</p>}
            {opciones.sonido && <p className="cmp-ayuda">El sonido va solo en los tramos a velocidad normal (en las pausas y la cámara lenta queda en silencio).</p>}
            {soporte?.ok && !soporte.guardarDirecto && plan.duracion > 600 && (
              <p className="cmp-ayuda">Este navegador arma el video en memoria: para más de 10 minutos conviene Chrome o Edge en la compu.</p>
            )}
          </fieldset>

          {estado.aviso && <p className="cmp-ayuda" role="status">{estado.aviso}</p>}
          {estado.tipo === 'error' && <p className="cmp-error" role="alert">{estado.texto}</p>}
          <div className="cmp-botones">
            <button type="button" className="pls-principal" disabled={!soporte?.ok || !todosListos || !clipsConDibujos} onClick={exportar}>Exportar MP4</button>
            <button type="button" className="et-boton" onClick={onCerrar}>Cancelar</button>
          </div>
          {!todosListos && <p className="cmp-ayuda">Elegí el archivo de cada partido y tocá «Coinciden» cuando el cuadro del archivo y el de YouTube sean el mismo.</p>}
        </>}
      </section>
    </div>
  )
}

// Un partido: elegir el archivo y sincronizarlo con YouTube (un cuadro del archivo y el mismo momento de YouTube,
// lado a lado; ±1 s y ±0,1 s hasta que coincidan).
function Partido({ partido, estado = {}, onArchivo, onDesfase, onListo }) {
  const canvasRef = useRef(null)
  const ytRef = useRef(null)
  const playerRef = useRef(null)
  const pausadoRef = useRef(false)
  const tRef = useRef(0)
  const [momento, setMomento] = useState(0)
  const t = partido.momentos[momento % partido.momentos.length] || 0
  const desfase = estado.desfase || 0
  useEffect(() => { tRef.current = t })
  const abierto = estado.abierto

  // Cuadro del archivo en t + desfase.
  useEffect(() => {
    if (!abierto || !canvasRef.current) return
    cuadroDelArchivo(abierto, t + desfase, canvasRef.current).catch(() => {})
  }, [abierto, t, desfase])

  // YouTube quieto en el mismo momento (sin interfaz ni clics).
  useEffect(() => {
    if (!abierto || !ytRef.current) return undefined
    let vigente = true
    const destino = document.createElement('div')
    ytRef.current.appendChild(destino)
    pausadoRef.current = false
    cargarYouTubeAPI().then((YT) => {
      if (!vigente) return
      playerRef.current = new YT.Player(destino, {
        width: '100%', height: '100%', videoId: partido.videoId,
        playerVars: { start: Math.floor(t), controls: 0, disablekb: 1, fs: 0, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, origin: window.location.origin },
        // YouTube no muestra la imagen hasta reproducir: arranca en silencio y se pausa en el primer cuadro (como el editor).
        events: {
          onReady: (e) => { try { e.target.mute(); e.target.seekTo(t, true); e.target.playVideo() } catch { /* nada */ } },
          onStateChange: (e) => { if (e.data === YT.PlayerState.PLAYING && !pausadoRef.current) { pausadoRef.current = true; try { e.target.pauseVideo(); e.target.seekTo(tRef.current, true) } catch { /* nada */ } } },
        },
      })
    }).catch(() => {})
    return () => { vigente = false; try { playerRef.current?.destroy?.() } catch { /* nada */ } playerRef.current = null; destino.remove() }
    // El reproductor se crea una vez por archivo; el momento se mueve con seekTo (efecto de abajo).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, partido.videoId])
  useEffect(() => { try { playerRef.current?.seekTo?.(t, true); playerRef.current?.pauseVideo?.() } catch { /* nada */ } }, [t])

  return (
    <div className="exp-partido">
      <h3>{partido.nombre}{estado.listo ? ' · ✓ sincronizado' : ''}</h3>
      <input className="exp-archivo" type="file" accept="video/*,.mkv,.mov,.mp4" aria-label={`Archivo del partido ${partido.nombre}`}
        onChange={(e) => onArchivo(e.target.files?.[0])} />
      {estado.archivo && <p className="cmp-ayuda">{estado.archivo.name} · {pesoArchivo(estado.archivo.size)}</p>}
      {estado.error && <p className="cmp-error" role="alert">{estado.error}</p>}
      {estado.archivo && !abierto && !estado.error && <p className="cmp-ayuda" role="status">Leyendo el archivo…</p>}
      {abierto && <>
        <div className="exp-lado-a-lado">
          <div className="exp-cuadro"><span>Tu archivo</span><canvas ref={canvasRef} width={640} height={360} /></div>
          <div className="exp-cuadro"><span>YouTube (el mismo momento)</span><div className="exp-yt"><div ref={ytRef} className="dib-zoom dib-sin-interfaz" /></div></div>
        </div>
        <div className="exp-desfase" role="group" aria-label="Correr el archivo">
          <strong>Desfase: {textoDesfase(desfase)}</strong>
          {[-1, -0.1, 0.1, 1].map((d) => (
            <button key={d} type="button" className="et-boton" onClick={() => onDesfase(moverDesfase(desfase, d))}>{d > 0 ? '+' : '−'}{String(Math.abs(d)).replace('.', ',')} s</button>
          ))}
          {partido.momentos.length > 1 && <button type="button" className="et-boton" onClick={() => setMomento((m) => m + 1)}>Ver otro momento</button>}
          <button type="button" className="pls-principal" aria-pressed={Boolean(estado.listo)} onClick={onListo}>Coinciden</button>
        </div>
        <p className="cmp-ayuda">Mové el archivo hasta que los dos cuadros sean iguales. El desfase queda guardado en esta compu para la próxima vez.</p>
      </>}
    </div>
  )
}
