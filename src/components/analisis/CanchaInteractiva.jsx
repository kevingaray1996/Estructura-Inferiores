import { zonaEvento as zonaEfectivaEvento, referenciaVerificada } from '../../utils/orientacionAnalisis'
import { formatearTiempo } from '../../utils/analisis/formato'
import { coordenadasEvento, colorTipo } from '../../utils/analisis/coordenadasCancha'

// zonaDe(evento): zona a mostrar (con el partido, las acciones viejas con punto y sin zona la calculan).
export default function CanchaInteractiva({ eventos = [], coordenadas, direccion = null, interactiva = false, onSelect, onEventClick, capaTrayectorias, etiquetaTipo = (codigo) => codigo, zonaDe = zonaEfectivaEvento }) {
  function manejarClick(e) {
    if (!interactiva || !onSelect) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100))
    onSelect({ x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) })
  }

  return (
    <div className="w-full overflow-hidden rounded-xl border" style={{ borderColor: '#78917D', backgroundColor: '#176344' }}>
      <svg
        viewBox="0 0 100 64"
        role={interactiva ? 'button' : 'img'}
        aria-label={interactiva ? 'Cancha interactiva. Seleccioná la ubicación de la acción.' : 'Cancha con ubicaciones de acciones registradas.'}
        onClick={interactiva ? manejarClick : undefined}
        className={interactiva ? 'block w-full cursor-crosshair' : 'block w-full'}
        style={{ touchAction: 'manipulation' }}
      >
        <rect x="1" y="1" width="98" height="62" rx="0.5" fill="#176344" stroke="#E5F0E7" strokeWidth="0.7" />
        <line x1="50" y1="1" x2="50" y2="63" stroke="#E5F0E7" strokeWidth="0.55" />
        <circle cx="50" cy="32" r="9.2" fill="none" stroke="#E5F0E7" strokeWidth="0.55" />
        <circle cx="50" cy="32" r="0.7" fill="#E5F0E7" />
        <line x1="33.333" y1="1" x2="33.333" y2="63" stroke="#D1FAE5" strokeWidth="0.3" strokeDasharray="1.2 1.2" opacity="0.8" />
        <line x1="66.666" y1="1" x2="66.666" y2="63" stroke="#D1FAE5" strokeWidth="0.3" strokeDasharray="1.2 1.2" opacity="0.8" />
        <line x1="1" y1="21.333" x2="99" y2="21.333" stroke="#D1FAE5" strokeWidth="0.3" strokeDasharray="1.2 1.2" opacity="0.8" />
        <line x1="1" y1="42.666" x2="99" y2="42.666" stroke="#D1FAE5" strokeWidth="0.3" strokeDasharray="1.2 1.2" opacity="0.8" />
        <rect x="1" y="17" width="16" height="30" fill="none" stroke="#E5F0E7" strokeWidth="0.55" />
        <rect x="1" y="24" width="5.5" height="16" fill="none" stroke="#E5F0E7" strokeWidth="0.55" />
        <rect x="83" y="17" width="16" height="30" fill="none" stroke="#E5F0E7" strokeWidth="0.55" />
        <rect x="93.5" y="24" width="5.5" height="16" fill="none" stroke="#E5F0E7" strokeWidth="0.55" />
        <path d="M17 25 A7 7 0 0 1 17 39 M83 25 A7 7 0 0 0 83 39" fill="none" stroke="#E5F0E7" strokeWidth="0.55" />
        {capaTrayectorias}
        {eventos.map((evento) => {
          const punto = coordenadasEvento(evento)
          if (!punto) return null
          const cx = punto.x
          const cy = punto.y * 0.64
          return (
            <g
              key={evento.id}
              onClick={onEventClick ? (e) => { e.stopPropagation(); onEventClick(evento) } : undefined}
              style={{ cursor: onEventClick ? 'pointer' : 'default' }}
            >
              <title>{`${etiquetaTipo(evento.tipo)} · ${formatearTiempo(evento.segundo)} · ${evento.resultado || 'Pendiente'} · ${zonaDe(evento) || 'Sin zona'}${referenciaVerificada(evento) ? '' : ' (referencia no verificada)'}`}</title>
              <circle cx={cx} cy={cy} r={punto.exacta ? 1.65 : 1.35} fill={colorTipo(evento.tipo)} stroke="#10251B" strokeWidth="0.35" opacity={punto.exacta ? 1 : 0.65} />
              {punto.exacta && <circle cx={cx} cy={cy} r="2.35" fill="none" stroke={colorTipo(evento.tipo)} strokeWidth="0.3" />}
            </g>
          )
        })}
        {coordenadas && (
          <g pointerEvents="none">
            <circle cx={coordenadas.x} cy={coordenadas.y * 0.64} r="2.2" fill="#F2C230" stroke="#FFFFFF" strokeWidth="0.7" />
            <path d={`M ${coordenadas.x - 3} ${coordenadas.y * 0.64} L ${coordenadas.x + 3} ${coordenadas.y * 0.64} M ${coordenadas.x} ${coordenadas.y * 0.64 - 3} L ${coordenadas.x} ${coordenadas.y * 0.64 + 3}`} stroke="#FFFFFF" strokeWidth="0.55" />
          </g>
        )}
      </svg>
      {!direccion && <p className="px-2 text-[10px] text-white">Coordenadas originales. Las zonas históricas no están verificadas; las nuevas usan su orientación de captura.</p>}
      {direccion && <p className="px-2 text-[10px] text-white">Ataque {direccion}. Arriba: carril {direccion === 'derecha' ? 'izquierdo' : 'derecho'} del equipo; abajo: carril {direccion === 'derecha' ? 'derecho' : 'izquierdo'}.</p>}
      <div className="flex justify-between px-2 pb-2 text-[10px] font-black tracking-wide" style={{ color: '#E5F0E7' }}>
        <span>{direccion === 'derecha' ? 'DEFENSA' : direccion === 'izquierda' ? 'ATAQUE' : 'IZQUIERDA VISUAL'}</span><span>MEDIO</span><span>{direccion === 'derecha' ? 'ATAQUE' : direccion === 'izquierda' ? 'DEFENSA' : 'DERECHA VISUAL'}</span>
      </div>
    </div>
  )
}
