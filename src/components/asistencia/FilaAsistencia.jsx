import { useRef, useState } from 'react'
import { COLORES } from '../../theme'
import { textoSobreEstado } from '../../appearance/gestion'
import { OTROS_ESTADOS, estadoPorDeslizar } from '../../utils/asistenciaLista'

const TONOS = { peligro: COLORES.peligro, aviso: COLORES.acento }

// Una jugadora en la lista de asistencia: botones Sí / No / Otra (siempre visibles) y, como atajo, deslizar la fila
// a la derecha (presente) o a la izquierda (ausente).
function FilaAsistencia({ jugadora: j, estado, etiqueta, onMarcar, onOtra }) {
  const [dx, setDx] = useState(0)
  const inicio = useRef(null)
  const movio = useRef(false)

  const esOtro = OTROS_ESTADOS.some((o) => o.valor === estado)
  const labelOtro = OTROS_ESTADOS.find((o) => o.valor === estado)?.label

  function empezar(e) {
    if (e.target.closest('button')) return
    inicio.current = e.clientX
    movio.current = false
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  function mover(e) {
    if (inicio.current === null) return
    const d = e.clientX - inicio.current
    if (Math.abs(d) > 6) movio.current = true
    setDx(d)
  }
  function soltar() {
    if (inicio.current === null) return
    const nuevo = estadoPorDeslizar(dx)
    inicio.current = null
    setDx(0)
    if (nuevo) onMarcar(nuevo)
  }

  const boton = (activo, color, extra = {}) => ({
    minHeight: 44,
    backgroundColor: activo ? color : COLORES.fondoPagina,
    color: activo ? textoSobreEstado(color) : COLORES.textoSecundario,
    border: `2px solid ${activo ? color : COLORES.borde}`,
    fontWeight: activo ? 800 : 600,
    ...extra,
  })

  return (
    <div className="relative overflow-hidden rounded-xl" style={{ touchAction: 'pan-y' }}>
      <div className="absolute inset-0 flex items-center justify-between px-4 text-xs font-bold" aria-hidden="true">
        <span style={{ color: COLORES.exito, opacity: dx > 0 ? Math.min(1, dx / 70) : 0 }}>✓ Presente</span>
        <span style={{ color: COLORES.peligro, opacity: dx < 0 ? Math.min(1, -dx / 70) : 0 }}>Ausente ✕</span>
      </div>
      <div
        onPointerDown={empezar}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        className="relative flex items-center gap-3 p-2.5 rounded-xl flex-wrap"
        style={{
          backgroundColor: COLORES.fondoTarjeta,
          border: `1px solid ${COLORES.borde}`,
          transform: dx ? `translateX(${dx}px)` : 'none',
          transition: dx ? 'none' : 'transform 0.2s ease',
          userSelect: 'none',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1" style={{ minWidth: 140 }}>
          {j.foto_url ? (
            <img src={j.foto_url} alt="" className="w-10 h-10 rounded-full object-cover shrink-0" draggable={false} />
          ) : (
            <span
              className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
              style={{ backgroundColor: COLORES.fondoPagina, color: COLORES.acento }}
            >
              {`${j.nombre?.[0] || ''}${j.apellido?.[0] || ''}`.toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="text-sm truncate" style={{ color: COLORES.texto }}>{j.apellido}, {j.nombre}</p>
            {etiqueta && (
              <p className="text-[11px] truncate" style={{ color: TONOS[etiqueta.tono] || COLORES.textoMuted }}>{etiqueta.texto}</p>
            )}
          </div>
        </div>
        <div className="flex gap-1.5 shrink-0">
          <button type="button" aria-pressed={estado === 'presente'} aria-label={`${j.apellido}, ${j.nombre}: presente`} onClick={() => onMarcar('presente')} className="px-4 rounded-xl text-sm" style={boton(estado === 'presente', COLORES.exito)}>
            Sí
          </button>
          <button type="button" aria-pressed={estado === 'ausente'} aria-label={`${j.apellido}, ${j.nombre}: ausente`} onClick={() => onMarcar('ausente')} className="px-4 rounded-xl text-sm" style={boton(estado === 'ausente', COLORES.peligro)}>
            No
          </button>
          <button type="button" aria-pressed={esOtro} aria-label={`${j.apellido}, ${j.nombre}: otra opción`} onClick={onOtra} className="px-3 rounded-xl text-sm" style={boton(esOtro, COLORES.acento)}>
            {esOtro ? labelOtro : 'Otra'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default FilaAsistencia
