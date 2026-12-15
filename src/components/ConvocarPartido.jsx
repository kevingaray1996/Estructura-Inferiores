import { PARTIDOS as P, textoPartido } from '../appearance/partidos'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../supabaseClient'
import { obtenerJugadoresDeCategoria } from '../utils/jugadoresCategoria'
import { FORMACIONES } from '../data/formaciones'
import { CAMPOS_FISICOS } from '../utils/camposFisicos'
import { fechaHora } from '../utils/formatoFecha'
import EncabezadoSeccion from './ui/EncabezadoSeccion'
import EstadoVacio from './ui/EstadoVacio'
import AvisarConvocatoria from './avisos/AvisarConvocatoria'
import HojaInferior from './ui/HojaInferior'
import { LINEAS_INICIALES, centrarLineas, codigosPorJugadora, moverLinea, nombreFormacion, contarZonas } from '../utils/formacionLineas'
import { mensajeError } from '../utils/mensajesError'
import { leerDisponibilidades, lineaDisponibilidad, resumenDisponibilidad } from '../utils/disponibilidad'
import { fechaArgentina } from '../utils/planificacion'

function fechaISO(date) {
  const anio = date.getFullYear()
  const mes = String(date.getMonth() + 1).padStart(2, '0')
  const dia = String(date.getDate()).padStart(2, '0')
  return `${anio}-${mes}-${dia}`
}

function obtenerRangoSemana(fechaReferencia) {
  const fecha = new Date(`${fechaReferencia}T00:00:00`)
  const dia = fecha.getDay() // 0=domingo...6=sábado
  const diasDesdeLunes = (dia + 6) % 7
  const lunes = new Date(fecha)
  lunes.setDate(fecha.getDate() - diasDesdeLunes)
  const viernes = new Date(lunes)
  viernes.setDate(lunes.getDate() + 4)
  return { lunesISO: fechaISO(lunes), viernesISO: fechaISO(viernes) }
}

const nombresDiaCorto = { 1: 'Lun', 2: 'Mar', 3: 'Mié', 4: 'Jue', 5: 'Vie' }
function nombreDiaCorto(fechaStr) {
  const fecha = new Date(`${fechaStr}T00:00:00`)
  return nombresDiaCorto[fecha.getDay()] || fechaStr
}

const estadoConfig = {
  lesionado: { color: 'var(--ui-alerta)', label: 'Lesionado' },
  suspendido: { color: 'var(--ui-peligro)', label: 'Suspendido' },
  no_disponible: { color: 'var(--ui-peligro)', label: 'No disponible' },
}

const statsVacias = {
  minutos: '',
  goles: 0,
  asistencias: 0,
  amarillas: 0,
  rojas: 0,
  titular: false,
  observaciones: '',
  link: '',
  pdfUrl: '',
  capitan: false,
}

function ConvocarPartido({ partidoId, categoriaId, onVolver, onIrAFisico, puedeAvisar = true }) {
  const [partido, setPartido] = useState(null)
  const [jugadores, setJugadores] = useState([])
  const [disponibilidades, setDisponibilidades] = useState({}) // jugadorId -> resumen de disponibilidad para entrenar
  const [tab, setTab] = useState('convocados') // 'convocados' | 'formacion' | 'post' | 'destacados'

  const [citacionesExistentes, setCitacionesExistentes] = useState([])
  const [convocados, setConvocados] = useState({}) // jugadorId -> dorsal (string)
  const [stats, setStats] = useState({}) // jugadorId -> statsVacias
  const [datosFisicos, setDatosFisicos] = useState({})
  const [inasistenciasSemana, setInasistenciasSemana] = useState({}) // jugadorId -> array de fechas ausente/enfermo esta semana

  const [formacion, setFormacion] = useState('4-4-2')
  const [puestoAbierto, setPuestoAbierto] = useState(null) // puesto vacío de la cancha para el que se elige jugadora
  const [puestoDe, setPuestoDe] = useState({}) // jugadorId -> código del puesto que ocupó (el círculo vacío no vuelve aunque se mueva)
  const [lineas, setLineas] = useState(LINEAS_INICIALES) // líneas punteadas Defensa / Mediocampo / Ataque (y en %)
  const [lineaArrastrada, setLineaArrastrada] = useState(null)
  const [posiciones, setPosiciones] = useState({}) // jugadorId -> { x, y } en % (0-100) dentro de la cancha
  const [arrastrando, setArrastrando] = useState(null) // jugadorId que se está moviendo
  const fieldRef = useRef(null)

  const [destacadosRival, setDestacadosRival] = useState('')

  // --- Post-partido ---
  const [golesLocal, setGolesLocal] = useState('')
  const [golesVisitante, setGolesVisitante] = useState('')
  const [penalesFavor, setPenalesFavor] = useState('')
  const [penalesContra, setPenalesContra] = useState('')
  const [videoPartidoCompleto, setVideoPartidoCompleto] = useState('')
  const [videoResumen, setVideoResumen] = useState('')
  const [videoAnalisisPropio, setVideoAnalisisPropio] = useState('')
  const [videoAnalisisRival, setVideoAnalisisRival] = useState('')
  const [informePdfUrl, setInformePdfUrl] = useState('')
  const [videoPelotaParada, setVideoPelotaParada] = useState('')
  const [videoGps, setVideoGps] = useState('')
  const [videoCharlaDt, setVideoCharlaDt] = useState('')
  const [videoArenga, setVideoArenga] = useState('')
  const [videoResumenVigilancias, setVideoResumenVigilancias] = useState('')
  const [descripcionPost, setDescripcionPost] = useState('')

  const [guardando, setGuardando] = useState(false)
  const [guardadoMsg, setGuardadoMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const inputStyle = {
    backgroundColor: P.fondo,
    border: "1px solid var(--ui-compartido-borde)",
    color: P.texto,
  }

  async function cargarDatos() {
    const { data: partidoData } = await supabase
      .from('partidos')
      .select('*')
      .eq('id', partidoId)
      .single()
    setPartido(partidoData)
    if (partidoData?.formacion) setFormacion(partidoData.formacion)
    setLineas(centrarLineas(FORMACIONES[partidoData?.formacion] || []))
    setDestacadosRival(partidoData?.destacados_rival || '')

    setGolesLocal(partidoData?.goles_local ?? '')
    setGolesVisitante(partidoData?.goles_visitante ?? '')
    setPenalesFavor(partidoData?.penales_favor ?? '')
    setPenalesContra(partidoData?.penales_contra ?? '')
    setVideoPartidoCompleto(partidoData?.video_partido_completo || '')
    setVideoResumen(partidoData?.video_resumen || '')
    setVideoAnalisisPropio(partidoData?.video_analisis_propio || '')
    setVideoAnalisisRival(partidoData?.video_analisis_rival || '')
    setInformePdfUrl(partidoData?.informe_pdf_url || '')
    setVideoPelotaParada(partidoData?.video_pelota_parada || '')
    setVideoGps(partidoData?.video_gps || '')
    setVideoCharlaDt(partidoData?.video_charla_dt || '')
    setVideoArenga(partidoData?.video_arenga || '')
    setVideoResumenVigilancias(partidoData?.video_resumen_vigilancias || '')
    setDescripcionPost(partidoData?.descripcion_post || '')

    const { data: categoriasData } = await supabase.from('categorias').select('id, es_reserva')
    const { data: jugadoresData } = await obtenerJugadoresDeCategoria(supabase, categoriaId, categoriasData)
    setJugadores(jugadoresData || [])
    // Disponibilidad para entrenar (sin datos clínicos). Si la tabla no está o no hay permiso, no se muestra nada.
    const filasDisp = await leerDisponibilidades(supabase, (jugadoresData || []).map((j) => j.id))
    setDisponibilidades(Object.fromEntries(filasDisp.map((f) => [f.jugador_id, resumenDisponibilidad(f, fechaArgentina())])))

    if (partidoData?.fecha && jugadoresData?.length) {
      const { lunesISO, viernesISO } = obtenerRangoSemana(partidoData.fecha)
      const idsJugadores = jugadoresData.map((j) => j.id)
      const { data: ausenciasData } = await supabase
        .from('asistencias')
        .select('jugador_id, fecha')
        .in('estado', ['ausente', 'enfermo'])
        .gte('fecha', lunesISO)
        .lte('fecha', viernesISO)
        .in('jugador_id', idsJugadores)

      const mapaAusencias = {}
      ;(ausenciasData || []).forEach((a) => {
        if (!mapaAusencias[a.jugador_id]) mapaAusencias[a.jugador_id] = []
        mapaAusencias[a.jugador_id].push(a.fecha)
      })
      setInasistenciasSemana(mapaAusencias)
    }

    const { data: citacionesData } = await supabase
      .from('citaciones')
      .select('*')
      .eq('partido_id', partidoId)
    setCitacionesExistentes(citacionesData || [])

    const mapaConvocados = {}
    const posicionesGuardadas = {}
    ;(citacionesData || []).forEach((c) => {
      mapaConvocados[c.jugador_id] = c.dorsal ?? ''
      if (c.titular && c.posicion_cancha && c.posicion_cancha.includes(',')) {
        const [xStr, yStr] = c.posicion_cancha.split(',')
        const x = parseFloat(xStr)
        const y = parseFloat(yStr)
        if (!Number.isNaN(x) && !Number.isNaN(y)) {
          posicionesGuardadas[c.jugador_id] = { x, y }
        }
      }
    })
    setConvocados(mapaConvocados)
    setPosiciones(posicionesGuardadas)

    const { data: statsData } = await supabase
      .from('estadisticas_jugador')
      .select('*')
      .eq('partido_id', partidoId)
    const mapaStats = {}
    ;(statsData || []).forEach((s) => {
      mapaStats[s.jugador_id] = {
        minutos: s.minutos_jugados ?? '',
        goles: s.goles ?? 0,
        asistencias: s.asistencias ?? 0,
        amarillas: s.tarjetas_amarillas ?? 0,
        rojas: s.tarjetas_rojas ?? 0,
        titular: s.titular ?? false,
        observaciones: s.observaciones ?? '',
        link: s.link ?? '',
        pdfUrl: s.pdf_url ?? '',
        capitan: s.capitan ?? false,
      }
    })
    setStats(mapaStats)

    const { data: fisicosData } = await supabase
      .from('sesiones_fisicas')
      .select('*')
      .eq('partido_id', partidoId)
    const mapaFisicos = {}
    ;(fisicosData || []).forEach((f) => {
      mapaFisicos[f.jugador_id] = f
    })
    setDatosFisicos(mapaFisicos)
  }

  useEffect(() => {
    let activo = true
    Promise.resolve().then(() => activo && cargarDatos())
    return () => { activo = false }
  }, [partidoId, categoriaId])

  function toggleConvocado(jugadorId, bloqueado) {
    if (bloqueado) return
    setConvocados((prev) => {
      const copia = { ...prev }
      if (jugadorId in copia) {
        delete copia[jugadorId]
      } else {
        copia[jugadorId] = ''
      }
      return copia
    })
  }

  function actualizarDorsal(jugadorId, valor) {
    setConvocados((prev) => ({ ...prev, [jugadorId]: valor }))
  }

  function actualizarStat(jugadorId, campo, valor) {
    setStats((prev) => ({
      ...prev,
      [jugadorId]: { ...(prev[jugadorId] || statsVacias), [campo]: valor },
    }))
  }

  // El aviso de convocatoria sale con lo guardado: si la lista en pantalla difiere de la guardada, primero hay que guardar.
  const idsGuardados = citacionesExistentes.map((c) => c.jugador_id)
  const idsEnPantalla = Object.keys(convocados)
  const hayCambiosConvocatoria = idsEnPantalla.length !== idsGuardados.length || idsEnPantalla.some((id) => !idsGuardados.includes(id))

  async function handleGuardarConvocados() {
    setErrorMsg('')
    const idsActuales = Object.keys(convocados)
    if (idsActuales.length === 0) {
      setErrorMsg('Convocá al menos un jugador.')
      return
    }
    setGuardando(true)

    // Borrar los que ya no están convocados
    const aBorrar = citacionesExistentes.filter((c) => !idsActuales.includes(c.jugador_id))
    for (const c of aBorrar) {
      await supabase.from('citaciones').delete().eq('id', c.id)
    }

    // Actualizar o crear (sin pisar titular/posicion_cancha de la Formación)
    for (const jugadorId of idsActuales) {
      const existente = citacionesExistentes.find((c) => c.jugador_id === jugadorId)
      const dorsalValor = convocados[jugadorId] ? parseInt(convocados[jugadorId], 10) : null
      if (existente) {
        await supabase.from('citaciones').update({ dorsal: dorsalValor }).eq('id', existente.id)
      } else {
        await supabase.from('citaciones').insert({
          partido_id: partidoId,
          jugador_id: jugadorId,
          dorsal: dorsalValor,
          titular: false,
        })
      }
    }

    // Estadísticas: una sola fila por jugadora y partido (upsert), sin duplicar
    const filas = Object.entries(stats)
      .filter(([, s]) => s.minutos !== '' && s.minutos != null)
      .map(([jugadorId, s]) => ({
        jugador_id: jugadorId,
        partido_id: partidoId,
        minutos_jugados: parseInt(s.minutos, 10) || 0,
        goles: parseInt(s.goles, 10) || 0,
        asistencias: parseInt(s.asistencias, 10) || 0,
        tarjetas_amarillas: parseInt(s.amarillas, 10) || 0,
        tarjetas_rojas: parseInt(s.rojas, 10) || 0,
        titular: !!s.titular,
        observaciones: s.observaciones || null,
        link: s.link || null,
        pdf_url: s.pdfUrl || null,
        capitan: !!s.capitan,
      }))
    let errorStats = null
    if (filas.length > 0) {
      const { error } = await supabase
        .from('estadisticas_jugador')
        .upsert(filas, { onConflict: 'jugador_id,partido_id' })
      errorStats = error
    }
    if (!errorStats) {
      // Borrar solo a las jugadoras que ya no tienen estadísticas en este partido
      let borrar = supabase.from('estadisticas_jugador').delete().eq('partido_id', partidoId)
      const ids = filas.map((f) => f.jugador_id)
      if (ids.length > 0) borrar = borrar.not('jugador_id', 'in', `(${ids.join(',')})`)
      const { error } = await borrar
      errorStats = error
    }
    if (errorStats) {
      setGuardando(false)
      setErrorMsg(mensajeError(errorStats, 'guardar las estadísticas'))
      return
    }

    const { data: nuevasCitaciones } = await supabase
      .from('citaciones')
      .select('*')
      .eq('partido_id', partidoId)
    setCitacionesExistentes(nuevasCitaciones || [])

    setGuardando(false)
    setGuardadoMsg('Convocados y estadísticas guardados')
    setTimeout(() => setGuardadoMsg(''), 2000)
  }

  // --- Formación: arrastre libre con Pointer Events (más fluido, unifica mouse y touch) ---
  function iniciarArrastre(e, jugadorId) {
    e.currentTarget.setPointerCapture(e.pointerId)
    setArrastrando(jugadorId)
  }

  function moverFicha(e, jugadorId) {
    if (arrastrando !== jugadorId || !fieldRef.current) return
    const rect = fieldRef.current.getBoundingClientRect()
    let x = ((e.clientX - rect.left) / rect.width) * 100
    let y = ((e.clientY - rect.top) / rect.height) * 100
    x = Math.max(3, Math.min(97, x))
    y = Math.max(3, Math.min(97, y))
    setPosiciones((prev) => ({ ...prev, [jugadorId]: { x, y } }))
  }

  function soltarFicha(e) {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    setArrastrando(null)
  }

  function agregarACancha(jugadorId) {
    setPosiciones((prev) => ({ ...prev, [jugadorId]: prev[jugadorId] || { x: 50, y: 50 } }))
  }

  function quitarDeCancha(jugadorId) {
    setPuestoDe((prev) => {
      const copia = { ...prev }
      delete copia[jugadorId]
      return copia
    })
    setPosiciones((prev) => {
      const copia = { ...prev }
      delete copia[jugadorId]
      return copia
    })
  }

  // Ordena a los convocados por dorsal y les asigna, en ese orden, los puestos
  // predefinidos de la formación elegida (arquero, defensores, mediocampistas, delanteros).
  function aplicarPreset(nombreFormacion) {
    const slots = FORMACIONES[nombreFormacion] || []
    const ordenados = Object.keys(convocados)
      .map((jugadorId) => ({
        jugadorId,
        dorsal: convocados[jugadorId] ? parseInt(convocados[jugadorId], 10) : null,
      }))
      .sort((a, b) => (a.dorsal || 99) - (b.dorsal || 99))

    const nuevaPosiciones = {}
    const nuevosPuestos = {}
    slots.forEach((slot, i) => {
      const entrada = ordenados[i]
      if (entrada) {
        nuevaPosiciones[entrada.jugadorId] = { x: slot.x, y: slot.y }
        nuevosPuestos[entrada.jugadorId] = slot.codigo
      }
    })
    setPosiciones(nuevaPosiciones)
    setPuestoDe(nuevosPuestos)
    setLineas(centrarLineas(slots))
  }

  function cambiarFormacion(nueva) {
    setFormacion(nueva)
    aplicarPreset(nueva)
  }

  function handleRestablecerPosiciones() {
    aplicarPreset(formacion)
  }

  async function handleGuardarFormacion() {
    setGuardando(true)
    await supabase.from('partidos').update({ formacion: nombreFormacion(posiciones, lineas) || formacion }).eq('id', partidoId)

    for (const c of citacionesExistentes) {
      const pos = posiciones[c.jugador_id]
      await supabase
        .from('citaciones')
        .update({
          titular: !!pos,
          posicion_cancha: pos ? `${pos.x.toFixed(2)},${pos.y.toFixed(2)}` : null,
        })
        .eq('id', c.id)
    }

    const { data: nuevasCitaciones } = await supabase
      .from('citaciones')
      .select('*')
      .eq('partido_id', partidoId)
    setCitacionesExistentes(nuevasCitaciones || [])

    setGuardando(false)
    setGuardadoMsg('Formación guardada')
    setTimeout(() => setGuardadoMsg(''), 2000)
  }

  async function handleGuardarDestacados() {
    setGuardando(true)
    await supabase.from('partidos').update({ destacados_rival: destacadosRival || null }).eq('id', partidoId)
    setGuardando(false)
    setGuardadoMsg('Destacados del rival guardados')
    setTimeout(() => setGuardadoMsg(''), 2000)
  }

  async function handleGuardarPost() {
    setGuardando(true)
    await supabase
      .from('partidos')
      .update({
        goles_local: golesLocal === '' ? null : Number(golesLocal),
        goles_visitante: golesVisitante === '' ? null : Number(golesVisitante),
        penales_favor: penalesFavor === '' ? null : Number(penalesFavor),
        penales_contra: penalesContra === '' ? null : Number(penalesContra),
        video_partido_completo: videoPartidoCompleto || null,
        video_resumen: videoResumen || null,
        video_analisis_propio: videoAnalisisPropio || null,
        video_analisis_rival: videoAnalisisRival || null,
        informe_pdf_url: informePdfUrl || null,
        video_pelota_parada: videoPelotaParada || null,
        video_gps: videoGps || null,
        video_charla_dt: videoCharlaDt || null,
        video_arenga: videoArenga || null,
        video_resumen_vigilancias: videoResumenVigilancias || null,
        descripcion_post: descripcionPost || null,
      })
      .eq('id', partidoId)
    setGuardando(false)
    setGuardadoMsg('Post-Partido guardado')
    setTimeout(() => setGuardadoMsg(''), 2000)
  }

  if (!partido) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <EstadoVacio cargando mensaje="Cargando el partido…" />
      </div>
    )
  }

  const cantidadConvocados = Object.keys(convocados).length
  const convocadosOrdenados = Object.keys(convocados)
    .map((jugadorId) => ({
      jugadorId,
      dorsal: convocados[jugadorId] ? parseInt(convocados[jugadorId], 10) : null,
      jugador: jugadores.find((j) => j.id === jugadorId),
    }))
    .sort((a, b) => (a.dorsal || 99) - (b.dorsal || 99))

  const enCancha = convocadosOrdenados.filter((c) => posiciones[c.jugadorId])
  const enBanco = convocadosOrdenados.filter((c) => !posiciones[c.jugadorId])
  // Puestos de la formación que nadie ocupa todavía (a menos de 9 puntos de distancia).
  // Un puesto ya usado no vuelve a mostrarse vacío aunque la jugadora se haya movido de lugar.
  const puestosVacios = (FORMACIONES[formacion] || []).filter(
    (p) =>
      !Object.entries(puestoDe).some(([id, codigo]) => codigo === p.codigo && posiciones[id]) &&
      !Object.values(posiciones).some((pos) => Math.hypot(pos.x - p.x, pos.y - p.y) < 9),
  )
  const formacionCalculada = nombreFormacion(posiciones, lineas)
  const zonas = contarZonas(posiciones, lineas)
  const codigos = codigosPorJugadora(posiciones, lineas)
  const yDeCursor = (e) => {
    const rect = fieldRef.current?.getBoundingClientRect()
    return rect ? ((e.clientY - rect.top) / rect.height) * 100 : null
  }
  function arrastrarLinea(e, cual) {
    if (lineaArrastrada !== cual) return
    const y = yDeCursor(e)
    if (y !== null) setLineas((prev) => moverLinea(cual, y, prev))
  }
  function ponerEnPuesto(jugadorId, puesto) {
    setPosiciones((prev) => ({ ...prev, [jugadorId]: { x: puesto.x, y: puesto.y } }))
    setPuestoDe((prev) => ({ ...prev, [jugadorId]: puesto.codigo }))
    setPuestoAbierto(null)
  }

  return (
    <div className="p-6 md:p-10">
      <div className="max-w-4xl mx-auto">
        <button
          onClick={onVolver}
          className="text-sm mb-6 flex items-center gap-1 hover:opacity-70 transition-opacity"
          style={{ color: P.secundario }}
        >
          ← Volver
        </button>

        <div className="mb-6 flex items-end gap-4">
          {partido.escudo_url && (
            <img
              src={partido.escudo_url}
              alt={partido.rival}
              className="w-14 h-14 md:w-20 md:h-20 object-contain shrink-0"
            />
          )}
          <div className="min-w-0 flex-1">
            <EncabezadoSeccion
              eyebrow={fechaHora(partido.fecha, partido.hora)}
              eyebrowResaltado={[partido.lugar, partido.local_visitante].filter(Boolean).join(' · ') || undefined}
              titulo="vs " resaltado={partido.rival} />
          </div>
        </div>

        <div className="flex gap-2 mb-6 flex-wrap">
          {[
            { key: 'convocados', label: 'Convocados' },
            { key: 'formacion', label: 'Formación' },
            { key: 'post', label: 'Post-Partido' },
            { key: 'destacados', label: 'Destacados - Rival' },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className="flex-1 p-2.5 rounded-xl text-sm font-medium transition-opacity"
              style={
                tab === t.key
                  ? { backgroundColor: P.primario, color: P.sobrePrimario }
                  : { backgroundColor: P.superficie, border: "1px solid var(--ui-compartido-borde)", color: P.secundario }
              }
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'convocados' && (
          <>
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs tracking-widest uppercase" style={{ color: P.tenue }}>
                Convocatoria y estadísticas
              </p>
              <span className="text-xs font-mono" style={{ color: P.secundario }}>
                {cantidadConvocados} convocados
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2 mb-4">
              {jugadores.map((j) => {
                const marcado = j.id in convocados
                const estadoInfo = estadoConfig[j.estado]
                const ausenciasDelJugador = inasistenciasSemana[j.id] || []
                const bloqueadoPorInasistencia = ausenciasDelJugador.length >= 2
                const bloqueado = !!estadoInfo || bloqueadoPorInasistencia
                const disp = disponibilidades[j.id]
                const motivo = estadoInfo
                  ? `${estadoInfo.label}${j.estado_detalle ? ` — ${j.estado_detalle}` : ''}`
                  : bloqueadoPorInasistencia
                    ? `Faltó ${ausenciasDelJugador.length} días esta semana`
                    : disp && disp.nivel !== 'normal'
                      ? `Para entrenar: ${lineaDisponibilidad(disp, (f) => f.split('-').reverse().slice(0, 2).join('/'))}`
                      : ''
                const motivoRojo = bloqueado || disp?.semaforo === 'rojo'
                return (
                  <button
                    key={j.id}
                    type="button"
                    disabled={bloqueado}
                    aria-pressed={marcado}
                    onClick={() => toggleConvocado(j.id, bloqueado)}
                    className="relative rounded-xl p-2 text-center transition-transform active:scale-95 disabled:cursor-not-allowed"
                    style={{
                      minHeight: 96,
                      backgroundColor: marcado ? P.fila : P.superficie,
                      border: `2px solid ${marcado ? P.primario : 'var(--ui-compartido-borde)'}`,
                      opacity: bloqueado ? 0.75 : 1,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute top-1 right-1 w-5 h-5 rounded-full text-[11px] font-black flex items-center justify-center"
                      style={{ backgroundColor: P.primario, color: P.sobrePrimario, transform: marcado ? 'scale(1)' : 'scale(0)', transition: 'transform 0.18s cubic-bezier(0.3,1.6,0.5,1)' }}
                    >
                      ✓
                    </span>
                    {j.foto_url ? (
                      <img src={j.foto_url} alt="" draggable={false} className="w-11 h-11 rounded-full object-cover mx-auto mb-1" />
                    ) : (
                      <span className="w-11 h-11 rounded-full flex items-center justify-center text-xs font-bold mx-auto mb-1" style={{ backgroundColor: P.fondo, color: P.primario }}>
                        {`${j.nombre?.[0] || ''}${j.apellido?.[0] || ''}`.toUpperCase()}
                      </span>
                    )}
                    <span className="block text-xs truncate" style={{ color: P.texto }}>{j.apellido}</span>
                    {motivo && (
                      <span className="block text-[10px] leading-tight mt-0.5" style={{ color: motivoRojo ? P.peligro : textoPartido(P.aviso) }}>
                        {motivo}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="sticky bottom-2 z-10 flex items-center justify-between gap-3 rounded-xl px-4 py-3 mb-6" style={{ backgroundColor: P.primario, color: P.sobrePrimario }}>
              <span className="text-sm font-bold" aria-live="polite">{cantidadConvocados} convocadas</span>
              <button type="button" onClick={handleGuardarConvocados} disabled={guardando} className="text-sm font-bold px-3 rounded-lg disabled:opacity-50" style={{ minHeight: 40, backgroundColor: P.fondo, color: P.primario }}>
                {guardando ? 'Guardando...' : 'Guardar →'}
              </button>
            </div>

            <details className="mb-6">
              <summary className="cursor-pointer text-sm font-medium mb-3" style={{ color: P.secundario, minHeight: 44 }}>
                Dorsales y estadísticas del partido
              </summary>
            <div className="overflow-x-auto rounded-xl mb-6" style={{ border: "1px solid var(--ui-compartido-borde)" }}>
              <table className="min-w-full text-xs" style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ backgroundColor: P.superficie }}>
                    <th className="p-2 text-left sticky left-0 whitespace-nowrap" style={{ color: P.secundario, backgroundColor: P.superficie }}>
                      Jugador
                    </th>
                    <th className="p-2" style={{ color: P.secundario }}>Conv.</th>
                    <th className="p-2" style={{ color: P.informacion }}>Titular</th>
                    <th className="p-2" style={{ color: P.secundario }}>Dorsal</th>
                    <th className="p-2" style={{ color: P.secundario }}>Min</th>
                    <th className="p-2" style={{ color: P.secundario }}>Goles</th>
                    <th className="p-2" style={{ color: P.secundario }}>Asist</th>
                    <th className="p-2" style={{ color: P.secundario }}>Amar</th>
                    <th className="p-2" style={{ color: P.secundario }}>Roja</th>
                    <th className="p-2" style={{ color: P.aviso }}>Cap.</th>
                    <th className="p-2" style={{ color: P.secundario }}>Link</th>
                    <th className="p-2" style={{ color: P.secundario }}>PDF</th>
                    <th className="p-2 text-left" style={{ color: P.secundario }}>Observaciones</th>
                  </tr>
                </thead>
                <tbody>
                  {jugadores.map((j, i) => {
                    const marcado = j.id in convocados
                    const estadoInfo = estadoConfig[j.estado]
                    const ausenciasDelJugador = inasistenciasSemana[j.id] || []
                    const bloqueadoPorInasistencia = ausenciasDelJugador.length >= 2
                    const bloqueado = !!estadoInfo || bloqueadoPorInasistencia
                    const s = stats[j.id] || statsVacias
                    return (
                      <tr key={j.id} style={{ backgroundColor: i % 2 === 0 ? 'transparent' : P.fila, opacity: bloqueado ? 0.5 : 1 }}>
                        <td
                          className="p-2 whitespace-nowrap sticky left-0"
                          style={{ color: P.texto, backgroundColor: i % 2 === 0 ? P.fondo : P.fila }}
                        >
                          {j.apellido}, {j.nombre}
                          {estadoInfo && (
                            <span className="block" style={{ color: textoPartido(estadoInfo.color), fontSize: '10px' }}>
                              {estadoInfo.label}
                              {j.estado_detalle && ` — ${j.estado_detalle}`}
                            </span>
                          )}
                          {disponibilidades[j.id] && disponibilidades[j.id].nivel !== 'normal' && (
                            <span className="block" style={{ color: disponibilidades[j.id].semaforo === 'rojo' ? P.peligro : textoPartido(P.aviso), fontSize: '10px' }}>
                              Para entrenar: {lineaDisponibilidad(disponibilidades[j.id], (f) => f.split('-').reverse().slice(0, 2).join('/'))}
                            </span>
                          )}
                          {!estadoInfo && bloqueadoPorInasistencia && (
                            <span className="block" style={{ color: P.peligro, fontSize: '10px' }}>
                              No convocable: faltó {ausenciasDelJugador.length} días esta semana (
                              {ausenciasDelJugador.map(nombreDiaCorto).join(', ')})
                            </span>
                          )}
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={marcado}
                            disabled={bloqueado}
                            onChange={() => toggleConvocado(j.id, bloqueado)}
                          />
                        </td>
                        <td className="p-2 text-center">
                          {marcado && (
                            <input
                              type="checkbox"
                              checked={s.titular}
                              onChange={(e) => actualizarStat(j.id, 'titular', e.target.checked)}
                            />
                          )}
                        </td>
                        <td className="p-2">
                          {marcado && (
                            <input
                              type="number"
                              min="1"
                              max="99"
                              value={convocados[j.id]}
                              onChange={(e) => actualizarDorsal(j.id, e.target.value)}
                              className="w-12 p-1 rounded text-center ui-control outline-none"
                              style={inputStyle}
                            />
                          )}
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            max="120"
                            value={s.minutos}
                            onChange={(e) => actualizarStat(j.id, 'minutos', e.target.value)}
                            className="w-14 p-1 rounded text-center ui-control outline-none"
                            style={inputStyle}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            value={s.goles}
                            onChange={(e) => actualizarStat(j.id, 'goles', e.target.value)}
                            className="w-12 p-1 rounded text-center ui-control outline-none"
                            style={inputStyle}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            value={s.asistencias}
                            onChange={(e) => actualizarStat(j.id, 'asistencias', e.target.value)}
                            className="w-12 p-1 rounded text-center ui-control outline-none"
                            style={inputStyle}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            max="2"
                            value={s.amarillas}
                            onChange={(e) => actualizarStat(j.id, 'amarillas', e.target.value)}
                            className="w-12 p-1 rounded text-center ui-control outline-none"
                            style={inputStyle}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            max="1"
                            value={s.rojas}
                            onChange={(e) => actualizarStat(j.id, 'rojas', e.target.value)}
                            className="w-12 p-1 rounded text-center ui-control outline-none"
                            style={inputStyle}
                          />
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={s.capitan}
                            onChange={(e) => actualizarStat(j.id, 'capitan', e.target.checked)}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={s.link}
                            onChange={(e) => actualizarStat(j.id, 'link', e.target.value)}
                            placeholder="https://..."
                            className="w-24 p-1 rounded ui-control outline-none"
                            style={inputStyle}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={s.pdfUrl}
                            onChange={(e) => actualizarStat(j.id, 'pdfUrl', e.target.value)}
                            placeholder="https://..."
                            className="w-24 p-1 rounded ui-control outline-none"
                            style={inputStyle}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={s.observaciones}
                            onChange={(e) => actualizarStat(j.id, 'observaciones', e.target.value)}
                            className="w-40 p-1 rounded ui-control outline-none"
                            style={inputStyle}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            </details>

            {errorMsg && (
              <p className="text-sm mb-4" style={{ color: P.peligro }}>
                {errorMsg}
              </p>
            )}

            <button
              onClick={handleGuardarConvocados}
              disabled={guardando}
              className="w-full p-3 rounded-xl font-medium transition-opacity hover:opacity-80 disabled:opacity-50"
              style={{ backgroundColor: P.primario, color: P.sobrePrimario }}
            >
              {guardando ? 'Guardando...' : 'Guardar convocados y estadísticas'}
            </button>

            <AvisarConvocatoria
              partidoId={partidoId}
              convocadasGuardadas={citacionesExistentes.length}
              hayCambios={hayCambiosConvocatoria}
              puedeAvisar={puedeAvisar}
              rival={partido.rival}
              fecha={partido.fecha}
            />

            <div className="flex items-center justify-between mt-10 mb-3">
              <p className="text-xs uppercase tracking-wide" style={{ color: P.tenue }}>
                Físico (GPS)
              </p>
              {onIrAFisico && (
                <button
                  onClick={() => onIrAFisico(partidoId)}
                  className="text-xs px-3 py-1.5 rounded-lg transition-opacity hover:opacity-80"
                  style={{ backgroundColor: P.superficie, color: P.secundario, border: "1px solid var(--ui-compartido-borde)" }}
                >
                  📊 Cargar/editar físico
                </button>
              )}
            </div>

            {Object.keys(datosFisicos).length === 0 ? (
              <p className="text-sm" style={{ color: P.tenue }}>
                Todavía no hay datos físicos cargados para este partido.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl" style={{ border: "1px solid var(--ui-compartido-borde)" }}>
                <table className="min-w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ backgroundColor: P.superficie }}>
                      <th
                        className="text-left p-2.5 whitespace-nowrap sticky left-0"
                        style={{ color: P.secundario, backgroundColor: P.superficie }}
                      >
                        Jugador
                      </th>
                      {CAMPOS_FISICOS.map((c) => (
                        <th key={c.clave} className="text-left p-2.5 whitespace-nowrap" style={{ color: P.secundario }}>
                          {c.label}
                        </th>
                      ))}
                      <th className="text-left p-2.5 whitespace-nowrap" style={{ color: P.informacion }}>
                        RPE
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {jugadores
                      .filter((j) => datosFisicos[j.id])
                      .map((j, i) => (
                        <tr key={j.id} style={{ backgroundColor: i % 2 === 0 ? 'transparent' : P.fila }}>
                          <td
                            className="p-2.5 whitespace-nowrap sticky left-0"
                            style={{ color: P.texto, backgroundColor: i % 2 === 0 ? P.fondo : P.fila }}
                          >
                            {j.apellido}, {j.nombre}
                          </td>
                          {CAMPOS_FISICOS.map((c) => (
                            <td key={c.clave} className="p-2.5 whitespace-nowrap" style={{ color: P.secundario }}>
                              {datosFisicos[j.id][c.clave] ?? '—'}
                            </td>
                          ))}
                          <td className="p-2.5 whitespace-nowrap" style={{ color: P.informacion }}>
                            {datosFisicos[j.id].rpe ?? '—'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'formacion' && (
          <>
            <div className="flex items-end gap-3 mb-4 flex-wrap">
              <div>
                <label className="text-xs uppercase tracking-wide block mb-1.5" style={{ color: P.tenue }}>
                  Formación
                </label>
                <select
                  value={FORMACIONES[formacion] ? formacion : ''}
                  onChange={(e) => e.target.value && cambiarFormacion(e.target.value)}
                  className="p-2.5 rounded-xl ui-control outline-none text-sm"
                  style={{ backgroundColor: P.superficie, border: "1px solid var(--ui-compartido-borde)", color: P.texto }}
                >
                  {!FORMACIONES[formacion] && <option value="">Armada a mano ({formacion})</option>}
                  {Object.keys(FORMACIONES).map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              <div className="px-1" aria-live="polite">
                <p className="text-xs uppercase tracking-wide" style={{ color: P.tenue }}>Formación hoy</p>
                <p className="text-2xl font-black" style={{ color: P.primario, fontFamily: 'var(--fuente-titulo)' }}>{formacionCalculada || '—'}</p>
              </div>
              <button
                onClick={handleRestablecerPosiciones}
                className="text-sm px-3 py-2.5 rounded-xl transition-opacity hover:opacity-80"
                style={{ backgroundColor: P.superficie, color: P.secundario, border: "1px solid var(--ui-compartido-borde)" }}
              >
                ↺ Restablecer posiciones
              </button>
            </div>

            <p className="text-xs mb-3" style={{ color: P.tenue }}>
              Tocá un círculo vacío para elegir quién juega ahí y arrastrá a cada jugadora donde quieras. Las dos líneas punteadas marcan hasta dónde llega la defensa, el medio y el ataque: movelas y el sistema (4-3-3, 3-5-2…) se arma solo.
            </p>

            <div className="grid md:grid-cols-[1fr_260px] gap-6 mb-6">
              <div
                ref={fieldRef}
                className="relative mx-auto w-full rounded-2xl overflow-hidden select-none"
                style={{
                  maxWidth: 380,
                  aspectRatio: '68 / 100',
                  backgroundColor: '#183A2A',
                  border: "1px solid var(--ui-compartido-borde)",
                  touchAction: 'none',
                }}
              >
                <div
                  className="absolute"
                  style={{
                    width: '44%',
                    height: '9%',
                    bottom: 0,
                    left: '28%',
                    border: '1px solid rgba(240,242,245,0.15)',
                    borderBottom: 'none',
                  }}
                />

                {[
                  { k: 'ataque', de: 0, a: lineas.ataque, nombre: 'Ataque', n: zonas.ataque },
                  { k: 'medio', de: lineas.ataque, a: lineas.defensa, nombre: 'Medio', n: zonas.medio },
                  { k: 'defensa', de: lineas.defensa, a: 86, nombre: 'Defensa', n: zonas.defensa },
                ].map((z) => (
                  <span
                    key={z.k}
                    aria-hidden="true"
                    className="absolute right-2 text-[9px] font-bold uppercase tracking-wider"
                    style={{ top: `${(z.de + z.a) / 2}%`, transform: 'translateY(-50%)', color: 'rgba(240,242,245,0.45)', pointerEvents: 'none' }}
                  >
                    {z.nombre} {z.n}
                  </span>
                ))}

                {['ataque', 'defensa'].map((cual) => (
                  <div
                    key={cual}
                    role="slider"
                    tabIndex={0}
                    aria-label={cual === 'ataque' ? 'Línea entre mediocampo y ataque' : 'Línea entre defensa y mediocampo'}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(lineas[cual])}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowUp') { e.preventDefault(); setLineas((prev) => moverLinea(cual, prev[cual] - 2, prev)) }
                      if (e.key === 'ArrowDown') { e.preventDefault(); setLineas((prev) => moverLinea(cual, prev[cual] + 2, prev)) }
                    }}
                    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setLineaArrastrada(cual) }}
                    onPointerMove={(e) => arrastrarLinea(e, cual)}
                    onPointerUp={(e) => { if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); setLineaArrastrada(null) }}
                    onPointerCancel={() => setLineaArrastrada(null)}
                    className="absolute left-0 right-0 flex items-center"
                    style={{ top: `${lineas[cual]}%`, height: 28, transform: 'translateY(-50%)', cursor: 'ns-resize', touchAction: 'none', zIndex: 0 }}
                  >
                    <div className="w-full" style={{ borderTop: `2px dashed ${lineaArrastrada === cual ? 'rgba(244,196,0,1)' : 'rgba(244,196,0,0.65)'}` }} />
                    <span aria-hidden="true" className="absolute left-1 rounded-full" style={{ width: 16, height: 16, backgroundColor: 'rgba(244,196,0,0.9)', top: 6 }} />
                  </div>
                ))}

                {puestosVacios.map((p) => (
                  <button
                    key={p.codigo}
                    type="button"
                    onClick={() => setPuestoAbierto(p)}
                    aria-label={`Elegir jugadora para ${p.label}`}
                    className="absolute flex items-center justify-center rounded-full text-[10px] font-bold"
                    style={{
                      left: `${p.x}%`, top: `${p.y}%`, width: 40, height: 40, transform: 'translate(-50%, -50%)',
                      border: '2px dashed rgba(240,242,245,0.8)', backgroundColor: 'rgba(0,0,0,0.25)', color: '#F0F2F5',
                    }}
                  >
                    {p.codigo}
                  </button>
                ))}

                {enCancha.map((c) => {
                  const pos = posiciones[c.jugadorId]
                  const activo = arrastrando === c.jugadorId
                  return (
                    <div
                      key={c.jugadorId}
                      onPointerDown={(e) => iniciarArrastre(e, c.jugadorId)}
                      onPointerMove={(e) => moverFicha(e, c.jugadorId)}
                      onPointerUp={soltarFicha}
                      onPointerCancel={soltarFicha}
                      className="absolute flex flex-col items-center"
                      style={{
                        left: `${pos.x}%`,
                        top: `${pos.y}%`,
                        transform: activo ? 'translate(-50%, -50%) scale(1.15)' : 'translate(-50%, -50%) scale(1)',
                        transition: activo ? 'none' : 'left 0.25s ease, top 0.25s ease, transform 0.15s ease',
                        cursor: 'grab',
                        touchAction: 'none',
                        zIndex: activo ? 10 : 1,
                      }}
                    >
                      <div
                        className="flex items-center justify-center rounded-full text-sm font-bold"
                        style={{
                          width: 34,
                          height: 34,
                          backgroundColor: 'var(--ui-acento)',
                          color: 'var(--ui-texto-sobre-acento)',
                          border: '2px solid var(--ui-acento)',
                          fontFamily: 'var(--fuente-titulo)', fontStyle: 'italic', fontWeight: 900, textTransform: 'uppercase',
                          boxShadow: activo
                            ? '0 6px 16px rgba(0,0,0,0.5), 0 0 0 4px rgba(74,222,128,0.35)'
                            : '0 2px 6px rgba(0,0,0,0.3)',
                        }}
                      >
                        {c.dorsal ?? '·'}
                      </div>
                      <p
                        className="text-[9px] mt-1 px-1 rounded text-center whitespace-nowrap"
                        style={{ backgroundColor: 'rgba(15,20,25,0.7)', color: '#F0F2F5', maxWidth: 76 }}
                      >
                        {c.jugador?.apellido}
                      </p>
                      <span className="text-[9px] font-bold mt-0.5 px-1.5 rounded" style={{ backgroundColor: 'var(--ui-acento)', color: 'var(--ui-texto-sobre-acento)' }}>
                        {codigos[c.jugadorId]}
                      </span>
                      <button
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation()
                          quitarDeCancha(c.jugadorId)
                        }}
                        className="text-[9px] mt-0.5 px-1.5 rounded-full"
                        style={{ backgroundColor: P.fondo, color: P.peligro }}
                      >
                        ✕
                      </button>
                    </div>
                  )
                })}
              </div>

              <div>
                <p className="text-xs tracking-widest uppercase mb-3" style={{ color: P.tenue }}>
                  Banco ({enBanco.length})
                </p>
                <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
                  {enBanco.map((c) => (
                    <button
                      key={c.jugadorId}
                      onClick={() => agregarACancha(c.jugadorId)}
                      className="w-full flex items-center gap-2 p-2 rounded-lg text-sm text-left hover:opacity-80"
                      style={{ backgroundColor: P.superficie, border: "1px solid var(--ui-compartido-borde)" }}
                    >
                      <span
                        className="w-6 h-6 flex items-center justify-center rounded-full text-xs font-bold shrink-0"
                        style={{ backgroundColor: P.fondo, color: P.secundario }}
                      >
                        {c.dorsal ?? '·'}
                      </span>
                      <span style={{ color: P.texto }} className="truncate">
                        {c.jugador?.apellido}, {c.jugador?.nombre}
                      </span>
                    </button>
                  ))}
                  {enBanco.length === 0 && (
                    <p className="text-xs" style={{ color: P.tenue }}>
                      Todos los convocados están en la cancha.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <HojaInferior
              abierta={!!puestoAbierto}
              onCerrar={() => setPuestoAbierto(null)}
              titulo={puestoAbierto ? `Quién juega de ${puestoAbierto.label}` : ''}
            >
              <div className="space-y-2">
                {enBanco.map((c) => (
                  <button
                    key={c.jugadorId}
                    type="button"
                    onClick={() => ponerEnPuesto(c.jugadorId, puestoAbierto)}
                    className="w-full flex items-center gap-3 px-3 rounded-xl text-left text-sm"
                    style={{ minHeight: 48, backgroundColor: P.fondo, border: '1px solid var(--ui-compartido-borde)', color: P.texto }}
                  >
                    <span className="w-8 h-8 flex items-center justify-center rounded-full text-xs font-bold shrink-0" style={{ backgroundColor: P.superficie, color: P.primario }}>{c.dorsal ?? '·'}</span>
                    <span className="truncate">{c.jugador?.apellido}, {c.jugador?.nombre}</span>
                  </button>
                ))}
                {enBanco.length === 0 && (
                  <p className="text-sm" style={{ color: P.tenue }}>Todas las convocadas ya están en la cancha. Sacá a una (✕) para cambiarla.</p>
                )}
              </div>
            </HojaInferior>

            <button
              onClick={handleGuardarFormacion}
              disabled={guardando}
              className="w-full p-3 rounded-xl font-medium transition-opacity hover:opacity-80 disabled:opacity-50"
              style={{ backgroundColor: P.primario, color: P.sobrePrimario }}
            >
              {guardando ? 'Guardando...' : 'Guardar formación'}
            </button>
          </>
        )}

        {tab === 'post' && (
          <>
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div>
                <label className="text-[10px] uppercase tracking-wide block mb-1.5" style={{ color: P.tenue }}>
                  Goles Local
                </label>
                <input
                  type="number"
                  min="0"
                  value={golesLocal}
                  onChange={(e) => setGolesLocal(e.target.value)}
                  className="w-full p-2.5 rounded-xl ui-control outline-none text-sm"
                  style={inputStyle}
                />
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wide block mb-1.5" style={{ color: P.tenue }}>
                  Goles Visitante
                </label>
                <input
                  type="number"
                  min="0"
                  value={golesVisitante}
                  onChange={(e) => setGolesVisitante(e.target.value)}
                  className="w-full p-2.5 rounded-xl ui-control outline-none text-sm"
                  style={inputStyle}
                />
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wide block mb-1.5" style={{ color: P.tenue }}>
                  Penales a Favor
                </label>
                <input
                  type="number"
                  min="0"
                  value={penalesFavor}
                  onChange={(e) => setPenalesFavor(e.target.value)}
                  className="w-full p-2.5 rounded-xl ui-control outline-none text-sm"
                  style={inputStyle}
                />
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wide block mb-1.5" style={{ color: P.tenue }}>
                  Penales en Contra
                </label>
                <input
                  type="number"
                  min="0"
                  value={penalesContra}
                  onChange={(e) => setPenalesContra(e.target.value)}
                  className="w-full p-2.5 rounded-xl ui-control outline-none text-sm"
                  style={inputStyle}
                />
              </div>
            </div>

            <div className="space-y-3 mb-4">
              {[
                ['Partido Completo', videoPartidoCompleto, setVideoPartidoCompleto],
                ['Resumen', videoResumen, setVideoResumen],
                ['Análisis Propio', videoAnalisisPropio, setVideoAnalisisPropio],
                ['Análisis Rival Final', videoAnalisisRival, setVideoAnalisisRival],
                ['Informe PDF', informePdfUrl, setInformePdfUrl],
                ['Pelota Parada', videoPelotaParada, setVideoPelotaParada],
                ['GPS', videoGps, setVideoGps],
                ['Charla DT', videoCharlaDt, setVideoCharlaDt],
                ['Arenga Jugadores', videoArenga, setVideoArenga],
                ['Resumen Vigilancias', videoResumenVigilancias, setVideoResumenVigilancias],
              ].map(([label, value, setValue]) => (
                <div key={label}>
                  <label className="text-[10px] uppercase tracking-wide block mb-1.5" style={{ color: P.tenue }}>
                    {label}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 p-2.5 rounded-xl ui-control outline-none text-sm"
                      style={inputStyle}
                    />
                    {value && (
                      <a
                        href={value}
                        target="_blank"
                        rel="noreferrer"
                        className="w-9 h-9 rounded-full flex items-center justify-center text-sm shrink-0"
                        style={{ backgroundColor: P.superficie, border: "1px solid var(--ui-compartido-borde)", color: P.exito }}
                        title="Abrir"
                      >
                        ▶
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="mb-6">
              <label className="text-[10px] uppercase tracking-wide block mb-1.5" style={{ color: P.tenue }}>
                Descripción
              </label>
              <textarea
                value={descripcionPost}
                onChange={(e) => setDescripcionPost(e.target.value)}
                rows={5}
                className="w-full p-2.5 rounded-xl ui-control outline-none text-sm resize-y"
                style={inputStyle}
              />
            </div>

            <button
              onClick={handleGuardarPost}
              disabled={guardando}
              className="w-full p-3 rounded-xl font-medium transition-opacity hover:opacity-80 disabled:opacity-50"
              style={{ backgroundColor: P.primario, color: P.sobrePrimario }}
            >
              {guardando ? 'Guardando...' : 'Guardar Post-Partido'}
            </button>
          </>
        )}

        {tab === 'destacados' && (
          <>
            <label className="text-xs uppercase tracking-wide block mb-1.5" style={{ color: P.tenue }}>
              Jugadores destacados del rival
            </label>
            <textarea
              value={destacadosRival}
              onChange={(e) => setDestacadosRival(e.target.value)}
              rows={10}
              placeholder="Ej: #9 delantero rápido por izquierda, buen juego aéreo..."
              className="w-full p-2.5 rounded-xl ui-control outline-none text-sm resize-y mb-6"
              style={inputStyle}
            />
            <button
              onClick={handleGuardarDestacados}
              disabled={guardando}
              className="w-full p-3 rounded-xl font-medium transition-opacity hover:opacity-80 disabled:opacity-50"
              style={{ backgroundColor: P.primario, color: P.sobrePrimario }}
            >
              {guardando ? 'Guardando...' : 'Guardar destacados'}
            </button>
          </>
        )}

        {guardadoMsg && (
          <p className="text-sm text-center mt-3" style={{ color: P.exito }}>
            ✅ {guardadoMsg}
          </p>
        )}
      </div>
    </div>
  )
}

export default ConvocarPartido
