import { useEffect, useState } from 'react'
import { ContenidoEntrenamientoHoy } from '../components/EntrenamientoDeHoy'
import { entrenamientoHoy, misVideos, wellnessRespondio } from './portal'
import Icono from './iconos'

// Solo para mostrar la fecha de hoy arriba de todo (hora de Argentina, como el resto del club).
const ZONA = 'America/Argentina/Buenos_Aires'
const DIA = new Intl.DateTimeFormat('es-AR', { weekday: 'long', timeZone: ZONA })
const FECHA = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', timeZone: ZONA })

// Inicio de la jugadora: si ya completó el Wellness de hoy y el entrenamiento publicado de hoy.
function InicioJugadora({ onIrAWellness, onIrAVideos = null }) {
  const [respondio, setRespondio] = useState(null)
  const [sesiones, setSesiones] = useState([])
  const [videos, setVideos] = useState([])

  useEffect(() => {
    let activo = true
    wellnessRespondio().then(({ data, error }) => { if (activo) setRespondio(error ? 'error' : data === true) })
    // El entrenamiento es opcional: si falla, simplemente no se muestra.
    entrenamientoHoy().then(({ data }) => { if (activo && Array.isArray(data)) setSesiones(data) })
    // Videos del cuerpo técnico (el aviso push abre Inicio). Opcional: si falla, no se muestra.
    misVideos().then(({ data }) => { if (activo && Array.isArray(data)) setVideos(data) })
    return () => { activo = false }
  }, [])

  const hoy = new Date()
  return (
    <div className="jg-pila">
      <p className="jg-hoy">
        <span className="jg-hoy-dia">{DIA.format(hoy)}</span>
        <span className="jg-hoy-fecha">{FECHA.format(hoy)}</span>
      </p>

      <section className={`jg-tarjeta${respondio === false ? ' jg-tarjeta-pendiente' : ''}`} aria-labelledby="jg-wellness-hoy">
        <h2 id="jg-wellness-hoy" className="jg-subtitulo">Wellness de hoy</h2>
        {respondio === null && <p className="jg-texto" role="status">Consultando…</p>}
        {respondio === true && <p className="jg-texto jg-ok jg-estado"><Icono nombre="listo" className="jg-estado-icono" />Ya completaste el Wellness de hoy.</p>}
        {respondio === false && (
          <>
            <p className="jg-texto">Te lleva un minuto y ayuda al cuerpo técnico a planificar.</p>
            <button type="button" className="jg-boton jg-boton-principal" onClick={onIrAWellness}>Completar Wellness</button>
          </>
        )}
        {respondio === 'error' && (
          <>
            <p className="jg-texto">No se pudo consultar si ya lo completaste. Podés abrirlo igual.</p>
            <button type="button" className="jg-boton" onClick={onIrAWellness}>Abrir Wellness</button>
          </>
        )}
      </section>

      {videos.length > 0 && onIrAVideos && <TarjetaVideos videos={videos} onIrAVideos={onIrAVideos} />}

      <ContenidoEntrenamientoHoy sesiones={sesiones} />
    </div>
  )
}

// Tarjeta de Inicio: videos del cuerpo técnico (nuevos sin ver, o disponibles).
function TarjetaVideos({ videos, onIrAVideos }) {
  const sinVer = videos.filter((v) => v.vistos === 0).length
  const texto = sinVer
    ? `Tenés ${sinVer === 1 ? 'un video nuevo' : `${sinVer} videos nuevos`} para ver.`
    : `Tenés ${videos.length === 1 ? 'un video disponible' : `${videos.length} videos disponibles`}.`
  return (
    <section className={`jg-tarjeta${sinVer ? ' jg-tarjeta-pendiente' : ''}`} aria-labelledby="jg-videos-inicio">
      <h2 id="jg-videos-inicio" className="jg-subtitulo">Videos del cuerpo técnico</h2>
      <p className="jg-texto">{texto}</p>
      <button type="button" className={sinVer ? 'jg-boton jg-boton-principal' : 'jg-boton'} onClick={onIrAVideos}>Ver videos</button>
    </section>
  )
}

export default InicioJugadora
