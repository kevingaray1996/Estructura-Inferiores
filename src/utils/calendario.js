import { fechaValida, puedePlanificar, sumarDias } from './planificacion.js'
import { cargarVacaciones } from './vacaciones.js'

// Fechas civiles: UTC sólo se usa para aritmética, nunca para convertir el horario argentino.
export function matrizMes(fecha) {
  if (!fechaValida(fecha)) throw new Error('Fecha inválida.')
  const primero = `${fecha.slice(0, 7)}-01`
  const ultimo = new Date(`${primero}T12:00:00Z`)
  ultimo.setUTCMonth(ultimo.getUTCMonth() + 1, 0)
  const fin = ultimo.toISOString().slice(0, 10)
  const desde = sumarDias(primero, -new Date(`${primero}T12:00:00Z`).getUTCDay())
  const hasta = sumarDias(fin, 6 - ultimo.getUTCDay())
  const semanas = []
  for (let dia = desde; dia <= hasta; dia = sumarDias(dia, 7)) {
    semanas.push(Array.from({ length: 7 }, (_, i) => {
      const iso = sumarDias(dia, i)
      return { iso, numero: Number(iso.slice(8)), delMes: iso.slice(0, 7) === fecha.slice(0, 7) }
    }))
  }
  return semanas
}

export function cambiarMes(fecha, diferencia) {
  const dia = new Date(`${fecha.slice(0, 7)}-01T12:00:00Z`)
  dia.setUTCMonth(dia.getUTCMonth() + diferencia)
  return dia.toISOString().slice(0, 10)
}

// Las vacaciones son rangos de fechas: se muestran como un evento por cada día del rango que cae dentro de la grilla.
export function expandirVacaciones(pausas, desde, hasta) {
  const eventos = []
  for (const p of Array.isArray(pausas) ? pausas : []) {
    if (p.tipo !== 'vacaciones' || !fechaValida(p.desde) || !fechaValida(p.hasta)) continue
    const primero = p.desde > desde ? p.desde : desde
    const ultimo = p.hasta < hasta ? p.hasta : hasta
    for (let dia = primero, n = 0; dia <= ultimo && n < 800; dia = sumarDias(dia, 1), n++) {
      eventos.push({ id: `vacaciones-${p.id}-${dia}`, originalId: p.id, fecha: dia, tipo: 'vacaciones',
        titulo: p.motivo || 'Vacaciones', detalle: `${p.desde.slice(8, 10)}/${p.desde.slice(5, 7)} al ${p.hasta.slice(8, 10)}/${p.hasta.slice(5, 7)} · sin asistencia ni carga de entrenamiento`,
        categoria: p.categoria_id ? p.categoriaNombre : 'Todo el club', categoriaId: p.categoria_id ?? null })
    }
  }
  return eventos
}

export function normalizarEventos({ partidos = [], videos = [], planificaciones = [], vacaciones = [] }) {
  return [
    ...vacaciones,
    ...partidos.map(p => ({ id: `partido-${p.id}`, originalId: p.id, fecha: p.fecha,
      tipo: 'partido', titulo: `vs ${p.rival}`, rival: p.rival,
      detalle: [p.hora?.slice(0, 5), p.lugar].filter(Boolean).join(' · '),
      categoria: p.categorias?.nombre, categoriaId: p.categoria_id, escudo: p.escudo_url })),
    ...videos.map(v => ({ id: `video-${v.id}`, originalId: v.id, fecha: v.fecha,
      tipo: 'video', titulo: v.contenido || 'Video de entrenamiento', detalle: v.descripcion || '',
      categoria: v.categorias?.nombre, categoriaId: v.categoria_id })),
    ...planificaciones.map(s => ({ id: `planificacion-${s.id}`, originalId: s.id, fecha: s.fecha,
      tipo: 'planificacion', titulo: s.objetivo || `Planificación · ${s.tipo}`,
      hora: s.hora?.slice(0, 5) || '', estado: s.estado,
      detalle: [s.hora?.slice(0, 5), s.lugar].filter(Boolean).join(' · '),
      categoria: s.categorias?.nombre, categoriaId: s.categoria_id,
      entrenamientoRealId: s.entrenamiento_real_id })),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora || '').localeCompare(b.hora || '') || a.id.localeCompare(b.id))
}

function errorFuente(fuente, fallo) {
  const permisos = ['42501', 'PGRST301', 'PGRST302'].includes(fallo?.code) || [401, 403].includes(fallo?.status)
  return `${fuente}: ${permisos ? 'tu sesión no tiene acceso; revisá tus permisos.' : 'no se pudo consultar; revisá la conexión o reintentá.'}`
}

// Lectura de agenda: nunca obtiene bloques ni observaciones internas.
export async function cargarSesionesAgenda(cliente, perfil, desde, hasta, soloEntrenamientos = false) {
  if (!puedePlanificar(perfil)) return []
  let q = cliente.from('planificacion_sesiones')
    .select(soloEntrenamientos
      ? 'id,categoria_id,fecha,hora,tipo,estado,objetivo,categorias(nombre)'
      : 'id,categoria_id,fecha,hora,tipo,estado,lugar,objetivo,entrenamiento_real_id,categorias(nombre)')
    .gte('fecha', desde).lte('fecha', hasta)
  if (perfil.rol !== 'coordinacion') q = q.eq('categoria_id', perfil.categoria_id)
  if (soloEntrenamientos) q = q.eq('tipo', 'entrenamiento')
  const { data, error } = await Promise.resolve(q).catch(error => ({ error }))
  if (error) throw Object.assign(new Error(errorFuente('Planificación', error)), { code: error.code, status: error.status })
  return (data || []).filter(s => puedePlanificar(perfil, s.categoria_id) &&
    (!soloEntrenamientos || s.tipo === 'entrenamiento'))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora || '').localeCompare(b.hora || '') || a.id.localeCompare(b.id))
}

export async function cargarEventosCalendario(cliente, perfil, desde, hasta) {
  const fuentes = [
    ['Partidos', 'partidos', () => cliente.from('partidos').select('*, categorias(nombre)').gte('fecha', desde).lte('fecha', hasta)],
    ['Videos', 'videos', () => cliente.from('videos').select('*, categorias(nombre)').eq('tipo', 'entrenamiento').gte('fecha', desde).lte('fecha', hasta)],
  ]
  // La interfaz no concede acceso: todas las lecturas siguen sujetas a RLS.
  if (puedePlanificar(perfil)) fuentes.push(['Planificación', 'planificaciones', async () =>
    ({ data: await cargarSesionesAgenda(cliente, perfil, desde, hasta) })])
  // Vacaciones: coordinación mira todas las categorías; el resto, la suya. Si falla, el calendario sigue sin ellas.
  fuentes.push(['Vacaciones', 'vacaciones', async () => ({ data: await cargarVacacionesAgenda(cliente, perfil, desde, hasta) })])
  const resultados = await Promise.allSettled(fuentes.map(([, , leer]) => Promise.resolve().then(leer)))
  const datos = {}, errores = []
  resultados.forEach((r, i) => {
    const [nombre, clave] = fuentes[i]
    if (r.status === 'rejected' || r.value.error) errores.push(errorFuente(nombre, r.status === 'rejected' ? r.reason : r.value.error))
    else datos[clave] = (r.value.data || []).filter(e => clave !== 'planificaciones' || puedePlanificar(perfil, e.categoria_id))
  })
  return { eventos: normalizarEventos({ ...datos, vacaciones: expandirVacaciones(datos.vacaciones, desde, hasta) }), errores }
}

// Pausas de tipo «vacaciones» que tocan el rango, sin repetir las de todo el club.
export async function cargarVacacionesAgenda(cliente, perfil, desde, hasta) {
  try {
    let categorias = perfil.categoria_id ? [{ id: perfil.categoria_id }] : []
    if (perfil.rol === 'coordinacion') {
      const { data } = await cliente.from('categorias').select('id,nombre')
      categorias = Array.isArray(data) ? data : []
    }
    const nombres = new Map(categorias.map(c => [c.id, c.nombre]))
    const lecturas = await Promise.all(categorias.map(c => cargarVacaciones(cliente, c.id, desde, hasta)))
    const unicas = new Map()
    lecturas.flat().forEach(p => unicas.set(p.id, { ...p, categoriaNombre: nombres.get(p.categoria_id) }))
    return [...unicas.values()]
  } catch { return [] }
}
