// Vacaciones del club (y semanas de descanso). Se cargan como una pausa de Avisos de tipo «vacaciones»
// (tabla avisos_pausas) y la base las lee con vacaciones_rango. En esos días no se carga asistencia ni entrenamiento.

export const MENSAJE_VACACIONES = 'Vacaciones: no se carga asistencia ni entrenamiento. Podés cargar datos personales, médicos y de estadística.'

// Trae las pausas que tocan el rango (las de la categoría y las de todo el club). Si falla, devuelve [] para no trabar la pantalla.
export async function cargarVacaciones(cliente, categoriaId, desde, hasta) {
  if (!categoriaId || !desde || !hasta) return []
  const { data, error } = await cliente.rpc('vacaciones_rango', { p_categoria_id: categoriaId, p_desde: desde, p_hasta: hasta })
  if (error || !Array.isArray(data)) return []
  return data
}

// La pausa de tipo «vacaciones» que cubre ese día para esa categoría (o null).
export function vacacionesDelDia(pausas, categoriaId, fecha) {
  if (!Array.isArray(pausas) || !fecha) return null
  const dia = String(fecha).slice(0, 10)
  return pausas.find((p) => p.tipo === 'vacaciones' && (p.categoria_id == null || p.categoria_id === categoriaId)
    && String(p.desde).slice(0, 10) <= dia && dia <= String(p.hasta).slice(0, 10)) || null
}

// Cualquier pausa (vacaciones o común) que cubre ese día: sirve para mostrarla en el calendario.
export function pausaDelDia(pausas, categoriaId, fecha) {
  if (!Array.isArray(pausas) || !fecha) return null
  const dia = String(fecha).slice(0, 10)
  const cubre = (p) => (p.categoria_id == null || p.categoria_id === categoriaId) && String(p.desde).slice(0, 10) <= dia && dia <= String(p.hasta).slice(0, 10)
  return pausas.find((p) => p.tipo === 'vacaciones' && cubre(p)) || pausas.find(cubre) || null
}

// El error que devuelve la base cuando se intenta cargar algo en un día de vacaciones.
export function esErrorVacaciones(error) {
  return Boolean(error) && error.code === '22023' && /vacaciones/i.test(String(error.message || ''))
}

export function fechaCorta(iso) {
  return iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : ''
}

export function textoRango(pausa) {
  if (!pausa) return ''
  return pausa.hasta === pausa.desde ? fechaCorta(pausa.desde) : `${fechaCorta(pausa.desde)} al ${fechaCorta(pausa.hasta)}`
}
