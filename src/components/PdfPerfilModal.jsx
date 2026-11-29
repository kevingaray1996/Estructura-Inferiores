import { PLANTEL as P } from '../appearance/plantel'
import { useState } from 'react'
import { generarPerfilPDF } from '../utils/herramientasDiferidas'

const OPCIONES = [
  { clave: 'generales', label: 'Datos generales' },
  { clave: 'estadisticas', label: 'Estadísticas de partidos' },
  { clave: 'medico', label: 'Historial médico' },
  { clave: 'nutricion', label: 'Nutrición' },
  { clave: 'psicologia', label: 'Psicología' },
  { clave: 'cmj', label: 'Evolución de CMJ' },
  { clave: 'wellness', label: 'Wellness (últimos 30 días)' },
  { clave: 'fisico', label: 'Físico (GPS)' },
  { clave: 'asistencia', label: 'Asistencia' },
  { clave: 'trayectoria', label: 'Trayectoria entre categorías' },
]
const SALUD = ['medico', 'nutricion', 'psicologia']
const VERSIONES = [
  { valor: 'deportiva', label: 'Deportiva', detalle: 'Para compartir. Sin datos de salud.' },
  { valor: 'completa', label: 'Completa', detalle: 'Uso interno. Suma salud y dice «Confidencial».' },
]

function PdfPerfilModal({
  jugador,
  dorsal,
  totales,
  fichasMedicas,
  fichasNutricion,
  fichasPsicologicas,
  historialCategorias,
  resumenAsistencia,
  totalAsistenciaMarcada,
  sesionesFisicas,
  cmjHistorial,
  resumenBienestarMensual,
  asistenciaReciente,
  onCerrar,
}) {
  const [secciones, setSecciones] = useState(
    OPCIONES.reduce((acc, o) => ({ ...acc, [o.clave]: true }), {})
  )
  // Deportiva: se puede compartir, nunca lleva salud. Completa: interna, con «CONFIDENCIAL» en cada página.
  const [version, setVersion] = useState('deportiva')
  const [generando, setGenerando] = useState(false)

  function toggle(clave) {
    setSecciones((prev) => ({ ...prev, [clave]: !prev[clave] }))
  }

  async function handleGenerar() {
    setGenerando(true)
    try {
      await generarPerfilPDF(
        {
          version,
          jugador,
          dorsal,
          totales,
          fichasMedicas,
          fichasNutricion,
          fichasPsicologicas,
          historialCategorias,
          resumenAsistencia,
          totalAsistenciaMarcada,
          sesionesFisicas,
          cmjHistorial,
          resumenBienestarMensual,
          asistenciaReciente,
        },
        secciones
      )
      onCerrar()
    } finally {
      setGenerando(false)
    }
  }

  const esSalud = (clave) => SALUD.includes(clave)
  const algunaSeleccionada = OPCIONES.some((o) => secciones[o.clave] && (version === 'completa' || !esSalud(o.clave)))

  return (
    <div
      className="fixed inset-0 flex items-center justify-center p-6 z-50"
      style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
      onClick={onCerrar}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm p-6 rounded-2xl"
        style={{ backgroundColor: "var(--ui-compartido-superficie)", border: "1px solid var(--ui-compartido-borde)" }}
      >
        <h2 className="text-lg font-medium mb-1" style={{ color: "var(--ui-compartido-texto)" }}>
          Descargar PDF
        </h2>
        <p className="text-xs mb-4" style={{ color: "var(--ui-compartido-secundario)" }}>
          {jugador.apellido}, {jugador.nombre} — elegí qué incluir
        </p>
        <fieldset className="mb-4">
          <legend className="text-xs mb-2" style={{ color: "var(--ui-compartido-secundario)" }}>Versión</legend>
          <div className="grid grid-cols-2 gap-2">
            {VERSIONES.map((v) => (
              <label
                key={v.valor}
                className="flex flex-col gap-0.5 text-sm cursor-pointer p-2.5 rounded-xl"
                style={{
                  color: "var(--ui-compartido-texto)",
                  border: `1px solid ${version === v.valor ? P.primario : "var(--ui-compartido-borde)"}`,
                }}
              >
                <span className="flex items-center gap-2">
                  <input type="radio" name="version-pdf" value={v.valor} checked={version === v.valor} onChange={() => setVersion(v.valor)} />
                  <strong>{v.label}</strong>
                </span>
                <span className="text-xs" style={{ color: "var(--ui-compartido-secundario)" }}>{v.detalle}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="space-y-2 mb-6">
          {OPCIONES.map((o) => {
            const bloqueada = version !== 'completa' && esSalud(o.clave)
            return (
              <label
                key={o.clave}
                className="flex items-center gap-2.5 text-sm cursor-pointer p-2 rounded-lg hover:opacity-90"
                style={{ color: "var(--ui-compartido-texto)", opacity: bloqueada ? 0.55 : 1 }}
              >
                <input
                  type="checkbox"
                  checked={!bloqueada && !!secciones[o.clave]}
                  disabled={bloqueada}
                  onChange={() => toggle(o.clave)}
                />
                {o.label}
                {bloqueada && <span className="text-xs" style={{ color: "var(--ui-compartido-secundario)" }}>(solo en la completa)</span>}
              </label>
            )
          })}
        </div>
        <div className="flex gap-2">
          <button
            onClick={onCerrar}
            className="flex-1 p-2.5 rounded-xl text-sm transition-opacity hover:opacity-80"
            style={{ backgroundColor: "var(--ui-compartido-fondo)", color: "var(--ui-compartido-secundario)", border: "1px solid var(--ui-compartido-borde)" }}
          >
            Cancelar
          </button>
          <button
            onClick={handleGenerar}
            disabled={generando || !algunaSeleccionada}
            className="flex-1 p-2.5 rounded-xl text-sm font-medium transition-opacity hover:opacity-80 disabled:opacity-50"
            style={{ backgroundColor: P.primario, color: P.sobrePrimario }}
          >
            {generando ? 'Generando...' : 'Descargar PDF'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default PdfPerfilModal
