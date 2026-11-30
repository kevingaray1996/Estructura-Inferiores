import { COLORES } from '../../theme'
import { textoGestion } from '../../appearance/gestion'
import { fechaCorta } from '../../utils/formatoFecha'
import { NIVELES_BIENESTAR, NIVELES_CARGA } from '../../utils/resumenSalud'

// Resumen de salud de la jugadora, arriba de su ficha médica. Solo muestra; los datos los arma utils/resumenSalud.js.
const num = (n, d = 1) => String(Number(n).toFixed(d)).replace('.', ',')
const COLOR_NIVEL = { bien: COLORES.exito, normal: COLORES.exito, atencion: COLORES.acento, subiendo: COLORES.acento, alerta: COLORES.peligro, alta: COLORES.peligro, baja: COLORES.acento, sin_datos: COLORES.borde }

function Bloque({ titulo, color, children }) {
  return (
    <div className="p-3.5 rounded-xl" style={{ backgroundColor: COLORES.fondoTarjeta, border: `1px solid ${COLORES.borde}`, borderLeft: `4px solid ${color}` }}>
      <p className="text-xs uppercase tracking-wide mb-1.5" style={{ color: COLORES.textoMuted }}>{titulo}</p>
      {children}
    </div>
  )
}

export default function ResumenSalud({ resumen }) {
  if (!resumen) return null
  const { situacion: s, cuerpo: c, bienestar: b, carga, antecedentes: a } = resumen
  const chico = { color: COLORES.textoSecundario }
  return (
    <section className="mb-6" aria-label="Resumen de salud">
      <p className="text-xs uppercase tracking-wide mb-2" style={{ color: COLORES.textoMuted }}>Resumen de salud</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Bloque titulo="Situación de hoy" color={s.puedeJugar ? (s.activas.length ? COLORES.acento : COLORES.exito) : COLORES.peligro}>
          <p className="text-sm font-semibold" style={{ color: COLORES.texto }}>
            {s.puedeJugar ? (s.activas.length ? 'Puede jugar, con seguimiento' : 'Sin situaciones abiertas') : 'No puede entrenar ni jugar'}
          </p>
          {s.activas.map((x) => (
            <p key={x.id} className="text-xs mt-1" style={chico}>
              <strong style={{ color: COLORES.texto }}>{x.donde}</strong>{x.vuelta ? `: ${x.vuelta}` : x.fase ? `: ${x.fase}` : ''}
            </p>
          ))}
          {s.vueltaEstimada && <p className="text-xs mt-1 font-medium" style={{ color: s.vueltaVencida ? COLORES.peligro : textoGestion(COLORES.acento) }}>
            Vuelta estimada: {fechaCorta(s.vueltaEstimada) || s.vueltaEstimada}{s.vueltaVencida ? ' (vencida)' : ''}
          </p>}
        </Bloque>

        <Bloque titulo="Cuerpo (Nutrición)" color={c.bajaImportante ? COLORES.peligro : c.peso != null ? COLORES.exito : COLORES.borde}>
          {c.peso == null && c.altura == null ? <p className="text-sm" style={chico}>Sin datos de Nutrición.</p> : (
            <>
              <p className="text-sm font-semibold" style={{ color: COLORES.texto }}>
                {c.peso != null ? `${num(c.peso)} kg` : ''}{c.peso != null && c.altura != null ? ' · ' : ''}{c.altura != null ? `${num(c.altura, 0)} cm` : ''}
              </p>
              {c.cambioKg != null && <p className="text-xs mt-1" style={chico}>
                En los últimos 2 meses: {c.cambioKg > 0 ? '+' : ''}{num(c.cambioKg)} kg{c.bajaImportante ? ' · baja importante' : ''}
              </p>}
              {c.fechaPeso && <p className="text-xs mt-1" style={chico}>Último peso: {fechaCorta(c.fechaPeso) || c.fechaPeso}</p>}
            </>
          )}
        </Bloque>

        <Bloque titulo="Bienestar (2 semanas)" color={COLOR_NIVEL[b.nivel]}>
          <p className="text-sm font-semibold" style={{ color: COLORES.texto }}>{NIVELES_BIENESTAR[b.nivel]}</p>
          {b.nivel === 'sin_datos' ? <p className="text-xs mt-1" style={chico}>No completó Bienestar en este período.</p> : (
            <p className="text-xs mt-1" style={chico}>
              Sueño {b.sueno != null ? num(b.sueno) : '–'} · Fatiga {b.fatiga != null ? num(b.fatiga) : '–'} · Dolor muscular {b.dolor != null ? num(b.dolor) : '–'}
              <br />Promedios de 1 (mejor) a 5 (peor), en {b.dias} {b.dias === 1 ? 'día' : 'días'}.
            </p>
          )}
        </Bloque>

        <Bloque titulo="Carga reciente" color={COLOR_NIVEL[carga.nivel]}>
          <p className="text-sm font-semibold" style={{ color: COLORES.texto }}>{NIVELES_CARGA[carga.nivel]}</p>
          {carga.acwr != null && <p className="text-xs mt-1" style={chico}>{num(carga.acwr, 2)} veces la carga habitual (lo esperable: 0,8 a 1,3).</p>}
        </Bloque>

        <div className="sm:col-span-2">
          <Bloque titulo="Antecedentes (últimos 12 meses)" color={a.repetidas.length ? COLORES.acento : COLORES.borde}>
            <p className="text-sm" style={{ color: COLORES.texto }}>
              <strong>{a.lesiones}</strong> {a.lesiones === 1 ? 'lesión' : 'lesiones'} · <strong>{a.molestias}</strong> {a.molestias === 1 ? 'molestia' : 'molestias'} · <strong>{a.diasSinJugar}</strong> {a.diasSinJugar === 1 ? 'día' : 'días'} sin jugar
            </p>
            {a.repetidas.length > 0 && <p className="text-xs mt-1" style={{ color: textoGestion(COLORES.acento) }}>
              Se repite: {a.repetidas.map((r) => `${r.texto} (${r.cantidad} veces)`).join(', ')}
            </p>}
          </Bloque>
        </div>
      </div>
    </section>
  )
}
