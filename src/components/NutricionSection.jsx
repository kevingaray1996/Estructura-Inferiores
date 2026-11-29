import { BOTON_GESTION, textoGestion } from '../appearance/gestion'
import { COLORES } from '../theme'
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import CategoriaFiltro from './CategoriaFiltro'
import { obtenerFechaHoy } from '../utils/fecha'
import { fechaLarga } from '../utils/formatoFecha'
import { fechaLegible } from '../utils/analisis/formato'
import { puedeVerMedicos } from '../utils/mapaCorporal'

// Botones de texto (Editar / Borrar) con tamaño cómodo para tocar con el dedo.
const botonChico = { minHeight: 40, minWidth: 64, backgroundColor: COLORES.fondoPagina, border: `1px solid ${COLORES.borde}` }

function iniciales(nombre, apellido) {
  return `${nombre?.[0] || ''}${apellido?.[0] || ''}`.toUpperCase()
}

function formatearFechaCorta(fecha) {
  if (!fecha) return ''
  const partes = fecha.split('-')
  if (partes.length !== 3) return fecha
  return `${partes[2]}/${partes[1]}`
}

function MiniBarras({ datos, color }) {
  const valores = datos.map((d) => d.valor || 0)
  const min = Math.min(...valores)
  const max = Math.max(...valores, 1)
  const rango = max - min || 1
  const ancho = 30
  const gap = 8
  const alto = 60
  const svgAncho = datos.length * (ancho + gap)

  return (
    <svg viewBox={`0 0 ${svgAncho} ${alto + 28}`} width={svgAncho} height={alto + 28}>
      {datos.map((d, i) => {
        const h = 8 + ((d.valor - min) / rango) * (alto - 8)
        const x = i * (ancho + gap)
        return (
          <g key={i}>
            <rect x={x} y={alto - h} width={ancho} height={h} rx={3} fill={color} opacity={0.85} />
            <text x={x + ancho / 2} y={alto + 12} fontSize="8" fill={COLORES.textoMuted} textAnchor="middle">
              {d.etiqueta}
            </text>
            <text x={x + ancho / 2} y={alto + 23} fontSize="9" fontWeight="600" fill={color} textAnchor="middle">
              {d.valor}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function NutricionContenido({ perfil, jugadorInicialId, onConsumirJugadorInicial }) {
  // Preparación Física solo puede leer (RLS de fichas_nutricion).
  const puedeEditar = ['coordinacion', 'medico'].includes(perfil?.rol)
  const [error, setError] = useState('')
  const [linkInforme, setLinkInforme] = useState('')
  const [jugadores, setJugadores] = useState([])
  const [idsConAlerta, setIdsConAlerta] = useState(new Set())
  const [categoriaId, setCategoriaId] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [jugadorSeleccionado, setJugadorSeleccionado] = useState(null)
  const [fichas, setFichas] = useState([])
  const [mostrarForm, setMostrarForm] = useState(false)
  const [fichaEditando, setFichaEditando] = useState(null)
  const [fecha, setFecha] = useState('')
  const [peso, setPeso] = useState('')
  const [altura, setAltura] = useState('')
  const [alertaPeso, setAlertaPeso] = useState(false)
  const [descripcion, setDescripcion] = useState('')
  const [guardando, setGuardando] = useState(false)

  const cargarFichas = useCallback(async (jugadorId) => {
    const { data, error: fallo } = await supabase
      .from('fichas_nutricion')
      .select('*')
      .eq('jugador_id', jugadorId)
      .order('fecha', { ascending: false })
    if (fallo) { setError('No se pudo consultar el historial. Volvé a abrir la ficha.'); return }
    setFichas(data || [])

    const tieneAlertaVigente = !!data?.[0]?.alerta_peso
    setIdsConAlerta((prev) => {
      const next = new Set(prev)
      if (tieneAlertaVigente) next.add(jugadorId)
      else next.delete(jugadorId)
      return next
    })
  }, [])

  const abrirJugador = useCallback(
    (j) => {
      setJugadorSeleccionado(j)
      setFichas([])
      setError('')
      setMostrarForm(false)
      setFichaEditando(null)
      cargarFichas(j.id)
    },
    [cargarFichas]
  )

  useEffect(() => {
    async function cargar() {
      const { data, error: falloJugadoras } = await supabase
        .from('jugadores')
        .select('*, categorias(nombre)')
        .order('apellido')
      setJugadores(data || [])

      const { data: registros, error: falloRegistros } = await supabase
        .from('fichas_nutricion')
        .select('jugador_id, alerta_peso, fecha')
        .order('fecha', { ascending: false })
      const ultimaAlerta = new Set()
      const yaVisto = new Set()
      for (const r of registros || []) {
        if (yaVisto.has(r.jugador_id)) continue
        yaVisto.add(r.jugador_id)
        if (r.alerta_peso) ultimaAlerta.add(r.jugador_id)
      }
      setIdsConAlerta(ultimaAlerta)
      if (falloJugadoras || falloRegistros) setError('No se pudieron cargar los datos de Nutrición. Revisá la conexión y volvé a ingresar.')

      if (jugadorInicialId) {
        const encontrado = data?.find((j) => j.id === jugadorInicialId)
        if (encontrado) abrirJugador(encontrado)
        onConsumirJugadorInicial()
      }
    }
    cargar()
  }, [jugadorInicialId, abrirJugador, onConsumirJugadorInicial])

  function abrirNuevoRegistro() {
    setFichaEditando(null)
    setError('')
    setLinkInforme('')
    setFecha(obtenerFechaHoy())
    setPeso('')
    setAltura('')
    setAlertaPeso(false)
    setDescripcion('')
    setMostrarForm(true)
  }

  function abrirEditarRegistro(f) {
    setFichaEditando(f)
    setError('')
    setLinkInforme(f.link_informe || '')
    setFecha(f.fecha || '')
    setPeso(f.peso ?? '')
    setAltura(f.altura ?? '')
    setAlertaPeso(!!f.alerta_peso)
    setDescripcion(f.descripcion || '')
    setMostrarForm(true)
  }

  function cancelarForm() {
    setMostrarForm(false)
    setFichaEditando(null)
  }

  async function handleGuardar() {
    if (guardando) return
    if (!fecha) { setError('Indicá la fecha.'); return }
    const numero = (v) => (v !== '' && v != null ? parseFloat(String(v).replace(',', '.')) : null)
    const pesoNum = numero(peso), alturaNum = numero(altura)
    if (pesoNum != null && !(pesoNum > 20 && pesoNum < 200)) { setError('Revisá el peso: tiene que estar en kilos (por ejemplo, 58,5).'); return }
    if (alturaNum != null && !(alturaNum > 100 && alturaNum < 230)) { setError('Revisá la altura: tiene que estar en centímetros (por ejemplo, 165).'); return }
    setError('')
    setGuardando(true)

    const datos = {
      fecha,
      peso: pesoNum,
      altura: alturaNum,
      alerta_peso: alertaPeso,
      descripcion,
      link_informe: linkInforme.trim() || null,
    }

    const { data, error: fallo } = fichaEditando
      ? await supabase.from('fichas_nutricion').update(datos).eq('id', fichaEditando.id).select('id')
      : await supabase.from('fichas_nutricion').insert({ jugador_id: jugadorSeleccionado.id, ...datos }).select('id')
    setGuardando(false)
    // Si falla, se conserva el formulario para no perder lo cargado.
    if (fallo || !data?.length) {
      setError(fallo && fallo.code !== '42501' ? 'No se pudo guardar. Revisá la conexión y volvé a intentarlo.' : 'No se pudo guardar: tu usuario no tiene permiso para cargar en Nutrición.')
      return
    }

    setMostrarForm(false)
    setFichaEditando(null)
    cargarFichas(jugadorSeleccionado.id)
  }

  async function handleEliminarFicha(fichaId) {
    const f = fichas.find((x) => x.id === fichaId)
    const quien = jugadorSeleccionado ? ` de ${jugadorSeleccionado.apellido}, ${jugadorSeleccionado.nombre}` : ''
    const confirmar = window.confirm(`¿Eliminar el registro nutricional${f?.fecha ? ` del ${fechaLegible(f.fecha)}` : ''}${quien}? No se puede deshacer.`)
    if (!confirmar) return
    setError('')
    const { data, error: fallo } = await supabase.from('fichas_nutricion').delete().eq('id', fichaId).select('id')
    if (fallo || !data?.length) setError(fallo && fallo.code !== '42501' ? 'No se pudo borrar. Revisá la conexión y volvé a intentarlo.' : 'No se pudo borrar: tu usuario no tiene permiso o el registro ya no existe.')
    cargarFichas(jugadorSeleccionado.id)
  }

  const filtrados = jugadores.filter((j) => {
    const coincideCategoria = !categoriaId || j.categoria_id === categoriaId
    const nombreCompleto = `${j.nombre} ${j.apellido}`.toLowerCase()
    const coincideBusqueda = !busqueda || nombreCompleto.includes(busqueda.toLowerCase())
    return coincideCategoria && coincideBusqueda
  })

  const conAlerta = filtrados.filter((j) => idsConAlerta.has(j.id))
  const sinAlerta = filtrados.filter((j) => !idsConAlerta.has(j.id))

  const fichasOrdenadas = [...fichas].sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''))
  const datosPesoChart = fichasOrdenadas
    .filter((f) => f.peso !== null && f.peso !== undefined)
    .slice(-8)
    .map((f) => ({ valor: f.peso, etiqueta: formatearFechaCorta(f.fecha) }))
  const datosAlturaChart = fichasOrdenadas
    .filter((f) => f.altura !== null && f.altura !== undefined)
    .slice(-8)
    .map((f) => ({ valor: f.altura, etiqueta: formatearFechaCorta(f.fecha) }))

  const inputStyle = {
    backgroundColor: COLORES.fondoTarjeta,
    border: `1px solid ${COLORES.borde}`,
    color: COLORES.texto,
  }

  if (jugadorSeleccionado) {
    return (
      <div className="p-6 md:p-10">
        <div className="club-ancho">
          {error && <p role="alert" className="p-3 mb-4 rounded-xl" style={{ color: COLORES.peligro, background: COLORES.fondoTarjeta }}>{error}</p>}
          <button
            onClick={() => { setJugadorSeleccionado(null); setError('') }}
            className="text-sm mb-6 flex items-center gap-1 hover:opacity-70 transition-opacity"
            style={{ color: COLORES.textoSecundario }}
          >
            ← Volver
          </button>

          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <div className="flex items-center gap-3">
              <p className="text-3xl">🥗</p>
              <h1
                className="text-2xl"
                style={{ fontFamily: 'var(--fuente-titulo)', fontStyle: 'italic', fontWeight: 900, textTransform: 'uppercase', color: COLORES.texto }}
              >
                {jugadorSeleccionado.apellido}, {jugadorSeleccionado.nombre}
              </h1>
            </div>
            {puedeEditar && <button
              onClick={mostrarForm ? cancelarForm : abrirNuevoRegistro}
              className="text-sm font-medium px-4 py-2 rounded-xl transition-opacity hover:opacity-80 shrink-0"
              style={BOTON_GESTION}
            >
              {mostrarForm ? 'Cancelar' : '+ Agregar registro'}
            </button>}
          </div>

          {!puedeEditar && <p className="text-xs mb-4" style={{ color: COLORES.textoSecundario }}>Solo lectura: los registros de Nutrición los cargan Coordinación y el cuerpo médico.</p>}
          {mostrarForm && puedeEditar && (
            <div className="space-y-3 mb-6 p-4 rounded-xl" style={{ backgroundColor: COLORES.fondoTarjeta, borderTop: `3px solid ${COLORES.acento}`, borderLeft: `1px solid ${COLORES.borde}`, borderRight: `1px solid ${COLORES.borde}`, borderBottom: `1px solid ${COLORES.borde}` }}>
              {fichaEditando && (
                <p className="text-xs" style={{ color: COLORES.textoSecundario }}>
                  Editando registro del {fechaLarga(fichaEditando.fecha)}
                </p>
              )}
              <label className="block text-sm" style={{ color: COLORES.texto }}>Fecha<input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="w-full p-2.5 rounded-xl ui-control outline-none text-sm"
                style={inputStyle}
              /></label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] uppercase" style={{ color: COLORES.textoMuted }}>Peso (kg)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    aria-label="Peso (kg)"
                    step="0.1"
                    value={peso}
                    onChange={(e) => setPeso(e.target.value)}
                    className="w-full p-2.5 rounded-xl ui-control outline-none text-sm"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase" style={{ color: COLORES.textoMuted }}>Altura (cm)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    aria-label="Altura (cm)"
                    step="0.1"
                    value={altura}
                    onChange={(e) => setAltura(e.target.value)}
                    className="w-full p-2.5 rounded-xl ui-control outline-none text-sm"
                    style={inputStyle}
                  />
                </div>
              </div>
              <textarea
                placeholder="Observaciones (dieta, plan nutricional, etc.)"
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                rows={3}
                className="w-full p-2.5 rounded-xl ui-control outline-none text-sm resize-none"
                style={inputStyle}
              />
              <label className="flex items-center gap-2 text-sm cursor-pointer" style={{ color: COLORES.texto }}>
                <input
                  type="checkbox"
                  checked={alertaPeso}
                  onChange={(e) => setAlertaPeso(e.target.checked)}
                />
                Alerta de peso (fuera de rango esperado)
              </label>
              <input
                type="text"
                placeholder="Link del informe (Drive, PDF, etc.)"
                aria-label="Link del informe"
                value={linkInforme}
                onChange={(e) => setLinkInforme(e.target.value)}
                className="w-full p-2.5 rounded-xl ui-control outline-none text-sm"
                style={inputStyle}
              />
              <button
                onClick={handleGuardar}
                disabled={guardando}
                className="w-full p-2.5 rounded-xl font-medium text-sm transition-opacity hover:opacity-80 disabled:opacity-50"
                style={BOTON_GESTION}
              >
                {guardando ? 'Guardando...' : fichaEditando ? 'Guardar cambios' : 'Guardar registro'}
              </button>
            </div>
          )}

          {(datosPesoChart.length >= 2 || datosAlturaChart.length >= 2) && (
            <div className="p-4 rounded-xl mb-6" style={{ backgroundColor: COLORES.fondoTarjeta, borderTop: `3px solid ${COLORES.acento}`, borderLeft: `1px solid ${COLORES.borde}`, borderRight: `1px solid ${COLORES.borde}`, borderBottom: `1px solid ${COLORES.borde}` }}>
              <p className="text-xs uppercase tracking-wide mb-3" style={{ color: COLORES.textoMuted }}>
                📈 Evolución
              </p>
              <div className="flex flex-wrap gap-6">
                {datosPesoChart.length >= 2 && (
                  <div>
                    <p className="text-[10px] uppercase mb-1.5" style={{ color: textoGestion(COLORES.acento) }}>Peso (kg)</p>
                    <MiniBarras datos={datosPesoChart} color={COLORES.acento} />
                  </div>
                )}
                {datosAlturaChart.length >= 2 && (
                  <div>
                    <p className="text-[10px] uppercase mb-1.5" style={{ color: COLORES.texto }}>Altura (cm)</p>
                    <MiniBarras datos={datosAlturaChart} color={COLORES.texto} />
                  </div>
                )}
              </div>
            </div>
          )}

          <p className="text-xs uppercase tracking-wide mb-3" style={{ color: COLORES.textoMuted }}>
            Historial nutricional
          </p>

          <div className="space-y-2">
            {fichas.map((f) => (
              <div key={f.id} className="p-3.5 rounded-xl" style={{ backgroundColor: COLORES.fondoTarjeta, borderTop: `3px solid ${COLORES.acento}`, borderLeft: `1px solid ${COLORES.borde}`, borderRight: `1px solid ${COLORES.borde}`, borderBottom: `1px solid ${COLORES.borde}` }}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <p className="text-xs font-mono" style={{ color: COLORES.textoSecundario }}>{fechaLarga(f.fecha)}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {(f.peso || f.altura) && (
                      <span
                        className="text-xs font-mono px-2 py-0.5 rounded-full"
                        style={{ backgroundColor: COLORES.fondoPagina, color: COLORES.textoSecundario }}
                      >
                        {f.peso ? `${f.peso}kg` : ''}{f.peso && f.altura ? ' · ' : ''}{f.altura ? `${f.altura}cm` : ''}
                      </span>
                    )}
                    {f.alerta_peso && (
                      <span
                        className="text-xs font-mono px-2 py-0.5 rounded-full"
                        style={{ backgroundColor: COLORES.fondoPagina, color: COLORES.peligro }}
                      >
                        ⚠ Alerta
                      </span>
                    )}
                    {puedeEditar && <>
                    <button
                      onClick={() => abrirEditarRegistro(f)}
                      aria-label={`Editar registro del ${fechaLarga(f.fecha)}`}
                      className="text-xs font-medium px-3 rounded-xl hover:opacity-80"
                      style={{ ...botonChico, color: COLORES.texto }}
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => handleEliminarFicha(f.id)}
                      aria-label={`Borrar registro del ${fechaLarga(f.fecha)}`}
                      className="text-xs font-medium px-3 rounded-xl hover:opacity-80"
                      style={{ ...botonChico, color: COLORES.peligro }}
                    >
                      Borrar
                    </button>
                    </>}
                  </div>
                </div>
                {f.descripcion && (
                  <p className="text-sm" style={{ color: COLORES.texto }}>{f.descripcion}</p>
                )}
                {f.link_informe && (
                  <a href={f.link_informe} target="_blank" rel="noreferrer" className="text-xs mt-1 inline-block underline" style={{ color: COLORES.textoSecundario }}>
                    📎 Ver informe
                  </a>
                )}
              </div>
            ))}
            {fichas.length === 0 && (
              <p className="text-sm" style={{ color: COLORES.textoMuted }}>Sin registros nutricionales todavía.</p>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 md:p-10">
      <div className="club-ancho">
        {error && <p role="alert" className="mb-4" style={{ color: COLORES.peligro }}>{error}</p>}
        <h1
          className="text-3xl md:text-4xl mb-6 flex items-center gap-3"
          style={{ fontFamily: 'var(--fuente-titulo)', fontStyle: 'italic', fontWeight: 900, textTransform: 'uppercase', color: COLORES.texto }}
        >
          <span>🥗</span> Nutrición
        </h1>

        <CategoriaFiltro
          categoriaId={categoriaId}
          onCategoriaChange={setCategoriaId}
          busqueda={busqueda}
          onBusquedaChange={setBusqueda}
        />

        {[
          { titulo: 'Alerta de peso', icono: '🔴', color: COLORES.peligro, lista: conAlerta },
          { titulo: null, icono: null, color: COLORES.borde, lista: sinAlerta },
        ].map(
          (grupo) =>
            grupo.lista.length > 0 && (
              <div key={grupo.titulo || 'resto'} className="mb-6">
                {grupo.titulo && (
                  <p className="text-xs uppercase tracking-wide mb-2" style={{ color: textoGestion(grupo.color) }}>
                    {grupo.icono} {grupo.titulo} ({grupo.lista.length})
                  </p>
                )}
                <div className="space-y-2">
                  {grupo.lista.map((j) => (
                    <div
                      key={j.id}
                      onClick={() => abrirJugador(j)}
                      className="flex items-center gap-3 p-3.5 rounded-xl cursor-pointer hover:-translate-y-0.5 transition-all duration-200"
                      style={{ backgroundColor: COLORES.fondoTarjeta, border: `1px solid ${grupo.color}` }}
                    >
                      {j.foto_url ? (
                        <img
                          src={j.foto_url}
                          alt={`${j.apellido}, ${j.nombre}`}
                          className="w-9 h-9 rounded-full object-cover shrink-0"
                          style={{ border: `2px solid ${grupo.color}` }}
                        />
                      ) : (
                        <div
                          className="flex items-center justify-center w-9 h-9 rounded-full shrink-0 text-xs font-bold"
                          style={{ backgroundColor: COLORES.fondoPagina, border: `2px solid ${grupo.color}`, color: grupo.titulo ? grupo.color : COLORES.textoSecundario, fontFamily: 'var(--fuente-titulo)', fontStyle: 'italic', fontWeight: 900, textTransform: 'uppercase' }}
                        >
                          {iniciales(j.nombre, j.apellido)}
                        </div>
                      )}
                      <p className="flex-1 text-sm" style={{ color: COLORES.texto }}>
                        {j.apellido}, {j.nombre}
                      </p>
                      <span className="text-xs font-mono px-2 py-1 rounded-full shrink-0" style={{ backgroundColor: COLORES.fondoPagina, color: COLORES.textoSecundario }}>
                        {j.categorias?.nombre}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )
        )}

        {filtrados.length === 0 && (
          <p className="text-sm" style={{ color: COLORES.textoMuted }}>No se encontraron jugadoras con ese filtro.</p>
        )}
      </div>
    </div>
  )
}

export default function NutricionSection(props) {
  if (!puedeVerMedicos(props.perfil)) return <div className="p-6" style={{ color: COLORES.texto }}><h1>Nutrición</h1><p>No tenés acceso a los datos de Nutrición.</p></div>
  return <NutricionContenido {...props} />
}


