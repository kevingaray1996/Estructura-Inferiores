import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PLANTEL as P, textoPlantel, fondoEstadoPlantel, tintePlantel } from '../src/appearance/plantel.js'

const css = readFileSync(new URL('../src/appearance/apariencia.css', import.meta.url), 'utf8')
const vars = (s) => Object.fromEntries([...s.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
const oscuro = vars(css.slice(0, css.indexOf('@media screen')))
const claro = { ...oscuro, ...vars(css.slice(css.indexOf('@media screen'))) }
function resolver(valor, paleta) {
  const m = /^var\((--[\w-]+)(?:,\s*(.*))?\)$/.exec(valor)
  return m ? resolver(paleta[m[1]] ?? m[2], paleta) : valor
}
const lum = (hex) => hex.slice(1).match(/../g).map((v) => parseInt(v, 16) / 255).map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0)
const contraste = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05)

// Las insignias de estado usan color-mix(in srgb, var(--color) N%, transparent):
// para medir contraste se componen sobre la tarjeta del tema.
function fondoCompuesto(valor, paleta, base) {
  const mezcla = /^color-mix\(in srgb, (var\(--[\w-]+\)) (\d+)%, transparent\)$/.exec(valor)
  if (!mezcla) return valor
  const color = resolver(mezcla[1], paleta), p = Number(mezcla[2]) / 100
  const canal = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  return '#' + [0, 1, 2].map(i => Math.round(canal(color, i) * p + canal(base, i) * (1 - p)).toString(16).padStart(2, '0')).join('')
}

test('Plantel y Perfil usan la paleta de la guía y el botón principal amarillo', () => {
  for (const [key, expected] of Object.entries({ fondoLista: '#0b0b0a', tarjetaLista: '#141412', fondoPerfil: '#0b0b0a', tarjetaPerfil: '#141412', bordePerfil: '#2a2a25', amarilloPerfil: '#f4c400', primario: '#f4c400' })) assert.equal(resolver(P[key], oscuro), expected)
  for (const [key, expected] of Object.entries({ fondoLista: '#f3f1e8', fondoPerfil: '#f3f1e8', tarjetaLista: '#ffffff', tarjetaPerfil: '#ffffff', textoLista: '#141412', textoPerfil: '#141412', secundarioPerfil: '#5c594e', bordePerfil: '#d6d2c4', amarilloLista: '#f4c400', amarilloPerfil: '#f4c400', primario: '#f4c400' })) assert.equal(resolver(P[key], claro), expected)
})

test('Textos de estados y acentos son legibles sobre tarjetas claras y sus insignias', () => {
  for (const value of ['#4ADE80', '#F87171', '#FBBF24', '#7DD3FC', '#FB923C', '#A1A1AA', '#F4D21F', P.amarilloPerfil]) {
    const text = resolver(textoPlantel(value), claro)
    for (const bg of ['#ffffff', '#f3f1e8']) assert.ok(contraste(text, bg) >= 4.5, value)
  }
  const tarjeta = resolver(P.tarjetaLista, claro)
  for (const [text, bg] of [['#4ADE80', '#163627'], ['#F87171', '#402326'], ['#FBBF24', '#40351B'], ['#A1A1AA', '#292B32']]) assert.ok(contraste(resolver(textoPlantel(text), claro), fondoCompuesto(resolver(fondoEstadoPlantel(bg), claro), claro, tarjeta)) >= 4.5, text)
  assert.ok(contraste(resolver(P.primario, claro), resolver(P.sobrePrimario, claro)) >= 4.5)
  assert.equal(tintePlantel('#4ADE80', '18'), '#4ADE8018')
  assert.match(tintePlantel(P.secundarioPerfil, '18'), /^color-mix\(/)
})

test('Pantallas y formularios con datos simulados; informes independientes del tema', async () => {
  const { crearServidorVitePrueba: createServer } = await import('./helpers/servidorVite.mjs')
  const { createServer: socketServer } = await import('node:net')
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const socket = socketServer()
  await new Promise((resolve, reject) => { socket.once('error', reject); socket.listen(0, '127.0.0.1', resolve) })
  const port = socket.address().port
  await new Promise((resolve, reject) => socket.close((e) => e ? reject(e) : resolve()))
  const jugadora = { id: 'prueba', nombre: 'Ana', apellido: 'Prueba', estado: 'no_disponible', posicion: 'Arquero', categorias: { nombre: 'Primera' } }
  const fixture = JSON.stringify(jugadora)
  const server = await createServer({
    server: { middlewareMode: true, hmr: { port } }, appType: 'custom',
    plugins: [{
      name: 'plantel-solo-datos-simulados', enforce: 'pre',
      resolveId(source) { if (source.endsWith('/supabaseClient')) return '\0plantel-supabase-simulado' },
      load(id) { if (id === '\0plantel-supabase-simulado') return `export const supabase = { from() { throw Error('No se permiten consultas'); } };` },
      transform(code, id) {
        // Solo el modulo de prueba recibe datos; no se editan archivos ni se ejecutan efectos.
        if (id.endsWith('/PerfilJugador.jsx')) return code.replace('const [jugador, setJugador] = useState(null)', `const [jugador, setJugador] = useState(${fixture})`)
          .replace("useState({ id: null, estado: 'cargando', fuentes: {} })", "useState({ id: 'prueba', estado: 'listo', fuentes: {} })")
        if (id.endsWith('/ListaJugadores.jsx')) return code.replace('const [jugadores, setJugadores] = useState([])', `const [jugadores, setJugadores] = useState([${fixture}])`).replace('const [cargando, setCargando] = useState(true)', 'const [cargando, setCargando] = useState(false)')
        if (id.endsWith('/EvaluacionesSection.jsx')) return code.replace('const [sel, setSel] = useState(null)', `const [sel, setSel] = useState(${fixture})`).replace('const [form, setForm] = useState(null)', "const [form, setForm] = useState({puntajes: {}, fortalezas: '', a_mejorar: '', comentario: '', recomendacion: '', proyeccion: ''})") + '\nexport { PanelEvaluar };'
      },
    }],
  })
  const render = (component, props = {}) => renderToStaticMarkup(createElement(component, props))
  try {
    for (const nombre of ['PlantelSection', 'ListaJugadores', 'AgregarJugador', 'CargaMasiva', 'PdfPerfilModal', 'PerfilJugador', 'EvaluacionesSection']) {
      const { default: Component } = await server.ssrLoadModule(`/src/components/${nombre}.jsx`)
      const html = render(Component, { jugador: jugadora, jugadorId: 'prueba', perfil: { rol: 'coordinacion' } })
      // Evaluaciones sin una evaluación abierta usa clases de la base; sus colores se revisan más abajo con el panel.
      if (nombre !== 'EvaluacionesSection') assert.match(html, /var\(--(?:plantel|ui)-/, nombre)
      assert.doesNotMatch(html, /var\([^;]+\)(?:18|55|66)/, nombre)
      if (nombre === 'ListaJugadores') { assert.match(html, /Ana/); assert.match(html, /No disponible/); assert.match(html, /#194D38/); assert.match(html, /text-white/); }
      // La portada cinematográfica es oscura en ambos temas: la insignia neutra
      // debe conservar texto claro, sin heredar el texto oscuro del tema claro.
      if (nombre === 'PerfilJugador') { assert.match(html, /Prueba<\/span><span class="sr-only">, Ana/); assert.match(html, /Descargar PDF del perfil/); }
      if (nombre === 'AgregarJugador') assert.match(html, /ui-control/)
      if (nombre === 'PdfPerfilModal') assert.match(html, /type="checkbox"/)
    }
    const ev = await server.ssrLoadModule('/src/components/EvaluacionesSection.jsx')
    const panel = render(ev.PanelEvaluar, { tipo: 'final', perfil: { nombre: 'Prueba' }, user: { id: 'prueba' }, jugadores: [jugadora], criterios: [{id: 'tecnica', nombre: 'Tecnica'}], evals: [] })
    assert.match(panel, /--ui-superficie/)
    assert.match(panel, /--evaluaciones-control-fondo/)
    assert.match(panel, /No evalúo/)
    // Los informes de Evaluaciones ya no se imprimen desde el navegador: son PDF con el estilo único (pdfInformes.test.mjs).
  } finally { await server.close() }
})
