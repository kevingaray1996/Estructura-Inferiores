import { COLORES as C } from '../theme'
import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { obtenerJugadoresDeCategoria } from '../utils/jugadoresCategoria'
import { obtenerCategoriaPrimeraDivision } from '../utils/categoriaPrimera'
import { ESCUDO_URL } from '../config/club'
import EncabezadoSeccion from './ui/EncabezadoSeccion'
import Chips from './ui/Chips'
import EstadoVacio from './ui/EstadoVacio'
import { mensajeError } from '../utils/mensajesError'
import { PUNTAJE_NO_EVALUADO, f1, mismo, nombreJ, recPredominante, resumenJugador } from '../utils/evaluaciones'
import { generarInformeEvaluacionPDF, generarPlantelEvaluacionesPDF } from '../utils/herramientasDiferidas'

const AMARILLO = '#F2C230'


const ROLES_EVALUAN = ['tecnico', 'coordinacion', 'preparador_fisico']
const ROLES_VEN_TODO = ['tecnico', 'coordinacion', 'preparador_fisico', 'medico']

const hoyMes = () => {
  const d = new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
}

const anioActual = () => new Date().getFullYear()

const armarNombres = (lista) => {
  const m = {}
  lista.forEach((e) => {
    if (e.evaluador_nombre) m[e.evaluador_id] = e.evaluador_nombre
  })
  return m
}

async function traerTodo(tabla) {
  let todo = []
  let desde = 0

  while (true) {
    const { data, error } = await supabase
      .from(tabla)
      .select('*')
      .order('id')
      .range(desde, desde + 999)

    if (error || !data) break

    todo = todo.concat(data)

    if (data.length < 1000) break

    desde += 1000
  }

  return todo
}

/* ------------------------------- estilos ------------------------------- */

const card = {
  background: C.fondoTarjeta,
  border: '1px solid ' + C.borde,
  borderRadius: 12,
  padding: 16,
}

const inputSt = {
  background: 'var(--evaluaciones-control-fondo)',
  color: 'var(--evaluaciones-control-texto)',
  border: '1px solid var(--evaluaciones-control-borde)',
  borderRadius: 8,
  padding: '8px 10px',
  width: '100%',
}

const btnPrim = {
  background: C.acento,
  color: 'var(--ui-texto-sobre-acento)',
  fontWeight: 700,
  borderRadius: 8,
  padding: '8px 14px',
  border: 0,
  cursor: 'pointer',
}

const btnSec = {
  background: 'transparent',
  color: C.texto,
  border: '1px solid ' + C.borde,
  borderRadius: 8,
  padding: '8px 14px',
  cursor: 'pointer',
}

const etiqueta = {
  color: C.textoSecundario,
  fontSize: 13,
  marginBottom: 4,
  display: 'block',
}

/* ------------------------------ panel de evaluación ------------------------------ */

function PanelEvaluar({ tipo, perfil, user, jugadores, criterios, evals, onGuardado }) {
  const [mes, setMes] = useState(hoyMes())
  const [anio, setAnio] = useState(anioActual())
  const [sel, setSel] = useState(null)
  const [form, setForm] = useState(null)
  const [msg, setMsg] = useState('')
  const [guardando, setGuardando] = useState(false)

  const esFinal = tipo === 'final'
  const periodo = esFinal ? 'final-' + anio : mes
  const mias = evals.filter((e) => e.evaluador_id === user.id && e.periodo === periodo)
  const hechas = mias.length

  function abrir(j) {
    const ex = mias.find((e) => mismo(e.jugador_id, j.id))

    setSel(j)
    setMsg('')

    setForm({
      puntajes: (ex && ex.puntajes) || {},
      fortalezas: (ex && ex.fortalezas) || '',
      a_mejorar: (ex && ex.a_mejorar) || '',
      comentario: (ex && ex.comentario) || '',
      recomendacion: (ex && ex.recomendacion) || '',
      proyeccion: (ex && ex.proyeccion) || '',
    })
  }

  function cambiarPeriodo(fn) {
    fn()
    setSel(null)
    setForm(null)
    setMsg('')
  }

  async function guardar() {
    const faltan = criterios.filter((c) => {
      const valor = form.puntajes[c.id]
      return valor == null || valor === ''
    })

    if (faltan.length) {
      setMsg('Falta puntuar o seleccionar «No evalúo»: ' + faltan.map((c) => c.nombre).join(', '))
      return
    }

    if (esFinal && !form.recomendacion) {
      setMsg('Elegí una recomendación para la próxima temporada')
      return
    }

    setGuardando(true)

    const fila = {
      jugador_id: sel.id,
      evaluador_id: user.id,
      evaluador_nombre: (perfil && perfil.nombre) || user.email,
      periodo,
      tipo: esFinal ? 'final' : 'periodica',
      puntajes: form.puntajes,
      fortalezas: form.fortalezas || null,
      a_mejorar: form.a_mejorar || null,
      comentario: form.comentario || null,
      recomendacion: esFinal ? form.recomendacion : null,
      proyeccion: esFinal ? form.proyeccion || null : null,
    }

    const { error } = await supabase
      .from('evaluaciones')
      .upsert(fila, { onConflict: 'jugador_id,evaluador_id,periodo' })

    setGuardando(false)

    if (error) {
      setMsg(mensajeError(error, 'guardar la evaluación'))
    } else {
      setMsg('Guardado ✓')
      await onGuardado()
    }
  }

  return (
    <div>
      <div style={{
        ...card,
        marginBottom: 16,
        display: 'flex',
        gap: 16,
        alignItems: 'flex-end',
        flexWrap: 'wrap',
      }}>
        {esFinal ? (
          <div>
            <label style={etiqueta}>Temporada (año)</label>
            <input
              type="number"
              style={{ ...inputSt, width: 120 }}
              value={anio}
              onChange={(e) => cambiarPeriodo(() => setAnio(Number(e.target.value)))}
            />
          </div>
        ) : (
          <div>
            <label style={etiqueta}>Mes</label>
            <input
              type="month"
              style={{ ...inputSt, width: 180 }}
              value={mes}
              onChange={(e) => cambiarPeriodo(() => setMes(e.target.value))}
            />
          </div>
        )}

        <div style={{ color: C.textoSecundario }}>
          Evaluadas por vos: <b style={{ color: C.texto }}>{hechas}</b> de {jugadores.length}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div style={card}>
          <div style={{ maxHeight: 520, overflowY: 'auto' }}>
            {jugadores.map((j) => {
              const hecha = mias.some((e) => mismo(e.jugador_id, j.id))
              const activa = sel && mismo(sel.id, j.id)

              return (
                <button
                  type="button"
                  key={j.id}
                  onClick={() => abrir(j)}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 12px',
                    marginBottom: 6,
                    borderRadius: 8,
                    border: '1px solid ' + (activa ? AMARILLO : C.borde),
                    background: 'transparent',
                    color: C.texto,
                    cursor: 'pointer',
                  }}
                >
                  <span>{nombreJ(j)}</span>
                  <span style={{ fontSize: 12, color: hecha ? C.exito : C.textoMuted }}>
                    {hecha ? 'Evaluada ✓' : 'Pendiente'}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div style={card}>
          {!sel || !form ? (
            <p style={{ color: C.textoSecundario }}>Elegí una jugadora para evaluarla.</p>
          ) : (
            <div>
              <h3 style={{
                color: C.texto,
                fontWeight: 700,
                fontSize: 18,
                marginBottom: 12,
              }}>
                {nombreJ(sel)}
              </h3>

              {criterios.map((c) => (
                <div key={c.id} style={{ marginBottom: 14 }}>
                  <label style={etiqueta}>{c.nombre}</label>

                  <div style={{
                    display: 'flex',
                    gap: 6,
                    flexWrap: 'wrap',
                  }}>
                    {[1, 2, 3, 4, 5].map((n) => {
                      const activo = Number(form.puntajes[c.id]) === n

                      return (
                        <button
                          type="button"
                          key={n}
                         aria-label={`${c.nombre}: puntaje ${n}`}
                          aria-pressed={activo}
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              puntajes: { ...f.puntajes, [c.id]: n },
                            }))
                          }
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: 8,
                            fontWeight: 700,
                            cursor: 'pointer',
                            border: '1px solid ' + (activo ? AMARILLO : C.borde),
                            background: activo ? AMARILLO : 'transparent',
                            color: activo ? 'var(--ui-texto-sobre-acento)' : C.texto,
                          }}
                        >
                          {n}
                        </button>
                      )
                    })}

                    <button
                      type="button"
                      aria-pressed={form.puntajes[c.id] === PUNTAJE_NO_EVALUADO}
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          puntajes: {
                            ...f.puntajes,
                            [c.id]: PUNTAJE_NO_EVALUADO,
                          },
                        }))
                      }
                      style={{
                        minHeight: 40,
                        padding: '0 10px',
                        borderRadius: 8,
                        fontWeight: 600,
                        fontSize: 12,
                        cursor: 'pointer',
                        border: '1px solid ' +
                          (form.puntajes[c.id] === PUNTAJE_NO_EVALUADO ? AMARILLO : C.borde),
                        background:
                          form.puntajes[c.id] === PUNTAJE_NO_EVALUADO ? AMARILLO : 'transparent',
                        color:
                          form.puntajes[c.id] === PUNTAJE_NO_EVALUADO ? 'var(--ui-texto-sobre-acento)' : C.texto,
                      }}
                    >
                      No evalúo
                    </button>
                  </div>
                </div>
              ))}

              {[
                ['fortalezas', 'Fortalezas'],
                ['a_mejorar', 'A mejorar'],
                ['comentario', 'Comentario'],
              ].map(([k, lab]) => (
                <div key={k} style={{ marginBottom: 10 }}>
                  <label style={etiqueta}>{lab}</label>
                  <textarea
                    rows={2}
                    style={inputSt}
                    value={form[k]}
                    onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
                  />
                </div>
              ))}

              {esFinal && (
                <div>
                  <div style={{ marginBottom: 10 }}>
                    <label style={etiqueta}>Recomendación para la próxima temporada</label>
                    <select
                      style={inputSt}
                      value={form.recomendacion}
                      onChange={(e) => setForm((f) => ({ ...f, recomendacion: e.target.value }))}
                    >
                      <option value="">— Elegir —</option>
                      <option value="continuidad">Continuidad</option>
                      <option value="a_evaluar">A evaluar</option>
                      <option value="no_continuidad">No continuidad</option>
                    </select>
                  </div>

                  <div style={{ marginBottom: 10 }}>
                    <label style={etiqueta}>Rol y proyección para la próxima temporada</label>
                    <textarea
                      rows={2}
                      style={inputSt}
                      value={form.proyeccion}
                      onChange={(e) => setForm((f) => ({ ...f, proyeccion: e.target.value }))}
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                style={btnPrim}
                onClick={guardar}
                disabled={guardando}
              >
                {guardando ? 'Guardando…' : 'Guardar evaluación'}
              </button>

              {msg && (
                <p style={{
                  marginTop: 8,
                  color: msg.startsWith('Guardado') ? C.exito : C.peligro,
                }}>
                  {msg}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ------------------------------ panel de informes ------------------------------ */

function PanelInformes({ jugadores, criterios, evals, nombresEval }) {
  const [modo, setModo] = useState('final')
  const [mes, setMes] = useState(hoyMes())
  const [anio, setAnio] = useState(anioActual())
  const [stats, setStats] = useState([])

  useEffect(() => {
    traerTodo('estadisticas_jugador').then(setStats)
  }, [])

  const periodoSel = modo === 'final' ? 'final-' + anio : mes
  const delPeriodo = evals.filter((e) => e.periodo === periodoSel)

  const filas = jugadores
    .map((j) => {
      const act = delPeriodo.filter((e) => mismo(e.jugador_id, j.id))
      const r = resumenJugador(act, criterios)
      return { j, n: act.length, r, rec: recPredominante(act) }
    })
    .sort((a, b) => (b.r.general == null ? -1 : b.r.general) - (a.r.general == null ? -1 : a.r.general))

  const avance = {}

  delPeriodo.forEach((e) => {
    avance[e.evaluador_id] = avance[e.evaluador_id] || new Set()
    avance[e.evaluador_id].add(String(e.jugador_id))
  })

  const abrirInforme = (j) =>
    generarInformeEvaluacionPDF({ j, criterios, evals, nombresEval, stats, modo, periodo: mes, anio })

  const abrirPlantel = () =>
    generarPlantelEvaluacionesPDF({ jugadores, criterios, evals, stats, anio })

  const th = {
    textAlign: 'left',
    padding: '8px 6px',
    color: C.textoSecundario,
    fontSize: 12,
    borderBottom: '1px solid ' + C.borde,
  }

  const td = {
    padding: '8px 6px',
    borderBottom: '1px solid ' + C.borde,
    color: C.texto,
    fontSize: 14,
  }

  return (
    <div>
      <div style={{
        ...card,
        marginBottom: 16,
        display: 'flex',
        gap: 16,
        alignItems: 'flex-end',
        flexWrap: 'wrap',
      }}>
        <div>
          <label style={etiqueta}>Tipo</label>
          <select
            style={{ ...inputSt, width: 200 }}
            value={modo}
            onChange={(e) => setModo(e.target.value)}
          >
            <option value="final">Final de temporada</option>
            <option value="mensual">Mensual</option>
          </select>
        </div>

        {modo === 'final' ? (
          <div>
            <label style={etiqueta}>Temporada (año)</label>
            <input
              type="number"
              style={{ ...inputSt, width: 120 }}
              value={anio}
              onChange={(e) => setAnio(Number(e.target.value))}
            />
          </div>
        ) : (
          <div>
            <label style={etiqueta}>Mes</label>
            <input
              type="month"
              style={{ ...inputSt, width: 180 }}
              value={mes}
              onChange={(e) => setMes(e.target.value)}
            />
          </div>
        )}

        {modo === 'final' && (
          <button type="button" style={btnPrim} onClick={abrirPlantel}>
            Resumen del plantel (PDF)
          </button>
        )}
      </div>

      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{
          color: C.textoSecundario,
          fontSize: 13,
          marginBottom: 6,
        }}>
          Avance por evaluador
        </div>

        {Object.keys(avance).length === 0 ? (
          <span style={{ color: C.textoMuted }}>
            Todavía no hay evaluaciones en este período.
          </span>
        ) : (
          Object.keys(avance).map((id) => (
            <div key={id} style={{ color: C.texto }}>
              {nombresEval[id] || 'Evaluador'}: {avance[id].size}/{jugadores.length} jugadoras
            </div>
          ))
        )}
      </div>

      <div style={{ ...card, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={th}>Jugadora</th>
              <th style={th}>Eval.</th>
              <th style={th}>Prom.</th>

              {criterios.map((c) => (
                <th key={c.id} style={th}>{c.nombre}</th>
              ))}

              {modo === 'final' && <th style={th}>Recomendación</th>}
              <th style={th}></th>
            </tr>
          </thead>

          <tbody>
            {filas.map((f) => (
              <tr key={f.j.id}>
                <td style={td}>{nombreJ(f.j)}</td>
                <td style={td}>{f.n}</td>
                <td style={{ ...td, fontWeight: 700 }}>{f1(f.r.general)}</td>

                {f.r.porCrit.map((x) => (
                  <td key={x.c.id} style={td}>{f1(x.prom)}</td>
                ))}

                {modo === 'final' && <td style={td}>{f.rec}</td>}

                <td style={td}>
                  <button
                    type="button"
                    style={btnSec}
                    onClick={() => abrirInforme(f.j)}
                  >
                    Informe (PDF)
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

    </div>
  )
}

/* ------------------------------ componente principal ------------------------------ */

export default function EvaluacionesSection({ perfil }) {
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [user, setUser] = useState(null)
  const [jugadores, setJugadores] = useState([])
  const [criterios, setCriterios] = useState([])
  const [evals, setEvals] = useState([])
  const [nombresEval, setNombresEval] = useState({})
  const [tab, setTab] = useState('')

  const escudo = ESCUDO_URL
  const rol = (perfil && perfil.rol) || ''

  // Se llama una sola vez al montar: cargando ya arranca en true y error en ''.
  async function cargar() {
    const { data: ud } = await supabase.auth.getUser()
    const u = ud && ud.user

    if (!u) {
      setError('No hay una sesión iniciada.')
      setCargando(false)
      return
    }

    setUser(u)

    const c = await supabase
      .from('evaluacion_criterios')
      .select('*')
      .eq('activo', true)
      .order('orden')

    if (c.error) {
      setError(mensajeError(c.error, 'cargar los criterios de evaluación'))
      setCargando(false)
      return
    }

    let lista = []

    try {
      const categoriaPrimera = await obtenerCategoriaPrimeraDivision()

      if (categoriaPrimera) {
        const { data: categoriasData } = await supabase
          .from('categorias')
          .select('id, es_reserva')

        const res = await obtenerJugadoresDeCategoria(
          supabase,
          categoriaPrimera.id,
          categoriasData
        )

        lista = (res && res.data) || []
      }
    } catch {
      lista = []
    }

    if (!lista.length) {
      const { data } = await supabase.from('jugadores').select('*')
      lista = data || []
    }

    setJugadores([...lista].sort((a, b) => nombreJ(a).localeCompare(nombreJ(b))))
    setCriterios(c.data || [])

    const todas = await traerTodo('evaluaciones')
    setEvals(todas)
    setNombresEval(armarNombres(todas))
    setCargando(false)
  }

  useEffect(() => {
    let activo = true
    Promise.resolve().then(() => activo && cargar())
    return () => { activo = false }
  }, [])

  if (cargando) {
    return <EstadoVacio cargando mensaje="Cargando evaluaciones…" />
  }

  if (error) {
    return <p style={{ color: C.peligro }}>{error}</p>
  }

  const puedeEvaluar = ROLES_EVALUAN.includes(rol)
  const verTodo = ROLES_VEN_TODO.includes(rol)
  const tabs = []

  if (puedeEvaluar) {
    tabs.push(['mensual', 'Evaluación mensual'])
    tabs.push(['final', 'Final de temporada'])
  }

  if (verTodo) {
    tabs.push(['informes', 'Informes'])
  }

  const activa = tab || (tabs[0] && tabs[0][0])

  if (!tabs.length) {
    return <EstadoVacio mensaje="Tu rol no tiene acceso a las evaluaciones." />
  }

  const recargarEvals = async () => {
    const todas = await traerTodo('evaluaciones')
    setEvals(todas)
    setNombresEval(armarNombres(todas))
  }

  return (
    <div className="club-ancho">
      <div style={{ marginBottom: 16 }}>
        <EncabezadoSeccion eyebrow="Equipo" eyebrowResaltado="Mensual y fin de temporada" titulo="Evalua" resaltado="ciones" />
      </div>

      <div style={{ marginBottom: 16 }}>
        <Chips etiqueta="Vista" opciones={tabs.map(([id, lab]) => ({ valor: id, etiqueta: lab }))} valor={activa} onCambiar={setTab} />
      </div>

      {activa === 'mensual' && (
        <PanelEvaluar
          tipo="mensual"
          perfil={perfil}
          user={user}
          jugadores={jugadores}
          criterios={criterios}
          evals={evals}
          onGuardado={recargarEvals}
        />
      )}

      {activa === 'final' && (
        <PanelEvaluar
          tipo="final"
          perfil={perfil}
          user={user}
          jugadores={jugadores}
          criterios={criterios}
          evals={evals}
          onGuardado={recargarEvals}
        />
      )}

      {activa === 'informes' && (
        <PanelInformes
          jugadores={jugadores}
          criterios={criterios}
          evals={evals}
          nombresEval={nombresEval}
          escudo={escudo}
        />
      )}
    </div>
  )
}
