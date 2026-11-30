import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../supabaseClient'
import { COLORES } from '../../theme'
import { BOTON_GESTION, textoGestion } from '../../appearance/gestion'
import { fechaCorta } from '../../utils/formatoFecha'
import { estadoFicha } from '../../utils/mapaCorporal'
import {
  AYUDA_NIVELES, MAX_NOTA, NIVELES_DISPONIBILIDAD, ORDEN_NIVELES, SEMAFORO_NIVEL,
  filaDisponibilidad, resumenDisponibilidad, sugerirNivelDesdeFase, validarDisponibilidad,
} from '../../utils/disponibilidad'

// «Disponibilidad para entrenar»: lo que ve el cuerpo técnico (Hoy, Convocatoria, Perfil). Sin diagnóstico.
// La cargan médico, preparador físico y coordinación desde la ficha. Si la tabla todavía no existe, avisa y no rompe.
const COLOR = { verde: COLORES.exito, amarillo: COLORES.acento, rojo: COLORES.peligro }
const MENSAJE_ERROR = 'No se pudo guardar. Revisá la conexión y tus permisos, y volvé a intentar.'

export default function DisponibilidadFicha({ jugadora, fichas, hoy }) {
  const [estado, setEstado] = useState('cargando') // cargando | ok | sin_tabla | error
  const [fila, setFila] = useState(null)
  const [nivel, setNivel] = useState('')
  const [nota, setNota] = useState('')
  const [vuelta, setVuelta] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState('')

  // Sugerencia: el nivel más restrictivo según la etapa de las situaciones abiertas, y la vuelta más lejana.
  const sugerido = useMemo(() => {
    const abiertas = (fichas || []).filter((f) => estadoFicha(f) !== 'antecedente')
    const niveles = abiertas.map((f) => sugerirNivelDesdeFase(f.fase_retorno)).filter(Boolean)
    const nivelSug = niveles.sort((a, b) => ORDEN_NIVELES.indexOf(b) - ORDEN_NIVELES.indexOf(a))[0] || null
    const vueltas = abiertas.map((f) => f.fecha_estimada_alta).filter(Boolean).sort()
    return nivelSug ? { nivel: nivelSug, vuelta: vueltas.at(-1) || '' } : null
  }, [fichas])

  useEffect(() => {
    let activo = true // el componente se vuelve a montar por jugadora (key), así que arranca siempre en «cargando»
    supabase.from('disponibilidad_jugadoras').select('*').eq('jugador_id', jugadora.id).maybeSingle().then(({ data, error }) => {
      if (!activo) return
      if (error) { setEstado(error.code === '42P01' || error.code === 'PGRST205' ? 'sin_tabla' : 'error'); return }
      setFila(data || null)
      setNivel(data?.nivel || ''); setNota(data?.nota || ''); setVuelta(data?.vuelta_estimada || '')
      setEstado('ok')
    }, () => { if (activo) setEstado('error') })
    return () => { activo = false }
  }, [jugadora.id])

  async function guardar() {
    if (guardando) return
    const datos = { nivel, nota, vuelta_estimada: vuelta }
    const problema = validarDisponibilidad(datos)
    if (problema) { setMensaje(problema); return }
    setGuardando(true); setMensaje('')
    try {
      const { data, error } = await supabase.from('disponibilidad_jugadoras')
        .upsert(filaDisponibilidad(jugadora.id, datos), { onConflict: 'jugador_id' }).select('*')
      if (error) throw error
      if (!data?.length) throw Error('sin filas')
      setFila(data[0]); setNivel(data[0].nivel); setNota(data[0].nota || ''); setVuelta(data[0].vuelta_estimada || '')
      setMensaje('Guardado. El cuerpo técnico ya lo ve.')
    } catch (e) {
      console.error('Disponibilidad: no se pudo guardar', e)
      setMensaje(MENSAJE_ERROR)
    } finally { setGuardando(false) }
  }

  const caja = { backgroundColor: COLORES.fondoTarjeta, border: `1px solid ${COLORES.borde}`, borderTop: `3px solid ${COLORES.acento}` }
  const actual = resumenDisponibilidad(fila, hoy)
  const cambioSinGuardar = !fila || fila.nivel !== nivel || (fila.nota || '') !== nota.trim() || (fila.vuelta_estimada || '') !== (nivel === 'normal' ? '' : vuelta)

  return (
    <section className="mb-6 p-4 rounded-xl" style={caja} aria-label="Disponibilidad para entrenar">
      <p className="text-xs uppercase tracking-wide mb-1" style={{ color: COLORES.textoMuted }}>Disponibilidad para entrenar</p>
      <p className="text-xs mb-3" style={{ color: COLORES.textoSecundario }}>
        Esto lo ve el cuerpo técnico para armar el entrenamiento. Escribí solo lo que necesita saber el entrenador: no pongas diagnóstico ni zona lesionada.
      </p>

      {estado === 'cargando' && <p role="status" className="text-sm" style={{ color: COLORES.textoSecundario }}>Cargando…</p>}
      {estado === 'sin_tabla' && <p className="text-sm" style={{ color: COLORES.textoSecundario }}>Todavía no está activada en la base. Cuando se corra el SQL de disponibilidad, vas a poder cargarla acá.</p>}
      {estado === 'error' && <p role="alert" className="text-sm" style={{ color: COLORES.peligro }}>No se pudo leer la disponibilidad. Volvé a abrir la ficha.</p>}

      {estado === 'ok' && (
        <div className="space-y-3">
          {actual && (
            <p className="text-sm" style={{ color: COLORES.texto }}>
              Hoy el cuerpo técnico ve: <strong style={{ color: actual.semaforo === 'amarillo' ? textoGestion(COLORES.acento) : COLOR[actual.semaforo] }}>{actual.etiqueta}</strong>
              {actual.desactualizada && <span style={{ color: COLORES.peligro }}> · hace {actual.diasActualizada} días que no se actualiza</span>}
              {actual.vueltaVencida && <span style={{ color: COLORES.peligro }}> · la vuelta estimada ya pasó</span>}
            </p>
          )}

          <div role="radiogroup" aria-label="Cómo está para entrenar" className="grid gap-2 sm:grid-cols-2">
            {ORDEN_NIVELES.map((n) => {
              const marcado = nivel === n
              return (
                <button key={n} type="button" role="radio" aria-checked={marcado} disabled={guardando}
                  onClick={() => { setNivel(n); setMensaje(''); if (n === 'normal') setVuelta('') }}
                  className="text-left p-3 rounded-xl"
                  style={{ minHeight: 56, background: COLORES.fondoPagina, color: COLORES.texto, border: `2px solid ${marcado ? COLORES.acento : COLORES.borde}`, borderLeft: `6px solid ${COLOR[SEMAFORO_NIVEL[n]]}` }}>
                  <span className="block text-sm font-semibold">{NIVELES_DISPONIBILIDAD[n]}</span>
                  <span className="block text-xs mt-0.5" style={{ color: COLORES.textoSecundario }}>{AYUDA_NIVELES[n]}</span>
                </button>
              )
            })}
          </div>

          {sugerido && sugerido.nivel !== nivel && (
            <button type="button" disabled={guardando} className="text-sm px-3 rounded-xl underline" style={{ minHeight: 40, color: COLORES.texto }}
              onClick={() => { setNivel(sugerido.nivel); if (sugerido.nivel !== 'normal' && sugerido.vuelta && !vuelta) setVuelta(sugerido.vuelta); setMensaje('') }}>
              Según la etapa cargada, se sugiere «{NIVELES_DISPONIBILIDAD[sugerido.nivel]}». Usar esa.
            </button>
          )}

          <label className="block text-sm" style={{ color: COLORES.texto }}>Nota para el entrenador (opcional)
            <input type="text" value={nota} maxLength={MAX_NOTA} disabled={guardando} onChange={(e) => { setNota(e.target.value); setMensaje('') }}
              placeholder="Ej: sin contacto ni sprints · máximo 30 minutos"
              className="w-full p-2.5 rounded-xl ui-control outline-none text-sm mt-1"
              style={{ backgroundColor: COLORES.fondoTarjeta, border: `1px solid ${COLORES.borde}`, color: COLORES.texto }} />
            <span className="block text-xs mt-0.5" style={{ color: COLORES.textoSecundario }}>{nota.length}/{MAX_NOTA}</span>
          </label>

          {nivel && nivel !== 'normal' && (
            <label className="block text-sm" style={{ color: COLORES.texto }}>Vuelta estimada (opcional)
              <input type="date" value={vuelta} disabled={guardando} onChange={(e) => { setVuelta(e.target.value); setMensaje('') }}
                className="w-full p-2.5 rounded-xl ui-control outline-none text-sm mt-1"
                style={{ backgroundColor: COLORES.fondoTarjeta, border: `1px solid ${COLORES.borde}`, color: COLORES.texto }} />
            </label>
          )}

          <button type="button" onClick={guardar} disabled={guardando || !nivel || !cambioSinGuardar}
            className="w-full p-2.5 rounded-xl font-medium text-sm transition-opacity hover:opacity-80 disabled:opacity-50" style={{ ...BOTON_GESTION, minHeight: 44 }}>
            {guardando ? 'Guardando…' : fila ? 'Actualizar disponibilidad' : 'Guardar disponibilidad'}
          </button>
          {mensaje && <p role="status" className="text-sm" style={{ color: mensaje.startsWith('Guardado') ? COLORES.texto : COLORES.peligro }}>{mensaje}</p>}
          {fila?.actualizado_en && <p className="text-xs" style={{ color: COLORES.textoSecundario }}>Última actualización: {fechaCorta(String(fila.actualizado_en).slice(0, 10))}</p>}
        </div>
      )}
    </section>
  )
}
