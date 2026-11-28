import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../supabaseClient'
import {
  MAXIMO_DIAS, MAXIMO_MENSAJE, PLAZOS, PLAZO_POR_DEFECTO, alternarGrupo, clipsParaCompartir, fechaArgentina, fechaValida, gruposPosicion,
  mensajeError, sumarDias, textoVence, venceEn,
} from '../../utils/analisis/compartir'
import './compartir.css'

// «Compartir con jugadoras» (etapa 6, docs/analisis-etapa6.md §Parte B). Solo coordinación (lo decide quien la abre;
// la base vuelve a controlar puede_administrar_analisis()). playlist: { id, nombre, categoria_id }. clips: los de la
// playlist ya preparados para reproducir (con filaId). onCompartida(texto). onCerrar().
export default function CompartirPlaylist({ playlist, clips, onCerrar, onCompartida = null }) {
  const [plantel, setPlantel] = useState(null) // null: cargando
  const [elegidas, setElegidas] = useState([])
  const [plazo, setPlazo] = useState(PLAZO_POR_DEFECTO) // número de días o 'fecha'
  const [fecha, setFecha] = useState(() => sumarDias(fechaArgentina(), PLAZO_POR_DEFECTO))
  const [mensaje, setMensaje] = useState('')
  const [mostrarNotas, setMostrarNotas] = useState(false)
  const [recordar, setRecordar] = useState(true)
  const [estado, setEstado] = useState({ tipo: 'listo', texto: '' })
  const raizRef = useRef(null)
  const { clips: aCompartir, faltan } = useMemo(() => clipsParaCompartir(clips), [clips])
  const grupos = useMemo(() => gruposPosicion(plantel || []), [plantel])

  useEffect(() => {
    let vigente = true
    supabase.from('jugadores').select('id, nombre, apellido, posicion').eq('categoria_id', playlist.categoria_id).order('apellido')
      .then(({ data, error }) => { if (vigente) setPlantel(error ? [] : data || []) })
    return () => { vigente = false }
  }, [playlist.categoria_id])

  useEffect(() => {
    const previo = document.activeElement
    raizRef.current?.querySelector('button')?.focus()
    const tecla = (e) => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', tecla)
    return () => { window.removeEventListener('keydown', tecla); try { previo?.focus?.() } catch { /* nada */ } }
  }, [onCerrar])

  const vence = plazo === 'fecha' ? (fechaValida(fecha) ? venceEn({ fecha }) : null) : venceEn({ dias: plazo })
  const puede = elegidas.length > 0 && vence && aCompartir.length > 0 && estado.tipo !== 'enviando'
  const todas = plantel?.length > 0 && elegidas.length === plantel.length

  async function compartir() {
    if (!puede) return
    setEstado({ tipo: 'enviando', texto: '' })
    const { error } = await supabase.rpc('analisis_compartir_playlist', {
      p_playlist_id: playlist.id, p_jugadoras: elegidas, p_vence_en: vence, p_mensaje: mensaje.trim() || null,
      p_mostrar_notas: mostrarNotas, p_recordar: recordar, p_clips: aCompartir,
    })
    if (error) { setEstado({ tipo: 'error', texto: mensajeError(error) }); return }
    const texto = `Compartida con ${elegidas.length} ${elegidas.length === 1 ? 'jugadora' : 'jugadoras'}. ${textoVence(vence)}. Les llega un aviso al celular.`
    setEstado({ tipo: 'ok', texto })
    onCompartida?.(texto)
  }

  const alternar = (id) => setElegidas((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))
  return (
    <div className="cmp-fondo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onCerrar() }}>
      <section ref={raizRef} className="cmp-ventana" role="dialog" aria-modal="true" aria-labelledby="cmp-titulo">
        <header className="cmp-cabecera">
          <h2 id="cmp-titulo">Compartir con jugadoras</h2>
          <button type="button" className="et-boton" onClick={onCerrar}>Cerrar</button>
        </header>
        <p className="cmp-dato"><strong>{playlist.nombre}</strong> · {aCompartir.length} clips
          {faltan.length ? ` (${faltan.length} sin video de YouTube no se comparten)` : ''}</p>

        {estado.tipo === 'ok' ? (
          <div className="cmp-listo" role="status">
            <p>{estado.texto}</p>
            <p className="cmp-ayuda">En «Jugadoras» de la playlist vas a ver quién la vio y cuánto.</p>
            <button type="button" className="pls-principal" onClick={onCerrar}>Listo</button>
          </div>
        ) : <>
          <fieldset className="cmp-campo">
            <legend>¿A quién?</legend>
            {plantel === null ? <p className="cmp-ayuda">Cargando el plantel…</p> : plantel.length === 0 ? (
              <p className="cmp-ayuda">No hay jugadoras en el plantel de esta categoría.</p>
            ) : <>
              <div className="cmp-grupos" role="group" aria-label="Grupos">
                <button type="button" aria-pressed={todas} onClick={() => setElegidas(todas ? [] : plantel.map((j) => j.id))}>Todo el plantel</button>
                {grupos.map((g) => (
                  <button key={g.id} type="button" aria-pressed={g.ids.every((id) => elegidas.includes(id))}
                    onClick={() => setElegidas((l) => alternarGrupo(l, g.ids))}>{g.nombre} ({g.ids.length})</button>
                ))}
              </div>
              <ul className="cmp-jugadoras">
                {plantel.map((j) => (
                  <li key={j.id}>
                    <label className="cmp-check">
                      <input type="checkbox" checked={elegidas.includes(j.id)} onChange={() => alternar(j.id)} />
                      {j.apellido}, {j.nombre}
                    </label>
                  </li>
                ))}
              </ul>
              <p className="cmp-ayuda" role="status">{elegidas.length ? `${elegidas.length} elegidas.` : 'Todavía no elegiste a nadie.'}</p>
            </>}
          </fieldset>

          <fieldset className="cmp-campo">
            <legend>¿Hasta cuándo?</legend>
            <div className="cmp-grupos" role="group" aria-label="Vencimiento">
              {PLAZOS.map((d) => <button key={d} type="button" aria-pressed={plazo === d} onClick={() => setPlazo(d)}>{d} días</button>)}
              <button type="button" aria-pressed={plazo === 'fecha'} onClick={() => setPlazo('fecha')}>Elegir fecha</button>
            </div>
            {plazo === 'fecha' && (
              <label className="cmp-check">Fecha
                <input type="date" value={fecha} min={fechaArgentina()} max={sumarDias(fechaArgentina(), MAXIMO_DIAS)} onChange={(e) => setFecha(e.target.value)} />
              </label>
            )}
            <p className="cmp-ayuda">{vence ? `${textoVence(vence)} (a las 23:59). Después desaparece del celular de las jugadoras.` : `Elegí una fecha entre hoy y ${MAXIMO_DIAS} días.`}</p>
          </fieldset>

          <label className="cmp-campo">
            <span>Mensaje del cuerpo técnico (opcional)</span>
            <textarea rows={3} maxLength={MAXIMO_MENSAJE} value={mensaje} placeholder="Por ejemplo: Mírenlo antes del entrenamiento del jueves."
              onChange={(e) => setMensaje(e.target.value)} />
            <span className="cmp-ayuda">{mensaje.length}/{MAXIMO_MENSAJE}</span>
          </label>

          <label className="cmp-check">
            <input type="checkbox" checked={mostrarNotas} onChange={(e) => setMostrarNotas(e.target.checked)} />
            Mostrar notas a las jugadoras (las notas internas de cada clip)
          </label>
          <label className="cmp-check">
            <input type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} />
            Recordarles un día antes de que venza, si todavía no la vieron
          </label>

          {estado.tipo === 'error' && <p className="cmp-error" role="alert">{estado.texto}</p>}
          <div className="cmp-botones">
            <button type="button" className="pls-principal" disabled={!puede} onClick={compartir}>
              {estado.tipo === 'enviando' ? 'Compartiendo…' : `Compartir con ${elegidas.length || '…'}`}
            </button>
            <button type="button" className="et-boton" onClick={onCerrar}>Cancelar</button>
          </div>
          <p className="cmp-ayuda">Las jugadoras la ven en su celular sin poder descargarla, con su nombre sobreimpreso. Si cambiás la playlist después, compartila de nuevo.</p>
        </>}
      </section>
    </div>
  )
}
