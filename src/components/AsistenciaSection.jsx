import EncabezadoSeccion from './ui/EncabezadoSeccion'
import './asistenciaPremium.css'
import { BOTON_GESTION, textoGestion, textoSobreEstado } from '../appearance/gestion'
import { COLORES } from '../theme'
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { obtenerFechaHoy } from '../utils/fecha'
import { agregarPendiente, contarPendientes, sincronizarPendientes } from '../utils/colaOffline'
import { generarAsistenciaPDF } from '../utils/herramientasDiferidas'
import { puedePlanificar } from '../utils/planificacion'
import { cargarVacaciones, MENSAJE_VACACIONES, textoRango, vacacionesDelDia } from '../utils/vacaciones'
import { leerDisponibilidades } from '../utils/disponibilidad'
import { OTROS_ESTADOS, armarMapaInicial, contarEstados, etiquetaFila, separarPlantel } from '../utils/asistenciaLista'
import FilaAsistencia from './asistencia/FilaAsistencia'
import HojaInferior from './ui/HojaInferior'

const fechaCorta = (f) => String(f).slice(0, 10).split('-').reverse().slice(0, 2).join('/')

function AsistenciaSection({ perfil, fechaInicial, categoriaInicial, onVerPlanificacion }) {
  const esTecnico = perfil.rol === 'tecnico'
  const [categorias, setCategorias] = useState([])
  const [categoriaId, setCategoriaId] = useState(esTecnico ? perfil.categoria_id : categoriaInicial || '')
  const [fecha, setFecha] = useState(fechaInicial || obtenerFechaHoy())
  const [jugadores, setJugadores] = useState([])
  const [asistencias, setAsistencias] = useState({})
  const [cargando, setCargando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [pendientes, setPendientes] = useState(0)
  const [disponibilidades, setDisponibilidades] = useState({}) // jugadorId -> fila de disponibilidad para entrenar
  const [filaOtra, setFilaOtra] = useState(null) // jugadora para la que se abrió «Otra»
  const [verNoDisponibles, setVerNoDisponibles] = useState(false)
  const [vacaciones, setVacaciones] = useState(null) // la pausa de vacaciones que cubre la fecha elegida, si hay

  const { activas, noDisponibles } = separarPlantel(jugadores)
  const resumenConteo = contarEstados(activas, asistencias)

  const [mostrarReporte, setMostrarReporte] = useState(false)
  const [reporteDesde, setReporteDesde] = useState(obtenerFechaHoy())
  const [reporteHasta, setReporteHasta] = useState(obtenerFechaHoy())
  const [generandoReporte, setGenerandoReporte] = useState(false)

  const intentarSincronizar = useCallback(async () => {
    if (!navigator.onLine) return
    const sincronizados = await sincronizarPendientes(supabase)
    setPendientes(contarPendientes('asistencia'))
    if (sincronizados > 0) {
      setMensaje(`Se sincronizaron ${sincronizados} registro(s) guardados sin conexión.`)
    }
  }, [])

  useEffect(() => {
    async function ejecutar() {
      setPendientes(contarPendientes('asistencia'))
      intentarSincronizar()
    }
    ejecutar()
    window.addEventListener('online', intentarSincronizar)
    return () => window.removeEventListener('online', intentarSincronizar)
  }, [intentarSincronizar])

  useEffect(() => {
    if (esTecnico) return
    async function cargarCategorias() {
      const { data } = await supabase.from('categorias').select('*').order('orden')
      setCategorias(data || [])
    }
    cargarCategorias()
  }, [esTecnico])

  useEffect(() => {
    async function cargar() {
      if (!categoriaId || !fecha) {
        setJugadores([])
        setVacaciones(null)
        return
      }
      setCargando(true)
      setMensaje('')
      setVacaciones(vacacionesDelDia(await cargarVacaciones(supabase, categoriaId, fecha, fecha), categoriaId, fecha))

      const { data: jugadoresData } = await supabase
        .from('jugadores')
        .select('*')
        .eq('categoria_id', categoriaId)
        .order('apellido')
      setJugadores(jugadoresData || [])

      // A las «No disponibles» (ya no vienen) no se les pasa lista: quedan aparte, con su motivo.
      const { activas: aListar } = separarPlantel(jugadoresData || [])
      const ids = aListar.map((j) => j.id)
      if (ids.length > 0) {
        const { data: asistenciasData } = await supabase
          .from('asistencias')
          .select('*')
          .eq('fecha', fecha)
          .in('jugador_id', ids)
        const guardadas = {}
        ;(asistenciasData || []).forEach((a) => {
          guardadas[a.jugador_id] = a.estado
        })
        // Disponibilidad para entrenar (sin datos clínicos). Si la tabla no está o no hay permiso, queda vacía.
        const filasDisp = await leerDisponibilidades(supabase, ids)
        const dispPorJugadora = Object.fromEntries(filasDisp.map((f) => [f.jugador_id, f]))
        setDisponibilidades(dispPorJugadora)
        // Por defecto todas presentes (las lesionadas, ya como lesionadas); el técnico marca las excepciones.
        setAsistencias(armarMapaInicial(aListar, guardadas, dispPorJugadora))
      } else {
        setDisponibilidades({})
        setAsistencias({})
      }

      setCargando(false)
    }
    cargar()
  }, [categoriaId, fecha])

  function marcar(jugadorId, estado) {
    setAsistencias((prev) => ({ ...prev, [jugadorId]: estado }))
  }

  function marcarTodos(estado) {
    const nuevo = {}
    activas.forEach((j) => {
      nuevo[j.id] = estado
    })
    setAsistencias(nuevo)
  }

  async function handleGuardar() {
    if (vacaciones) { setMensaje(MENSAJE_VACACIONES); return }
    setGuardando(true)
    setMensaje('')

    const filas = Object.entries(asistencias)
      .filter(([, estado]) => !!estado)
      .map(([jugadorId, estado]) => ({
        fecha,
        jugador_id: jugadorId,
        estado,
      }))
    const idsSinMarcar = activas.map((j) => j.id).filter((id) => !asistencias[id])

    if (!navigator.onLine) {
      agregarPendiente({ tipo: 'asistencia', fecha, filas, idsSinMarcar })
      setPendientes(contarPendientes('asistencia'))
      setGuardando(false)
      setMensaje('Sin conexión: guardado en el dispositivo. Se sincronizará solo cuando vuelva la señal.')
      return
    }

    try {
      if (filas.length > 0) {
        const { error } = await supabase.from('asistencias').upsert(filas, { onConflict: 'fecha,jugador_id' })
        if (error) throw error
      }
      if (idsSinMarcar.length > 0) {
        const { error } = await supabase.from('asistencias').delete().eq('fecha', fecha).in('jugador_id', idsSinMarcar)
        if (error) throw error
      }
      setGuardando(false)
      setMensaje('Listo, asistencia guardada.')
    } catch {
      agregarPendiente({ tipo: 'asistencia', fecha, filas, idsSinMarcar })
      setPendientes(contarPendientes('asistencia'))
      setGuardando(false)
      setMensaje('No se pudo conectar: guardado en el dispositivo. Se sincronizará solo más tarde.')
    }
  }

  async function handleDescargarReporte() {
    if (!categoriaId || !reporteDesde || !reporteHasta) return
    setGenerandoReporte(true)
    try {
      const categoriaNombre = categorias.find((c) => c.id === categoriaId)?.nombre || ''
      await generarAsistenciaPDF(categoriaId, categoriaNombre, reporteDesde, reporteHasta)
    } finally {
      setGenerandoReporte(false)
    }
  }

  const inputStyle = {
    backgroundColor: COLORES.fondoTarjeta,
    border: `1px solid ${COLORES.borde}`,
    color: COLORES.texto,
  }

  return (
    <div className="dp-gestion asistencia-premium" style={{ color: COLORES.texto }}>
      <div className="dp-gestion-contenido">
        <EncabezadoSeccion eyebrow="Equipo" eyebrowResaltado="Registro diario" titulo="Asisten" resaltado="cia" />

        <div className="mb-6">
          <button
            onClick={() => setMostrarReporte((v) => !v)}
            className="text-xs font-medium px-3 py-1.5 rounded-lg transition-opacity hover:opacity-80"
            style={{ backgroundColor: COLORES.fondoTarjeta, color: COLORES.texto, borderTop: `3px solid ${COLORES.acento}`, borderLeft: `1px solid ${COLORES.borde}`, borderRight: `1px solid ${COLORES.borde}`, borderBottom: `1px solid ${COLORES.borde}` }}
          >
            {mostrarReporte ? 'Cerrar' : 'Exportar reporte de asistencia'}
          </button>

          {mostrarReporte && (
            <div className="mt-3 p-3 rounded-xl" style={{ backgroundColor: COLORES.fondoTarjeta, borderTop: `3px solid ${COLORES.acento}`, borderLeft: `1px solid ${COLORES.borde}`, borderRight: `1px solid ${COLORES.borde}`, borderBottom: `1px solid ${COLORES.borde}` }}>
              <div className="grid sm:grid-cols-2 gap-3 mb-3">
                <div>
                  <label className="text-[10px] uppercase" style={{ color: COLORES.textoMuted }}>Desde</label>
                  <input
                    type="date"
                    value={reporteDesde}
                    onChange={(e) => setReporteDesde(e.target.value)}
                    className="w-full p-2.5 rounded-xl ui-control outline-none text-sm"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase" style={{ color: COLORES.textoMuted }}>Hasta</label>
                  <input
                    type="date"
                    value={reporteHasta}
                    onChange={(e) => setReporteHasta(e.target.value)}
                    className="w-full p-2.5 rounded-xl ui-control outline-none text-sm"
                    style={inputStyle}
                  />
                </div>
              </div>
              <button
                onClick={handleDescargarReporte}
                disabled={!categoriaId || generandoReporte}
                className="w-full p-2.5 rounded-xl font-medium text-sm transition-opacity hover:opacity-80 disabled:opacity-50"
                style={BOTON_GESTION}
              >
                {generandoReporte ? 'Generando...' : 'Descargar PDF'}
              </button>
              {!categoriaId && (
                <p className="text-xs mt-2" style={{ color: COLORES.textoMuted }}>
                  Elegí una categoría más abajo primero.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="asistencia-filtros grid sm:grid-cols-2 gap-3 mb-6">
          <input
            type="date"
            value={fecha}
            aria-label="Fecha de asistencia"
            onChange={(e) => setFecha(e.target.value)}
            className="w-full p-2.5 rounded-xl ui-control outline-none text-sm"
            style={inputStyle}
          />
          {!esTecnico && (
            <select
              value={categoriaId}
              aria-label="Categoría"
              onChange={(e) => setCategoriaId(e.target.value)}
              className="w-full p-2.5 rounded-xl ui-control outline-none text-sm"
              style={inputStyle}
            >
              <option value="">Elegí una categoría</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          )}
        </div>

        {onVerPlanificacion && categoriaId && puedePlanificar(perfil, categoriaId) && <button type="button" className="mb-4 rounded-lg border px-3 py-2 text-sm" style={{color: COLORES.texto, borderColor: COLORES.borde}} onClick={() => onVerPlanificacion(fecha, categoriaId)}>Ver planificación de este día</button>}

        {cargando && <p style={{ color: COLORES.textoMuted }}>Cargando...</p>}

        {!cargando && categoriaId && jugadores.length === 0 && (
          <p className="text-sm" style={{ color: COLORES.textoMuted }}>
            No hay jugadores cargados en esta categoría.
          </p>
        )}

        {!categoriaId && !esTecnico && (
          <p className="text-sm" style={{ color: COLORES.textoMuted }}>
            Elegí una categoría para ver el plantel.
          </p>
        )}

        {vacaciones && !cargando && (
          <div role="status" className="mb-6 rounded-xl p-4" style={{ backgroundColor: COLORES.fondoTarjeta, border: `1px solid ${COLORES.acento}` }}>
            <p className="font-medium" style={{ color: COLORES.acento }}>Vacaciones{vacaciones.motivo && vacaciones.motivo !== 'Vacaciones' ? ` · ${vacaciones.motivo}` : ''} ({textoRango(vacaciones)})</p>
            <p className="text-sm mt-1" style={{ color: COLORES.textoSecundario }}>
              Este día no se pasa lista: la asistencia está bloqueada. Los datos personales, médicos y de estadística se siguen cargando desde sus secciones.
            </p>
          </div>
        )}

        {jugadores.length > 0 && !vacaciones && (
          <>
            <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs" style={{ color: COLORES.textoMuted }}>
                  Marcar todas:
                </span>
                {[{ valor: 'presente', label: 'Sí', color: COLORES.exito }, { valor: 'ausente', label: 'No', color: COLORES.peligro }].map((e) => (
                  <button
                    key={e.valor}
                    type="button"
                    onClick={() => marcarTodos(e.valor)}
                    className="text-xs px-3 rounded-full hover:opacity-80"
                    style={{ minHeight: 36, backgroundColor: COLORES.fondoTarjeta, color: textoGestion(e.color), border: `1px solid ${COLORES.borde}` }}
                  >
                    {e.label}
                  </button>
                ))}
              </div>
              <p className="text-xs" style={{ color: COLORES.textoMuted }} aria-live="polite">
                {resumenConteo.presente + resumenConteo.tarde} de {activas.length} vienen
                {resumenConteo.ausente > 0 && ` · ${resumenConteo.ausente} faltan`}
                {resumenConteo.lesionado > 0 && ` · ${resumenConteo.lesionado} lesionadas`}
                {resumenConteo.enfermo > 0 && ` · ${resumenConteo.enfermo} enfermas`}
              </p>
            </div>
            <p className="text-[11px] mb-3" style={{ color: COLORES.textoMuted }}>
              Tocá Sí, No u Otra. También podés deslizar la fila: a la derecha viene, a la izquierda falta.
            </p>

            <div className="asistencia-listado mb-6 space-y-2">
              {activas.map((j) => (
                <FilaAsistencia
                  key={j.id}
                  jugadora={j}
                  estado={asistencias[j.id]}
                  etiqueta={etiquetaFila(j, disponibilidades[j.id], fechaCorta)}
                  onMarcar={(estado) => marcar(j.id, estado)}
                  onOtra={() => setFilaOtra(j)}
                />
              ))}
            </div>

            {noDisponibles.length > 0 && (
              <div className="mb-6 rounded-xl" style={{ backgroundColor: COLORES.fondoTarjeta, border: `1px solid ${COLORES.borde}` }}>
                <button
                  type="button"
                  onClick={() => setVerNoDisponibles((v) => !v)}
                  aria-expanded={verNoDisponibles}
                  className="w-full flex items-center justify-between gap-2 p-3 text-sm"
                  style={{ minHeight: 44, color: COLORES.texto }}
                >
                  <span>No disponibles ({noDisponibles.length})</span>
                  <span aria-hidden="true">{verNoDisponibles ? '▲' : '▼'}</span>
                </button>
                {verNoDisponibles && (
                  <ul className="px-3 pb-3 space-y-2">
                    {noDisponibles.map((j) => (
                      <li key={j.id} className="text-sm" style={{ color: COLORES.textoSecundario }}>
                        <span style={{ color: COLORES.texto }}>{j.apellido}, {j.nombre}</span>
                        <span className="block text-xs" style={{ color: COLORES.textoMuted }}>
                          {j.estado_detalle || 'Sin motivo escrito'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <HojaInferior
              abierta={!!filaOtra}
              onCerrar={() => setFilaOtra(null)}
              titulo={filaOtra ? `${filaOtra.apellido}, ${filaOtra.nombre}` : ''}
            >
              <div className="space-y-2">
                {OTROS_ESTADOS.map((o) => (
                  <button
                    key={o.valor}
                    type="button"
                    onClick={() => { marcar(filaOtra.id, o.valor); setFilaOtra(null) }}
                    className="w-full text-left px-4 rounded-xl text-sm"
                    style={{
                      minHeight: 48,
                      backgroundColor: asistencias[filaOtra?.id] === o.valor ? COLORES.acento : COLORES.fondoPagina,
                      color: asistencias[filaOtra?.id] === o.valor ? textoSobreEstado(COLORES.acento) : COLORES.texto,
                      border: `1px solid ${COLORES.borde}`,
                      fontWeight: 600,
                    }}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </HojaInferior>

            {pendientes > 0 && (
              <p className="text-xs mb-3" style={{ color: COLORES.acento }}>
                📴 {pendientes} registro(s) guardados sin conexión, pendientes de sincronizar.
              </p>
            )}

            {mensaje && (
              <p
                className="text-sm mb-4"
                style={{ color: mensaje.startsWith('Listo') || mensaje.includes('sincronizaron') ? COLORES.exito : mensaje.startsWith('Sin conexión') || mensaje.startsWith('No se pudo') ? textoGestion(COLORES.acento) : COLORES.peligro }}
              >
                {mensaje}
              </p>
            )}

            <button
              onClick={handleGuardar}
              disabled={guardando}
              className="w-full p-3 rounded-xl font-medium transition-opacity hover:opacity-80 disabled:opacity-50"
              style={BOTON_GESTION}
            >
              {guardando ? 'Guardando...' : 'Guardar asistencia'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

export default AsistenciaSection




