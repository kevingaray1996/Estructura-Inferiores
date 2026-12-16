import { opcionesResultado as opcionesResultadoCatalogo } from './catalogoAcciones'

// Constantes y funciones sueltas de la pantalla de Análisis (antes vivían en AnalisisSection.jsx).
export const ZONAS = [
  'Defensa izquierda', 'Defensa centro', 'Defensa derecha',
  'Medio izquierda', 'Medio centro', 'Medio derecha',
  'Ataque izquierda', 'Ataque centro', 'Ataque derecha',
]

export const RESULTADOS = [
  'Exitoso', 'Fallido', 'Neutro', 'Gol', 'Atajada', 'Fuera', 'Bloqueado',
]

export const RESULTADOS_DESPEJE = ['Exitoso', 'Fallido', 'Neutro']
export const CRITERIO_DESPEJE = 'Exitoso: elimina o reduce el peligro defensivo, aunque la pelota termine en posesión rival. Fallido: no resuelve la situación y genera o mantiene peligro inmediato. Neutro: no genera una ventaja ni un perjuicio defensivo claro.'

export function validarResultadoAccion(tipo, resultado) {
  if (tipo === 'Despeje' && !RESULTADOS_DESPEJE.includes(resultado)) {
    throw new Error('Seleccioná Exitoso, Fallido o Neutro para completar el despeje.')
  }
}

export const catalogoExplorador = { resultados: RESULTADOS, zonas: ZONAS }

// Pestañas del panel derecho de la vista de video.
// En la pestaña Posesión las teclas de la botonera (individual y colectiva) y del marcador no marcan nada.
export const SIN_ATAJOS = Object.freeze({})
export const PESTANAS_PANEL = [['etiquetado', 'Etiquetado'], ['playlist', 'Acciones'], ['partido', 'Partido'], ['posesion', 'Posesión']]

// Al cambiar de tipo se conserva el resultado si sigue siendo válido para el
// tipo nuevo según el catálogo; si no, se preselecciona su primera opción.
export function resultadoAlCambiarSegunCatalogo(catalogo, tipo, actual) {
  const opciones = opcionesResultadoCatalogo(catalogo, tipo)
  return opciones.includes(actual) ? actual : (opciones[0] ?? '')
}

// Preferencia de cada dispositivo. Sin almacenamiento disponible, arranca apagado.
const CLAVE_UN_TOQUE = 'analisis:marcar-sin-jugadora'

export function leerUnToque() {
  try { return window.localStorage.getItem(CLAVE_UN_TOQUE) === '1' } catch { return false }
}

export function guardarUnToque(activo) {
  try { window.localStorage.setItem(CLAVE_UN_TOQUE, activo ? '1' : '0') } catch { /* sin almacenamiento */ }
}
