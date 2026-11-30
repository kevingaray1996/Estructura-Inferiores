// Consulta rápida: orienta sobre una molestia SIN guardar nada en la ficha (para no generar un historial clínico
// falso). La abre Médicos (vista general o ficha de una jugadora). Reglas y textos: utils/sugerenciasSalud.js.
// Solo si quien consulta lo decide, «Registrar como molestia» abre el formulario del mapa ya completo.
import { useState } from 'react'
import { COLORES } from '../theme'
import MapaCorporal from './MapaCorporal'
import { LADOS_CORPORALES, nombreZona } from '../utils/mapaCorporal'
import { AVISO_SUGERENCIAS, PREGUNTAS_CONSULTA, evaluarConsulta } from '../utils/sugerenciasSalud'

const vacia = { zona: '', lado: '', inicio: '', tipo: '', cuando: [], signos: [], dias: '', intensidad: 3 }

function Opciones({ clave, valor, onCambiar }) {
  const p = PREGUNTAS_CONSULTA[clave]
  const elegida = (id) => (p.multiple ? valor.includes(id) : valor === id)
  const tocar = (id) => onCambiar(p.multiple ? (valor.includes(id) ? valor.filter((x) => x !== id) : [...valor, id]) : valor === id ? '' : id)
  return (
    <fieldset className="mb-4">
      <legend className="text-sm font-semibold mb-2" style={{ color: COLORES.texto }}>{p.titulo}{p.multiple ? ' (podés marcar varias)' : ''}</legend>
      <div className="flex flex-wrap gap-2">
        {Object.entries(p.opciones).map(([id, texto]) => (
          <button key={id} type="button" aria-pressed={elegida(id)} onClick={() => tocar(id)}
            className="text-sm px-3 py-2 rounded-xl text-left" style={{ minHeight: 40, border: `1px solid ${elegida(id) ? COLORES.acento : COLORES.borde}`,
              background: elegida(id) ? COLORES.acento : COLORES.fondoPagina, color: elegida(id) ? 'var(--ui-texto-sobre-acento)' : COLORES.texto }}>
            {texto}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function Bloque({ titulo, color, items }) {
  if (!items.length) return null
  return (
    <div className="p-3 rounded-xl mb-3" style={{ background: COLORES.fondoPagina, borderLeft: `4px solid ${color}` }}>
      <p className="text-sm font-semibold mb-1" style={{ color: COLORES.texto }}>{titulo}</p>
      <ul className="list-disc pl-5 space-y-1 text-sm" style={{ color: COLORES.texto }}>{items.map((t) => <li key={t}>{t}</li>)}</ul>
    </div>
  )
}

// jugadora (opcional): { nombre, apellido }. historial: sus fichas (para avisar si la zona ya tiene registros y pintar el mapa).
// onRegistrar(respuestas) (opcional): abre el formulario del mapa con la zona y la descripción.
export default function ConsultaRapida({ jugadora = null, historial = [], onRegistrar, onCerrar }) {
  const [r, setR] = useState(vacia)
  const [verResultado, setVerResultado] = useState(false)
  const cambiar = (clave) => (v) => { setR((x) => ({ ...x, [clave]: v })); setVerResultado(false) }
  const listo = r.zona && r.inicio && r.tipo
  const resultado = listo ? evaluarConsulta(r, historial) : null
  const caja = { backgroundColor: COLORES.fondoTarjeta, border: `1px solid ${COLORES.borde}`, borderTop: `3px solid ${COLORES.acento}` }

  return (
    <section className="p-4 rounded-xl mb-6" style={caja} aria-label="Consulta rápida">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
        <div>
          <h2 className="font-semibold text-lg" style={{ color: COLORES.texto }}>Consulta rápida{jugadora ? ` · ${jugadora.apellido}, ${jugadora.nombre}` : ''}</h2>
          <p className="text-xs" style={{ color: COLORES.textoSecundario }}>No se guarda nada. Sirve para orientarte sobre una molestia sin cargarla en la ficha.</p>
        </div>
        <button type="button" onClick={onCerrar} className="text-sm font-medium px-4 rounded-xl" style={{ minHeight: 40, border: `1px solid ${COLORES.borde}`, color: COLORES.texto, background: COLORES.fondoPagina }}>Cerrar</button>
      </div>

      <p className="text-sm font-semibold mt-3 mb-1" style={{ color: COLORES.texto }}>¿Dónde le duele? Tocá la zona.</p>
      <MapaCorporal fichas={historial} seleccion={r.zona ? { zona: r.zona, lado: r.lado } : null}
        onSeleccionar={(z) => { setR((x) => ({ ...x, zona: z.zona, lado: z.lado })); setVerResultado(false) }} />
      {r.zona && <p className="text-sm mb-4" style={{ color: COLORES.texto }}><strong>{nombreZona(r.zona)}</strong> · {LADOS_CORPORALES[r.lado]}</p>}

      <Opciones clave="inicio" valor={r.inicio} onCambiar={cambiar('inicio')} />
      <Opciones clave="tipo" valor={r.tipo} onCambiar={cambiar('tipo')} />
      <Opciones clave="cuando" valor={r.cuando} onCambiar={cambiar('cuando')} />
      <Opciones clave="signos" valor={r.signos} onCambiar={cambiar('signos')} />
      <div className="grid sm:grid-cols-2 gap-3 mb-4">
        <label className="block text-sm" style={{ color: COLORES.texto }}>¿Hace cuántos días?
          <input type="number" min="0" max="365" inputMode="numeric" value={r.dias} onChange={(e) => cambiar('dias')(e.target.value)}
            className="w-full p-2.5 rounded-xl ui-control outline-none text-sm" style={{ backgroundColor: COLORES.fondoPagina, border: `1px solid ${COLORES.borde}`, color: COLORES.texto }} />
        </label>
        <label className="block text-sm" style={{ color: COLORES.texto }}>¿Cuánto le duele? <strong>{r.intensidad} / 10</strong>
          <input type="range" min="1" max="10" value={r.intensidad} onChange={(e) => cambiar('intensidad')(Number(e.target.value))} className="w-full mt-2" style={{ accentColor: COLORES.acento, minHeight: 32 }} />
        </label>
      </div>

      <button type="button" disabled={!listo} onClick={() => setVerResultado(true)} className="w-full p-2.5 rounded-xl font-medium text-sm disabled:opacity-50"
        style={{ minHeight: 44, background: COLORES.acento, color: 'var(--ui-texto-sobre-acento)' }}>
        {listo ? 'Ver orientación' : 'Elegí la zona, cómo empezó y cómo es el dolor'}
      </button>

      {verResultado && resultado && (
        <div className="mt-4" role="status">
          <Bloque titulo="🔴 Señales de alarma" color={COLORES.peligro} items={resultado.alarma} />
          <Bloque titulo="🟡 Qué puede estar pasando (en general, sin diagnóstico)" color={COLORES.acento} items={resultado.orientacion} />
          <Bloque titulo="🟢 Qué hacer mientras tanto" color={COLORES.exito} items={resultado.mientras} />
          {resultado.fuentes.length > 0 && (
            <details className="text-xs mb-3" style={{ color: COLORES.textoSecundario }}>
              <summary className="cursor-pointer" style={{ minHeight: 32 }}>Fundamento y fuentes</summary>
              <ul className="list-disc pl-5 mt-1 space-y-1">{resultado.fuentes.map((f) => <li key={f}>{f}</li>)}</ul>
            </details>
          )}
          <p className="text-xs mb-3" style={{ color: COLORES.textoSecundario }}>{AVISO_SUGERENCIAS}</p>
          {onRegistrar && (
            <button type="button" onClick={() => onRegistrar(r)} className="w-full p-2.5 rounded-xl font-medium text-sm"
              style={{ minHeight: 44, border: `1px solid ${COLORES.acento}`, color: COLORES.texto, background: COLORES.fondoPagina }}>
              Registrar como molestia en la ficha
            </button>
          )}
        </div>
      )}
    </section>
  )
}
