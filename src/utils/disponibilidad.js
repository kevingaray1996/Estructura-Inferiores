// Disponibilidad para entrenar: lo que el cuerpo técnico necesita saber para armar el entrenamiento, SIN datos clínicos.
// Una fila por jugadora en public.disponibilidad_jugadoras (nivel, nota corta, vuelta estimada). La cargan médico,
// preparador físico y coordinación; la leen también el técnico y la gente de Hoy / Convocatoria / Perfil.
// Lógica pura (la usan components/medicos/DisponibilidadFicha.jsx, utils/hoyDatos.js y las etiquetas de lectura).

export const NIVELES_DISPONIBILIDAD = {
  normal: 'Entrena normal',
  limitada: 'Entrena con límites',
  aparte: 'Solo trabajo aparte',
  no_entrena: 'No entrena',
}
export const ORDEN_NIVELES = ['normal', 'limitada', 'aparte', 'no_entrena']
export const AYUDA_NIVELES = {
  normal: 'Hace todo el entrenamiento con el grupo.',
  limitada: 'Entrena con el grupo, pero con restricciones (se aclaran en la nota).',
  aparte: 'No entrena con el grupo: gimnasio, kinesiología o trabajo individual.',
  no_entrena: 'No participa del entrenamiento.',
}
export const MAX_NOTA = 140

// Color de semáforo para cada nivel (rojo y verde solo como semáforo).
export const SEMAFORO_NIVEL = { normal: 'verde', limitada: 'amarillo', aparte: 'amarillo', no_entrena: 'rojo' }

// Etapa de la vuelta a jugar (la que carga Médicos en la ficha) → nivel que se sugiere. El médico lo puede cambiar.
const NIVEL_POR_FASE = { reposo: 'no_entrena', kinesiologia: 'aparte', vuelta_parcial: 'limitada', alta: 'normal' }
export const sugerirNivelDesdeFase = (fase) => NIVEL_POR_FASE[fase] || null

const DIA = 86400000
const dia = (s) => (s ? new Date(`${String(s).slice(0, 10)}T12:00:00Z`) : null)
export const diasDesde = (fecha, hoy) => {
  const a = dia(fecha), b = dia(hoy)
  return a && b ? Math.round((b - a) / DIA) : null
}

// Texto de la nota sin saltos ni espacios de más. Nunca debe llevar diagnóstico: se avisa en la pantalla.
export const limpiarNota = (t) => String(t ?? '').replace(/\s+/g, ' ').trim()

// Devuelve un mensaje si algo está mal, o '' si se puede guardar.
export function validarDisponibilidad({ nivel, nota, vuelta_estimada } = {}) {
  if (!ORDEN_NIVELES.includes(nivel)) return 'Elegí cómo está para entrenar.'
  if (limpiarNota(nota).length > MAX_NOTA) return `La nota puede tener hasta ${MAX_NOTA} letras.`
  if (vuelta_estimada && !/^\d{4}-\d{2}-\d{2}$/.test(vuelta_estimada)) return 'La fecha de vuelta no es válida.'
  return ''
}

// Fila lista para guardar. Si entrena normal no tiene sentido una fecha de vuelta.
export function filaDisponibilidad(jugadorId, { nivel, nota, vuelta_estimada }) {
  return {
    jugador_id: jugadorId,
    nivel,
    nota: limpiarNota(nota) || null,
    vuelta_estimada: nivel === 'normal' ? null : vuelta_estimada || null,
  }
}

// Qué mostrarle al cuerpo técnico de una fila: nivel, nota, vuelta, si la vuelta venció, si cambió hace poco
// y si hace mucho que nadie la actualiza (dato viejo = hay que preguntar).
export const DIAS_DATO_VIEJO = 14
export const DIAS_CAMBIO_RECIENTE = 3
export function resumenDisponibilidad(fila, hoy) {
  if (!fila || !ORDEN_NIVELES.includes(fila.nivel)) return null
  const diasVuelta = fila.vuelta_estimada ? diasDesde(hoy, fila.vuelta_estimada) : null
  const diasActualizada = fila.actualizado_en ? diasDesde(fila.actualizado_en, hoy) : null
  const diasCambio = fila.cambio_en ? diasDesde(fila.cambio_en, hoy) : null
  const cambio = fila.nivel_anterior && fila.nivel_anterior !== fila.nivel && diasCambio != null && diasCambio >= 0 && diasCambio <= DIAS_CAMBIO_RECIENTE
  return {
    nivel: fila.nivel,
    etiqueta: NIVELES_DISPONIBILIDAD[fila.nivel],
    semaforo: SEMAFORO_NIVEL[fila.nivel],
    nota: fila.nota || '',
    vueltaEstimada: fila.vuelta_estimada || null,
    vueltaEnDias: diasVuelta,
    vueltaVencida: fila.nivel !== 'normal' && diasVuelta != null && diasVuelta < 0,
    desactualizada: fila.nivel !== 'normal' && diasActualizada != null && diasActualizada > DIAS_DATO_VIEJO,
    diasActualizada,
    cambio: cambio ? { de: NIVELES_DISPONIBILIDAD[fila.nivel_anterior] || null, dias: diasCambio } : null,
  }
}

// Para Hoy: las que no entrenan normal, de más a menos restringidas. `jugadoras` es el plantel visible; las filas
// de otras categorías se ignoran. filas: [{ jugador_id, nivel, ... }].
export function agruparParaEntrenar(jugadoras, filas, hoy) {
  const porId = new Map((filas || []).map((f) => [f.jugador_id, f]))
  const apellido = (j) => `${j.apellido || ''} ${j.nombre || ''}`
  const lista = []
  for (const j of jugadoras || []) {
    const r = resumenDisponibilidad(porId.get(j.id), hoy)
    if (r && r.nivel !== 'normal') lista.push({ jugadora: j, ...r })
  }
  return [...ORDEN_NIVELES].reverse().filter((n) => n !== 'normal').map((nivel) => ({
    nivel,
    titulo: NIVELES_DISPONIBILIDAD[nivel],
    jugadoras: lista.filter((x) => x.nivel === nivel).sort((a, b) => apellido(a.jugadora).localeCompare(apellido(b.jugadora), 'es')),
  })).filter((g) => g.jugadoras.length)
}

// Una línea para etiquetas chicas (Convocatoria, Perfil): «Con límites · sin contacto · vuelve 10/12».
export function lineaDisponibilidad(r, formatoFecha = (f) => f) {
  if (!r) return ''
  return [r.etiqueta, r.nota, r.vueltaEstimada && r.nivel !== 'normal' ? `vuelve ${formatoFecha(r.vueltaEstimada)}` : ''].filter(Boolean).join(' · ')
}

// Lectura tolerante: si la tabla todavía no existe (falta correr el SQL) o no hay permiso, devuelve [] y la app sigue.
export async function leerDisponibilidades(supabase, ids = null) {
  try {
    let consulta = supabase.from('disponibilidad_jugadoras').select('jugador_id,nivel,nota,vuelta_estimada,nivel_anterior,cambio_en,actualizado_en')
    if (ids) { if (!ids.length) return []; consulta = consulta.in('jugador_id', ids) }
    const { data, error } = await consulta
    return error ? [] : data || []
  } catch {
    return []
  }
}
