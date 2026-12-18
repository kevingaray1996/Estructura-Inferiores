import EncabezadoSeccion from './ui/EncabezadoSeccion'
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabaseClient'
import { AMBITOS_BLOQUE, avisoBloque, CAMPOS_BLOQUE, cargarSemana, copiarSemana, copiarSesion, datosBibliotecaDesde, eliminarSesion,
  fechaArgentina, guardarSesion, inicioSemana, mensajePlanificacion, moverElemento,
  nuevoBloque, nuevoEjercicio, nuevoEntrenamiento, puedePlanificar, sumarDias } from '../utils/planificacion'
import { puedeEditar } from '../utils/biblioteca'
import './planificacion.css'
import BibliotecaVista from './BibliotecaVista'
import { EditorTarea, SelectorBiblioteca } from './PlanificacionEjercicios'
import { fechaLegible } from '../utils/analisis/formato'
import { avisoSinMinutos } from '../utils/cargaPlanificada'
import { cargarVacaciones, pausaDelDia, textoRango, vacacionesDelDia } from '../utils/vacaciones'

const fechaTexto = (f) => new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${f}T12:00:00Z`))
const etiquetas = { objetivo: 'Objetivo', duracion: 'Duración (min)', indicaciones: 'Indicaciones', series: 'Series', repeticiones: 'Repeticiones', materiales: 'Materiales', imagen_url: 'Imagen', link_video: 'Video', pizarra: 'Pizarra animada (publicación explícita)' }

function Campo({ titulo, valor, cambiar, tipo = 'text', ...props }) {
  return <label className="planificacion-campo"><span>{titulo}</span><input type={tipo} value={valor ?? ''} onChange={(e) => cambiar(e.target.value)} {...props} /></label>
}

function Visibilidad({ item, campos, cambiar }) {
  return <details className="planificacion-compartir">
    <summary>Qué ven las jugadoras</summary>
    <label><input type="checkbox" checked={item.visible === true} onChange={(e) => cambiar({ ...item, visible: e.target.checked })} /> Compartir este contenido al publicar</label>
    <p>El nombre se comparte. Elegí los demás datos; las notas internas nunca se comparten.</p>
    <div className="planificacion-fila">{campos.map((campo) => <label key={campo}>
      <input type="checkbox" checked={item.campos_publicos?.includes(campo) || false} onChange={(e) => cambiar({ ...item,
        campos_publicos: e.target.checked ? [...(item.campos_publicos || []), campo] : (item.campos_publicos || []).filter((c) => c !== campo) })} /> {etiquetas[campo]}
    </label>)}</div>
  </details>
}

function Orden({ indice, cantidad, mover, eliminar, nombre }) {
  return <div className="planificacion-fila">
    <button type="button" aria-label={`Subir ${nombre}`} disabled={indice === 0} onClick={() => mover(indice - 1)}>↑</button>
    <button type="button" aria-label={`Bajar ${nombre}`} disabled={indice === cantidad - 1} onClick={() => mover(indice + 1)}>↓</button>
    <button type="button" onClick={eliminar}>Quitar {nombre}</button>
  </div>
}

// Etapa E: cada bloque tiene ámbito (Gimnasio, Cancha o libre). Los ejercicios se agregan desde la biblioteca de su
// ámbito y se editan en su ficha (ahí está la pizarra). En gimnasio, series, repeticiones y carga se cargan a mano.
function BloqueEditor({ bloque, indice, total, cambiar, mover, quitar, biblioteca, carpetas, favoritos, categoriaId, rol, sincronizar, guardarEnBiblioteca }) {
  const [selector, setSelector] = useState(false), [editando, setEditando] = useState(null)
  const ambito = bloque.ambito || null
  function tarea(index, valor) { cambiar({ ...bloque, ejercicios: bloque.ejercicios.map((e, i) => i === index ? valor : e) }) }
  const esGimnasio = e => ambito === 'gimnasio' || e.tecnica != null
  const ambitoDe = e => esGimnasio(e) ? 'gimnasio' : 'cancha'
  return <section className={`planificacion-tarjeta planificacion-bloque plan-bloque-${ambito || 'libre'}`}>
    <div className="planificacion-fila planificacion-entre"><h3>Bloque {indice + 1}{ambito ? ` · ${AMBITOS_BLOQUE[ambito]}` : ''}</h3>
      <Orden indice={indice} cantidad={total} nombre="bloque" mover={mover} eliminar={quitar} /></div>
    <div className="planificacion-rejilla">
      <label className="planificacion-campo"><span>Tipo de bloque</span><select value={ambito || ''} onChange={(e) => {
        const nuevo = e.target.value || null
        cambiar({ ...bloque, ambito: nuevo || undefined, nombre: !bloque.nombre || Object.values(AMBITOS_BLOQUE).includes(bloque.nombre) ? (AMBITOS_BLOQUE[nuevo] || '') : bloque.nombre })
      }}><option value="gimnasio">Gimnasio</option><option value="cancha">Cancha</option><option value="">Libre</option></select></label>
      <Campo titulo="Nombre del bloque" valor={bloque.nombre} cambiar={(nombre) => cambiar({ ...bloque, nombre })} placeholder="Gimnasio, cancha… o el nombre que necesites" />
      <Campo titulo="Objetivo" valor={bloque.objetivo} cambiar={(objetivo) => cambiar({ ...bloque, objetivo })} />
      <Campo titulo="Duración estimada (opcional, min)" tipo="number" min="0.1" max="1440" step="any" valor={bloque.duracion} cambiar={(duracion) => cambiar({ ...bloque, duracion })} />
    </div>
    <details><summary>Indicaciones, notas y qué ven las jugadoras del bloque</summary>
      <Campo titulo="Indicaciones para compartir" valor={bloque.indicaciones} cambiar={(indicaciones) => cambiar({ ...bloque, indicaciones })} />
      <Campo titulo="Notas internas del bloque (privadas)" valor={bloque.notas_internas} cambiar={(notas_internas) => cambiar({ ...bloque, notas_internas })} />
      <Visibilidad item={bloque} campos={CAMPOS_BLOQUE} cambiar={cambiar} />
    </details>
    {avisoBloque(bloque) && <p className="plan-aviso" role="status">⚠ {avisoBloque(bloque)}</p>}
    <ol className="plan-tareas">{bloque.ejercicios.map((e, j) => <li className="plan-tarea" key={e.id}>
      <button type="button" className="plan-tarea-vista" aria-label={`Editar ${e.nombre || `tarea ${j + 1}`}`} onClick={() => setEditando(j)}><BibliotecaVista e={e} /></button>
      <div className="plan-tarea-info">
        <strong>{j + 1}. {e.nombre || 'Tarea sin nombre'}</strong>
        <small>{e.biblioteca_id ? 'De la biblioteca' : 'Tarea libre'}{e.visible ? ' · Se comparte' : ''}{!esGimnasio(e) && e.duracion ? ` · ${e.duracion} min` : ''}</small>
        {esGimnasio(e) && <div className="plan-tarea-carga">
          <label><span>Series</span><input aria-label={`Series de ${e.nombre}`} value={e.series || ''} maxLength={40} onChange={(ev) => tarea(j, { ...e, series: ev.target.value })} /></label>
          <label><span>Reps</span><input aria-label={`Repeticiones de ${e.nombre}`} value={e.repeticiones || ''} maxLength={40} onChange={(ev) => tarea(j, { ...e, repeticiones: ev.target.value })} /></label>
          <label><span>Carga</span><input aria-label={`Carga de ${e.nombre}`} value={e.carga || ''} maxLength={80} onChange={(ev) => tarea(j, { ...e, carga: ev.target.value })} placeholder="kg, %…" /></label>
        </div>}
      </div>
      <div className="plan-tarea-acciones">
        <button type="button" onClick={() => setEditando(j)}>Editar</button>
        {!e.biblioteca_id && (e.pizarra || esGimnasio(e)) && puedeEditar(rol, ambitoDe(e)) && <button type="button" onClick={() => guardarEnBiblioteca(e, ambitoDe(e), valor => tarea(j, valor))}>Guardar en biblioteca</button>}
        <Orden indice={j} cantidad={bloque.ejercicios.length} nombre="tarea" mover={(hasta) => cambiar({ ...bloque, ejercicios: moverElemento(bloque.ejercicios, j, hasta) })}
          eliminar={() => cambiar({ ...bloque, ejercicios: bloque.ejercicios.filter((_, i) => i !== j) })} />
      </div>
    </li>)}</ol>
    <div className="planificacion-fila">
      <button type="button" className="planificacion-primario" onClick={() => setSelector(true)}>Agregar desde biblioteca</button>
      <button type="button" onClick={() => cambiar({ ...bloque, ejercicios: [...bloque.ejercicios, nuevoEjercicio(null, ambito)] })}>+ Tarea libre</button>
    </div>
    {selector && <SelectorBiblioteca ambito={ambito} biblioteca={biblioteca} carpetas={carpetas} favoritos={favoritos} titulo={`Bloque ${indice + 1}${ambito ? ` · ${AMBITOS_BLOQUE[ambito]}` : ''}`}
      agregar={(fila) => cambiar({ ...bloque, ejercicios: [...bloque.ejercicios, nuevoEjercicio(fila, ambito)] })} cerrar={() => setSelector(false)} />}
    {editando !== null && bloque.ejercicios[editando] && <EditorTarea key={bloque.ejercicios[editando].id} tarea={bloque.ejercicios[editando]} ambito={ambito} categoriaId={categoriaId}
      puedeBiblioteca={puedeEditar(rol, ambitoDe(bloque.ejercicios[editando]))} onCerrar={() => setEditando(null)}
      onAplicar={(valor, tambien) => { tarea(editando, valor); setEditando(null); if (tambien) void sincronizar(valor, ambitoDe(valor)) }} />}
  </section>
}

export default function PlanificacionSection({ perfil, fechaInicial, categoriaInicial, sesionInicialId, onVerAsistencia }) {
  const hoy = fechaArgentina()
  const [lunes, setLunes] = useState(() => inicioSemana(fechaInicial || hoy))
  const [categoriaId, setCategoriaId] = useState(() => perfil?.rol === 'coordinacion' ? categoriaInicial || '' : perfil?.categoria_id || '')
  const [categorias, setCategorias] = useState([])
  const [biblioteca, setBiblioteca] = useState([])
  const [carpetas, setCarpetas] = useState([])
  const [favoritos, setFavoritos] = useState(() => new Set())
  const [bibliotecaError, setBibliotecaError] = useState('')
  const [sesiones, setSesiones] = useState([])
  const [reales, setReales] = useState([])
  const [form, setForm] = useState(null)
  const [sucio, setSucio] = useState(false)
  const [cargando, setCargando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [conflicto, setConflicto] = useState(false)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [recarga, setRecarga] = useState(0)
  const [destinoSemana, setDestinoSemana] = useState(() => sumarDias(lunes, 7))
  const [fechaCopia, setFechaCopia] = useState(hoy)
  const [realError, setRealError] = useState('')
  const [pausas, setPausas] = useState([])
  const [vacDesde, setVacDesde] = useState('')
  const [vacHasta, setVacHasta] = useState('')
  const [vacMotivo, setVacMotivo] = useState('Vacaciones')
  const [vacTodoClub, setVacTodoClub] = useState(true)
  const peticion = useRef(0)
  const enCurso = useRef(false)
  const aperturaInicial = useRef(false)
  const rolPermitido = ['coordinacion', 'tecnico', 'preparador_fisico'].includes(perfil?.rol)
  const autorizado = puedePlanificar(perfil, categoriaId)

  // Biblioteca con sus carpetas y favoritos (para el selector de cada bloque).
  const cargarBiblioteca = useCallback(async () => {
    const [b, c, f] = await Promise.all([
      supabase.from('biblioteca').select('*').order('contenido'),
      supabase.from('biblioteca_carpetas').select('*').order('orden'),
      supabase.from('biblioteca_favoritos').select('biblioteca_id'),
    ])
    setBiblioteca((b.data || []).map(e => ({ ...e, ambito: e.ambito || 'cancha' })))
    setCarpetas(c.data || []); setFavoritos(new Set((f.data || []).map(x => x.biblioteca_id)))
    setBibliotecaError(b.error ? 'No se pudo leer la biblioteca. Podés usar tareas libres y reintentar.' : '')
  }, [])
  // "También en la biblioteca": actualiza el ejercicio original con los datos de la sesión (la sesión ya quedó cambiada).
  async function sincronizar(tarea, ambito) {
    const fila = biblioteca.find(e => e.id === tarea.biblioteca_id)
    if (!fila) { setError('El ejercicio ya no está en la biblioteca: el cambio quedó solo para este día.'); return }
    const { error: fallo } = await supabase.rpc('guardar_ejercicio_pizarra', { p_id: fila.id, p_revision: fila.pizarra_revision, p_datos: datosBibliotecaDesde(tarea, ambito, fila) })
    if (fallo) setError(fallo.code === '40001' ? 'El ejercicio de la biblioteca cambió en otra sesión: recargá la biblioteca y volvé a aplicar. Este día sí quedó cambiado.' : `No se pudo actualizar la biblioteca: ${fallo.message}. Este día sí quedó cambiado.`)
    else { setMensaje(`"${tarea.nombre}" también se actualizó en la biblioteca. Las otras sesiones conservan su copia.`); void cargarBiblioteca() }
  }
  // "Guardar en biblioteca": una tarea libre pasa a la biblioteca (Sin clasificar) y queda vinculada.
  async function guardarEnBiblioteca(tarea, ambito, actualizar) {
    const { data, error: fallo } = await supabase.rpc('guardar_ejercicio_pizarra', { p_id: null, p_revision: null, p_datos: datosBibliotecaDesde(tarea, ambito) })
    if (fallo || !data?.id) { setError(`No se pudo guardar en la biblioteca: ${fallo?.message || 'sin confirmación'}.`); return }
    actualizar({ ...tarea, biblioteca_id: data.id }); setMensaje(`"${tarea.nombre || 'La tarea'}" quedó guardada en la biblioteca de ${AMBITOS_BLOQUE[ambito]} (Sin clasificar).`); void cargarBiblioteca()
  }

  useEffect(() => {
    if (!rolPermitido) return
    let activo = true
    async function cargar() {
      const { data, error: fallo } = await supabase.from('categorias').select('id,nombre,orden').order('orden')
      if (activo) {
        setCategorias(data || [])
        if (fallo) setError('No se pudieron cargar las categorías.')
        await cargarBiblioteca()
      }
    }
    void cargar()
    return () => { activo = false }
  }, [rolPermitido, cargarBiblioteca])

  useEffect(() => {
    if (!categoriaId || !autorizado) return
    let activo = true
    const numero = ++peticion.current
    async function cargar() {
      setCargando(true)
      setError('')
      try {
        const data = await cargarSemana(supabase, categoriaId, lunes)
        if (activo && numero === peticion.current) {
          setSesiones(data)
          if (sesionInicialId && !aperturaInicial.current) {
            aperturaInicial.current = true
            const elegida = data.find(s => s.id === sesionInicialId && s.categoria_id === categoriaId)
            if (elegida) {
              setForm(structuredClone(elegida))
              setFechaCopia(sumarDias(elegida.fecha, 1))
            } else setError('La sesión seleccionada ya no está disponible en esta semana o tu cuenta perdió acceso. Actualizá Calendario; no se abrió otra sesión.')
          }
        }
      } catch (fallo) {
        if (activo) { setSesiones([]); setError(mensajePlanificacion(fallo)) }
      } finally { if (activo) setCargando(false) }
      const { data, error: fallo } = await supabase.from('entrenamiento_bloques').select('id,fecha,descripcion').eq('categoria_id', categoriaId).gte('fecha', lunes).lte('fecha', sumarDias(lunes, 6)).order('fecha')
      if (activo && numero === peticion.current) { setReales(data || []); setRealError(fallo ? 'No se pudieron leer los entrenamientos registrados. El vínculo es opcional.' : '') }
      const vacaciones = await cargarVacaciones(supabase, categoriaId, lunes, sumarDias(lunes, 6))
      if (activo && numero === peticion.current) setPausas(vacaciones)
    }
    void cargar()
    return () => { activo = false }
  }, [categoriaId, lunes, recarga, autorizado, sesionInicialId])

  function puedeSalir() { return !sucio || window.confirm('Hay cambios sin guardar. ¿Querés descartarlos?') }
  function abrir(valor) {
    if (!puedeSalir()) return
    aperturaInicial.current = true
    setForm(structuredClone(valor)); setSucio(false); setConflicto(false); setError(''); setMensaje(''); setFechaCopia(sumarDias(valor.fecha, 1))
  }
  function cambiar(valor) { setForm(valor); setSucio(true); setMensaje('') }
  function navegar(semana, categoria = categoriaId) {
    if (!puedeSalir()) return
    aperturaInicial.current = true
    setForm(null); setSucio(false); setSesiones([]); setReales([]); setLunes(semana); setCategoriaId(categoria); setConflicto(false); setError(''); setMensaje('')
  }
  async function operacion(fn) {
    if (enCurso.current) return
    enCurso.current = true; setOcupado(true); setError(''); setMensaje('')
    try { await fn() } catch (fallo) {
      setError(mensajePlanificacion(fallo))
      // Validaciones rechazadas antes de escribir pueden corregirse sin perder el formulario.
      // Un conflicto o resultado incierto exige recarga y nunca se reintenta automáticamente.
      if (!['VALIDACION_LOCAL', '22023', '23503', '23514', '22007', '22008', '22P02'].includes(fallo?.code)) setConflicto(true)
    } finally { enCurso.current = false; setOcupado(false) }
  }
  function guardar(estado = form.estado) {
    void operacion(async () => {
      const guardada = await guardarSesion(supabase, { ...form, estado })
      setForm(guardada); setSucio(false); setRecarga((n) => n + 1)
      if (inicioSemana(guardada.fecha) !== lunes) { setLunes(inicioSemana(guardada.fecha)); setSesiones([]) }
      setMensaje(estado === 'publicado' ? 'Planificación publicada. En Wellness sólo se mostrará el contenido visible.' : 'Borrador guardado. No se muestra a las jugadoras.')
    })
  }
  // Vacaciones del club: se guardan como una pausa de Avisos de tipo «vacaciones» (solo coordinación).
  function ponerVacaciones(evento) {
    evento.preventDefault()
    if (!vacDesde || !vacHasta || vacHasta < vacDesde) { setError('Revisá las fechas: «hasta» no puede ser antes que «desde».'); return }
    void operacion(async () => {
      const { error: fallo } = await supabase.rpc('avisos_crear_pausa', {
        p_categoria_id: vacTodoClub ? null : categoriaId, p_desde: vacDesde, p_hasta: vacHasta, p_motivo: vacMotivo.trim() || 'Vacaciones', p_tipo: 'vacaciones',
      })
      if (fallo) throw fallo
      setVacDesde(''); setVacHasta(''); setRecarga((n) => n + 1)
      setMensaje('Vacaciones cargadas. No salen avisos y queda bloqueada la asistencia y la carga de entrenamiento en esos días.')
    })
  }
  function quitarVacaciones(pausa) {
    if (!window.confirm(`¿Quitar «${pausa.motivo || 'Vacaciones'}» (${textoRango(pausa)})? Vuelven los avisos y se habilita la asistencia esos días.`)) return
    void operacion(async () => {
      const { error: fallo } = await supabase.rpc('avisos_borrar_pausa', { p_id: pausa.id })
      if (fallo) throw fallo
      setRecarga((n) => n + 1); setMensaje('Vacaciones quitadas.')
    })
  }
  function recargar() {
    if (!puedeSalir()) return
    setForm(null); setSucio(false); setConflicto(false); setRecarga((n) => n + 1)
  }

  if (!rolPermitido) return <p className="p-6">Tu perfil no tiene acceso a la planificación.</p>
  if (perfil.rol !== 'coordinacion' && !perfil.categoria_id) return <p className="p-6">Necesitás una categoría asignada en tu perfil para planificar.</p>

  return <div className="planificacion p-4 md:p-8">
    <EncabezadoSeccion eyebrow="Entrenamientos" eyebrowResaltado="Sesiones por bloques desde la biblioteca" titulo="Semana " resaltado="planificada" />
    <fieldset disabled={ocupado} className="planificacion-fila planificacion-tarjeta">
      <label className="planificacion-campo"><span>Categoría</span><select value={categoriaId} disabled={perfil.rol !== 'coordinacion'} onChange={(e) => navegar(lunes, e.target.value)}>
        <option value="">Elegir categoría…</option>{categorias.filter((c) => perfil.rol === 'coordinacion' || c.id === perfil.categoria_id).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select></label>
      <button type="button" onClick={() => navegar(sumarDias(lunes, -7))}>← Anterior</button>
      <strong>{fechaTexto(lunes)} — {fechaTexto(sumarDias(lunes, 6))}</strong>
      <button type="button" onClick={() => navegar(sumarDias(lunes, 7))}>Siguiente →</button>
      <button type="button" onClick={() => navegar(inicioSemana(hoy))}>Esta semana</button>
    </fieldset>
    {error && <p role="alert" className="planificacion-error">{error}</p>}
    {mensaje && <p role="status" className="planificacion-exito">{mensaje}</p>}
    <button type="button" disabled={ocupado || !categoriaId} onClick={recargar}>Recargar semana{conflicto ? ' y descartar el editor' : ''}</button>
    {cargando && <p role="status">Cargando planificación…</p>}
    {categoriaId && autorizado && <>
      <div className="planificacion-semana" aria-label="Calendario de lunes a domingo">{Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i)).map((dia) => {
        const pausaDia = pausaDelDia(pausas, categoriaId, dia)
        const deVacaciones = Boolean(vacacionesDelDia(pausas, categoriaId, dia))
        return <section key={dia} className={`planificacion-dia ${dia === hoy ? 'planificacion-hoy' : ''} ${deVacaciones ? 'planificacion-vacaciones' : ''}`}>
        <h2>{fechaTexto(dia)}</h2>
        {pausaDia && <p className="planificacion-etiqueta-vacaciones" role="note">{deVacaciones ? 'Vacaciones' : 'Pausa'}{pausaDia.motivo && pausaDia.motivo !== 'Vacaciones' ? ` · ${pausaDia.motivo}` : ''}</p>}
        {sesiones.filter((s) => s.fecha === dia).map((s) => <button key={s.id} type="button" disabled={ocupado || cargando} className="planificacion-resumen" onClick={() => abrir(s)}>
          <strong>{s.hora?.slice(0, 5) || 'Sin horario'} · {s.tipo}</strong><span>{s.objetivo || 'Sesión sin objetivo cargado'}</span>
          <span>{s.estado === 'publicado' ? 'Publicado' : 'Borrador'} · {s.bloques.length} bloque(s)</span>
          {avisoSinMinutos(s) && <small className="planificacion-aviso-semaforo">Sin minutos: no suma al semáforo</small>}
        </button>)}
        <button type="button" disabled={ocupado || cargando || deVacaciones} onClick={() => abrir(nuevoEntrenamiento(dia, categoriaId))}>{deVacaciones ? 'Vacaciones' : '+ Sesión'}</button>
      </section>})}</div>
      <details className="planificacion-tarjeta"><summary>Vacaciones y semanas de descanso</summary>
        <p>En vacaciones no salen avisos y no se puede cargar asistencia ni entrenamiento. Siguen habilitados los datos personales, médicos y de estadística. Es la misma lista que Avisos → Pausas.</p>
        {pausas.filter((p) => p.tipo === 'vacaciones').map((p) => <div key={p.id} className="planificacion-fila planificacion-entre">
          <span>{p.motivo || 'Vacaciones'} · {textoRango(p)} · {p.categoria_id ? 'esta categoría' : 'todo el club'}</span>
          {perfil.rol === 'coordinacion' && <button type="button" disabled={ocupado} onClick={() => quitarVacaciones(p)}>Quitar</button>}
        </div>)}
        {perfil.rol === 'coordinacion' ? <form onSubmit={ponerVacaciones}><fieldset disabled={ocupado}><div className="planificacion-rejilla">
          <Campo titulo="Desde" tipo="date" valor={vacDesde} cambiar={setVacDesde} />
          <Campo titulo="Hasta" tipo="date" valor={vacHasta} cambiar={setVacHasta} />
          <Campo titulo="Motivo" valor={vacMotivo} cambiar={setVacMotivo} maxLength={80} />
        </div>
        <label><input type="checkbox" checked={vacTodoClub} onChange={(e) => setVacTodoClub(e.target.checked)} /> Para todo el club (si no, solo esta categoría)</label>
        <div className="planificacion-fila"><button className="planificacion-primario" type="submit">Poner vacaciones</button></div></fieldset></form>
          : <p>Las vacaciones las carga coordinación.</p>}
      </details>
      <details className="planificacion-tarjeta"><summary>Duplicar esta semana</summary>
        <p>Agrega copias como borradores; no reemplaza sesiones existentes ni crea asistencia o cargas.</p>
        <fieldset disabled={ocupado || cargando}><div className="planificacion-fila">
          <Campo titulo="Semana de destino (cualquier día)" tipo="date" valor={destinoSemana} cambiar={setDestinoSemana} />
          <button type="button" disabled={!destinoSemana || inicioSemana(destinoSemana) === lunes} onClick={() => {
            if (!puedeSalir() || !window.confirm('¿Duplicar todas las sesiones guardadas de esta semana como borradores?')) return
            void operacion(async () => {
              const n = await copiarSemana(supabase, categoriaId, lunes, inicioSemana(destinoSemana))
              setForm(null); setSucio(false); setLunes(inicioSemana(destinoSemana)); setSesiones([]); setMensaje(`${n} sesión(es) copiadas como borradores.`)
            })
          }}>Duplicar semana</button>
        </div></fieldset>
      </details>
    </>}
    {form && autorizado && <form className="planificacion-editor" onSubmit={(e) => { e.preventDefault(); guardar() }}>
      <fieldset disabled={ocupado}>
        <div className="planificacion-fila planificacion-entre"><h2>{form.id ? 'Editar sesión' : 'Nueva sesión'} · {form.estado === 'publicado' ? 'Publicada' : 'Borrador'}</h2>
          <button type="button" onClick={() => { if (puedeSalir()) { setForm(null); setSucio(false) } }}>Cerrar editor</button></div>
        <p>Sólo la fecha y categoría son indispensables. Los cambios de una sesión publicada se comparten al guardar.</p>
        <div className="planificacion-rejilla">
          <Campo titulo="Fecha" tipo="date" required valor={form.fecha} cambiar={(fecha) => cambiar({ ...form, fecha, entrenamiento_real_id: null })} />
          <label className="planificacion-campo"><span>Tipo de jornada</span><select value={form.tipo} onChange={(e) => cambiar({ ...form, tipo: e.target.value })}>
            <option value="entrenamiento">Entrenamiento</option>{form.tipo === 'descanso' && <option value="descanso">Descanso (para vacaciones usá «Vacaciones y semanas de descanso»)</option>}<option value="partido">Partido</option>
          </select></label>
          {vacacionesDelDia(pausas, categoriaId, form.fecha) && <p className="planificacion-aviso-semaforo" role="note">Ese día es de vacaciones: no se carga asistencia ni entrenamiento.</p>}
          <Campo titulo="Horario (opcional)" tipo="time" valor={form.hora} cambiar={(hora) => cambiar({ ...form, hora })} />
          <Campo titulo="Objetivo general" valor={form.objetivo} cambiar={(objetivo) => cambiar({ ...form, objetivo })} />
        </div>
        <details className="planificacion-tarjeta"><summary>Lugar, responsable, notas y vínculo con lo realizado</summary><div className="planificacion-rejilla">
          <Campo titulo="Lugar" valor={form.lugar} cambiar={(lugar) => cambiar({ ...form, lugar })} />
          <Campo titulo="Responsable (interno)" valor={form.responsable} cambiar={(responsable) => cambiar({ ...form, responsable })} />
        </div><label className="planificacion-campo"><span>Observaciones internas de la sesión (privadas)</span>
          <textarea rows={2} value={form.observaciones_internas} onChange={(e) => cambiar({ ...form, observaciones_internas: e.target.value })} />
        </label>
          {realError && <p>{realError}</p>}
          <label className="planificacion-campo"><span>Vincular a un bloque de entrenamiento registrado (opcional)</span><select value={form.entrenamiento_real_id || ''} onChange={(e) => cambiar({ ...form, entrenamiento_real_id: e.target.value || null })}>
            <option value="">Sin vínculo</option>{reales.filter((r) => r.fecha === form.fecha).map((r) => <option key={r.id} value={r.id}>{r.descripcion}</option>)}
          </select></label><p>No se modifica el registro real. La asistencia sigue consultándose por categoría y fecha.</p>
        </details>
        {bibliotecaError && <p role="alert">{bibliotecaError} <button type="button" onClick={cargarBiblioteca}>Reintentar biblioteca</button></p>}
        {avisoSinMinutos(form) && <p className="planificacion-aviso-semaforo" role="note">{avisoSinMinutos(form)}</p>}
        {form.bloques.map((b, i) => <BloqueEditor key={b.id} bloque={b} indice={i} total={form.bloques.length} biblioteca={biblioteca} carpetas={carpetas} favoritos={favoritos} categoriaId={form.categoria_id || categoriaId}
          rol={perfil.rol} sincronizar={sincronizar} guardarEnBiblioteca={guardarEnBiblioteca}
          cambiar={(valor) => cambiar({ ...form, bloques: form.bloques.map((x, j) => i === j ? valor : x) })}
          mover={(hasta) => cambiar({ ...form, bloques: moverElemento(form.bloques, i, hasta) })}
          quitar={() => cambiar({ ...form, bloques: form.bloques.filter((_, j) => j !== i) })} />)}
        <div className="planificacion-fila">
          <button type="button" onClick={() => cambiar({ ...form, bloques: [...form.bloques, nuevoBloque('gimnasio')] })}>+ Bloque de gimnasio</button>
          <button type="button" onClick={() => cambiar({ ...form, bloques: [...form.bloques, nuevoBloque('cancha')] })}>+ Bloque de cancha</button>
          <button type="button" onClick={() => cambiar({ ...form, bloques: [...form.bloques, nuevoBloque()] })}>+ Bloque libre</button>
        </div>
        <p>En Wellness sólo aparecen bloques marcados para compartir y con contenido. Las tareas también deben estar habilitadas. Las notas internas nunca se muestran.</p>
        <div className="planificacion-fila planificacion-acciones">
          <button className="planificacion-primario" type="submit" disabled={conflicto}>Guardar {form.estado === 'borrador' ? 'borrador' : 'cambios'}</button>
          <button type="button" disabled={conflicto} onClick={() => guardar(form.estado === 'publicado' ? 'borrador' : 'publicado')}>{form.estado === 'publicado' ? 'Retirar publicación' : 'Publicar'}</button>
          {onVerAsistencia && <button type="button" onClick={() => { if (puedeSalir()) onVerAsistencia(form.fecha, categoriaId) }}>Ver asistencia real de este día</button>}
          {form.id && <button type="button" disabled={conflicto} onClick={() => {
            if (!window.confirm(`¿Eliminar la sesión planificada${form.fecha ? ` del ${fechaLegible(form.fecha)}` : ''}? No se eliminan los registros reales de asistencia ni de cargas.`)) return
            void operacion(async () => { await eliminarSesion(supabase, form); setForm(null); setSucio(false); setRecarga((n) => n + 1); setMensaje('Sesión planificada eliminada.') })
          }}>Eliminar sesión</button>}
        </div>
        <details className="planificacion-tarjeta"><summary>Duplicar / copiar esta sesión a otro día</summary><div className="planificacion-fila">
          <Campo titulo="Fecha de la copia" tipo="date" valor={fechaCopia} cambiar={setFechaCopia} />
          <button type="button" disabled={!fechaCopia || conflicto} onClick={() => {
            void operacion(async () => {
              const copia = await guardarSesion(supabase, copiarSesion(form, fechaCopia))
              setForm(copia); setSucio(false); setLunes(inicioSemana(copia.fecha)); setRecarga((n) => n + 1); setMensaje('Copia guardada como borrador. La sesión original no cambió.')
            })
          }}>Guardar copia como borrador</button>
        </div></details>
      </fieldset>
    </form>}
  </div>
}
