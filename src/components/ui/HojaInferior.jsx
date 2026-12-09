import { useEffect, useRef } from 'react'
import { COLORES } from '../../theme'
import './hojaInferior.css'

// Hoja que sube desde abajo. Se cierra tocando afuera, con Esc, con la X o agarrando la rayita y bajándola.
// Con `completa` ocupa casi toda la pantalla (para fichas largas) y no muestra el título: la ficha trae el suyo.
function HojaInferior({ abierta, onCerrar, titulo, children, completa = false }) {
  const panel = useRef(null)
  const inicio = useRef(null)
  const bajada = useRef(0)

  useEffect(() => {
    if (!abierta) return undefined
    const alTocarTecla = (e) => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', alTocarTecla)
    return () => window.removeEventListener('keydown', alTocarTecla)
  }, [abierta, onCerrar])

  if (!abierta) return null

  function empezar(e) {
    inicio.current = e.clientY
    bajada.current = 0
    e.currentTarget.setPointerCapture?.(e.pointerId)
    if (panel.current) panel.current.style.transition = 'none'
  }
  function mover(e) {
    if (inicio.current === null) return
    bajada.current = Math.max(0, e.clientY - inicio.current)
    if (panel.current) panel.current.style.transform = `translateY(${bajada.current}px)`
  }
  function soltar() {
    if (inicio.current === null) return
    inicio.current = null
    if (panel.current) panel.current.style.transition = ''
    if (bajada.current > 90) {
      onCerrar()
    } else if (panel.current) {
      panel.current.style.transform = ''
    }
  }

  return (
    <div className="hoja-inf-velo" onClick={onCerrar}>
      <div
        ref={panel}
        className={`hoja-inf-panel${completa ? ' completa' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
        style={{ backgroundColor: COLORES.fondoTarjeta, color: COLORES.texto, borderTop: `3px solid ${COLORES.acento}` }}
      >
        <div
          className="hoja-inf-asa"
          onPointerDown={empezar}
          onPointerMove={mover}
          onPointerUp={soltar}
          onPointerCancel={soltar}
        >
          <span style={{ backgroundColor: COLORES.borde }} />
        </div>
        {!completa && (
        <div className="flex items-center justify-between gap-3 mb-3">
          <p className="font-bold text-base">{titulo}</p>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="w-10 h-10 rounded-full text-lg"
            style={{ backgroundColor: COLORES.fondoPagina, color: COLORES.texto }}
          >
            ✕
          </button>
        </div>
        )}
        {children}
      </div>
    </div>
  )
}

export default HojaInferior
