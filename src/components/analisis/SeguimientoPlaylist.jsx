import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../supabaseClient'
import { estadoJugadora, textoVence } from '../../utils/analisis/compartir'
import './compartir.css'

const FECHA = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
const fecha = (v) => (v ? FECHA.format(new Date(v)) : '—')

// Seguimiento de una playlist compartida (etapa 6): por cada vez que se compartió, quién la vio, cuánto y cuándo.
// Lo ven coordinación y el cuerpo técnico de la categoría (analisis_seguimiento_playlist). puedeCerrar: coordinación.
export default function SeguimientoPlaylist({ playlist, puedeCerrar = false, onCerrar }) {
  const [datos, setDatos] = useState(null) // null: cargando; { error } o lista
  const raizRef = useRef(null)

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.rpc('analisis_seguimiento_playlist', { p_playlist_id: playlist.id })
    setDatos(error ? { error: 'No se pudo leer el seguimiento. Revisá la conexión.' } : data || [])
  }, [playlist.id])

  // Lectura del seguimiento desde la base (sistema externo).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { cargar() }, [cargar])

  useEffect(() => {
    const previo = document.activeElement
    raizRef.current?.querySelector('button')?.focus()
    const tecla = (e) => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', tecla)
    return () => { window.removeEventListener('keydown', tecla); try { previo?.focus?.() } catch { /* nada */ } }
  }, [onCerrar])

  async function cerrarAsignacion(a) {
    if (!window.confirm('¿Dejar de mostrarla ahora? Las jugadoras ya no la van a poder ver.')) return
    const { error } = await supabase.rpc('analisis_cerrar_asignacion', { p_id: a.id })
    if (error) { window.alert('No se pudo cerrar. Revisá la conexión.'); return }
    cargar()
  }

  return (
    <div className="cmp-fondo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onCerrar() }}>
      <section ref={raizRef} className="cmp-ventana" role="dialog" aria-modal="true" aria-labelledby="seg-titulo">
        <header className="cmp-cabecera">
          <h2 id="seg-titulo">Jugadoras · {playlist.nombre}</h2>
          <button type="button" className="et-boton" onClick={onCerrar}>Cerrar</button>
        </header>
        {datos === null && <p className="cmp-ayuda" role="status">Cargando…</p>}
        {datos?.error && <p className="cmp-error" role="alert">{datos.error}</p>}
        {Array.isArray(datos) && datos.length === 0 && <p className="cmp-ayuda">Todavía no se compartió con jugadoras.</p>}
        {Array.isArray(datos) && datos.map((a) => (
          <article key={a.id} className="seg-asignacion" data-vigente={a.vigente ? 'si' : 'no'}>
            <h3>
              Compartida el {fecha(a.creado_en)} · {a.vigente ? textoVence(a.vence_en) : a.cerrada_en ? `Cerrada el ${fecha(a.cerrada_en)}` : 'Vencida'}
            </h3>
            {a.mensaje && <p className="cmp-ayuda">«{a.mensaje}»</p>}
            <p className="cmp-ayuda">
              {a.jugadoras.filter((j) => j.vistos > 0).length} de {a.jugadoras.length} la vieron · {a.total} clips{a.mostrar_notas ? ' · con notas' : ''}
            </p>
            <table className="seg-tabla">
              <thead><tr><th scope="col">Jugadora</th><th scope="col">Vio</th><th scope="col">Cuándo</th></tr></thead>
              <tbody>
                {a.jugadoras.map((j) => {
                  const e = estadoJugadora(j, a.total)
                  return (
                    <tr key={j.id} data-vio={e.vio ? 'si' : 'no'}>
                      <td>{j.apellido}, {j.nombre}</td>
                      <td>{e.texto}</td>
                      <td>{fecha(j.ultima)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {puedeCerrar && a.vigente && <button type="button" className="et-boton pls-peligro" onClick={() => cerrarAsignacion(a)}>Dejar de mostrarla ahora</button>}
          </article>
        ))}
      </section>
    </div>
  )
}
