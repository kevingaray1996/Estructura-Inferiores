// Respaldo del semáforo: si un día no tiene bloques cargados en «Carga entrenamiento», se usan los minutos de la
// sesión planificada ese día (así el preparador físico carga una sola vez, en Planificación).
// Lógica pura, sin consultas: la lectura va en leerBloquesConPlanificacion (recibe el cliente de Supabase).

const minutos = (valor) => {
  const n = Number(valor)
  return Number.isFinite(n) && n > 0 ? n : 0
}

// Minutos de una sesión: cada bloque suma su duración; si el bloque no la trae, suma la de sus ejercicios.
export function minutosDeSesion(sesion) {
  return (Array.isArray(sesion?.bloques) ? sesion.bloques : []).reduce((total, bloque) => {
    const propia = minutos(bloque?.duracion)
    if (propia > 0) return total + propia
    const ejercicios = Array.isArray(bloque?.ejercicios) ? bloque.ejercicios : []
    return total + ejercicios.reduce((suma, e) => suma + minutos(e?.duracion), 0)
  }, 0)
}

// Aviso para Planificación: una sesión de entrenamiento sin minutos no suma carga al semáforo.
export const AVISO_SIN_MINUTOS = 'Esta sesión no suma minutos al semáforo: cargá la duración de los bloques.'
export function avisoSinMinutos(sesion) {
  return sesion?.tipo === 'entrenamiento' && minutosDeSesion(sesion) === 0 ? AVISO_SIN_MINUTOS : null
}

// Bloques «virtuales» con el mismo formato que entrenamiento_bloques, solo para las fechas sin carga real.
// Cuentan las sesiones de entrenamiento (borrador o publicadas) con minutos; aplican a todas las posiciones.
export function bloquesDesdePlanificacion(sesiones, bloquesReales) {
  const fechasConCarga = new Set((bloquesReales || []).map((b) => b.fecha))
  const porFecha = new Map()
  for (const s of sesiones || []) {
    if (s?.tipo !== 'entrenamiento' || !s.fecha || fechasConCarga.has(s.fecha)) continue
    const total = minutosDeSesion(s)
    if (total > 0) porFecha.set(s.fecha, (porFecha.get(s.fecha) || 0) + total)
  }
  return [...porFecha].map(([fecha, duracion_minutos]) => ({
    id: `planificacion-${fecha}`, fecha, duracion_minutos, posiciones: null, descripcion: 'Planificado', origen: 'planificacion',
  }))
}

// Une la carga real con el respaldo de la planificación. Si la lectura de la planificación falla, queda la carga real
// (el cálculo se comporta como antes) y se avisa en la consola.
// paginar (opcional): función que lee todas las páginas de una consulta; el semáforo pasa la suya.
export async function leerBloquesConPlanificacion(cliente, categoriaId, desdeISO, hastaISO, bloquesReales, paginar) {
  const reales = bloquesReales || []
  try {
    const consulta = () => cliente.from('planificacion_sesiones')
      .select('id, fecha, tipo, bloques')
      .eq('categoria_id', categoriaId).eq('tipo', 'entrenamiento')
      .gte('fecha', desdeISO).lte('fecha', hastaISO)
      .order('fecha').order('id')
    const { data, error } = paginar ? await paginar(consulta) : await consulta()
    if (error) throw error
    return [...reales, ...bloquesDesdePlanificacion(data, reales)]
  } catch (e) {
    console.warn('No se pudo leer la planificación para el semáforo:', e?.message || e)
    return reales
  }
}
