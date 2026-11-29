// Etapa 6, pantallas (jsdom + Supabase y YouTube simulados): compartir con jugadoras (grupos, vencimiento, lo que se manda),
// seguimiento, la pestaña «Videos» de la jugadora (reproductor sin enlaces ni descarga, capa que tapa YouTube, marca de
// agua, clip visto, video vencido) y el aviso de navegador de «Exportar MP4».
import test from 'node:test'
import assert from 'node:assert/strict'
import { montarComponente } from './helpers/montarComponente.mjs'

function supabaseFalso({ rpc = {}, tablas = {} } = {}) {
  const llamadas = []
  const consulta = (tabla) => {
    const r = { data: tablas[tabla] || [], error: null }
    const c = { select: () => c, eq: () => c, order: () => c, then: (ok, mal) => Promise.resolve(r).then(ok, mal) }
    return c
  }
  return {
    llamadas, from: consulta,
    rpc: async (nombre, args) => { llamadas.push({ nombre, args }); return rpc[nombre] ? rpc[nombre](args) : { data: null, error: null } },
  }
}

function youtubeFalso(w, registro) {
  w.YT = {
    PlayerState: { PLAYING: 1 },
    Player: class {
      constructor(el, opciones) {
        this.t = opciones.playerVars?.start ?? 0; this.estado = 5; this.opciones = opciones; this.video = opciones.videoId
        registro.player = this; registro.opciones = opciones
        setTimeout(() => opciones.events.onReady({ target: this }), 0)
      }
      getCurrentTime() { return this.t }
      getPlayerState() { return this.estado }
      getPlaybackRate() { return 1 }
      getVideoData() { return { video_id: this.video } }
      setPlaybackRate() {}
      seekTo(t) { this.t = t }
      pauseVideo() { this.estado = 2 }
      playVideo() { this.estado = 1; this.opciones.events.onStateChange?.({ target: this, data: 1 }) }
      loadVideoById({ videoId, startSeconds }) { this.video = videoId; this.t = startSeconds; this.estado = 1 }
      mute() {} unMute() {} destroy() {}
    },
  }
}

const CLIPS = [
  { filaId: 'f1', videoId: 'abcdefghijk', inicio: 10, fin: 18, etiqueta: 'Salida', partido: 'vs Estrella del Sur', minuto: "1T 3'", nota: 'Interna' },
  { filaId: 'f2', videoId: 'abcdefghijk', inicio: 30, fin: 36, etiqueta: 'Pérdida', partido: 'vs Estrella del Sur', minuto: "1T 6'" },
]
const PLANTEL = [
  { id: 'j1', nombre: 'Martina', apellido: 'Gómez', posicion: 'Defensor central' }, { id: 'j2', nombre: 'Bea', apellido: 'Benítez', posicion: 'Lateral derecho' },
  { id: 'j3', nombre: 'Ana', apellido: 'Arce', posicion: 'Arquero' }, { id: 'j4', nombre: 'Dora', apellido: 'Díaz', posicion: 'Delantero centro' },
]

test('Compartir con jugadoras: grupo por posición, 14 días, mensaje; manda los clips y no las notas', async () => {
  const sb = supabaseFalso({ tablas: { jugadores: PLANTEL }, rpc: { analisis_compartir_playlist: () => ({ data: 'nueva', error: null }) } })
  const m = await montarComponente({ supabase: sb })
  try {
    const Compartir = (await m.cargar('/src/components/analisis/CompartirPlaylist.jsx')).default
    let cerrada = false
    await m.render(m.h(Compartir, { playlist: { id: 'pl1', nombre: 'Salidas por abajo', categoria_id: 'cat' }, clips: CLIPS, onCerrar: () => { cerrada = true } }))
    await m.esperar(60)
    const texto = () => document.body.textContent
    assert.match(texto(), /Salidas por abajo · 2 clips/)
    assert.ok(m.boton('Compartir con …').disabled, 'Sin jugadoras no se puede')
    await m.clic(m.boton('Defensoras (2)'))
    assert.match(texto(), /2 elegidas/)
    await m.clic(m.boton('Arqueras (1)'))
    await m.clic(m.boton('Defensoras (2)'))
    assert.match(texto(), /1 elegidas/, 'Tocar otra vez el grupo lo saca')
    await m.clic(m.boton('Todo el plantel'))
    assert.match(texto(), /4 elegidas/)
    // Por defecto 7 días; elijo 14.
    assert.equal(m.boton('7 días').getAttribute('aria-pressed'), 'true')
    await m.clic(m.boton('14 días'))
    const area = document.querySelector('textarea')
    const setter = Object.getOwnPropertyDescriptor(m.w.HTMLTextAreaElement.prototype, 'value').set
    await m.act(() => { setter.call(area, 'Mírenlo antes del jueves'); area.dispatchEvent(new m.w.Event('input', { bubbles: true })) })
    const notas = [...document.querySelectorAll('.cmp-check input')].find((i) => /Mostrar notas/.test(i.closest('label').textContent))
    assert.equal(notas.checked, false, '«Mostrar notas» viene apagado')
    await m.clic(m.boton('Compartir con 4'))
    const llamada = sb.llamadas.find((l) => l.nombre === 'analisis_compartir_playlist')
    assert.deepEqual(llamada.args.p_jugadoras.sort(), ['j1', 'j2', 'j3', 'j4'])
    assert.match(llamada.args.p_vence_en, /T23:59:59-03:00$/)
    assert.equal(llamada.args.p_mensaje, 'Mírenlo antes del jueves')
    assert.equal(llamada.args.p_mostrar_notas, false)
    assert.equal(llamada.args.p_recordar, true)
    assert.deepEqual(llamada.args.p_clips.map((c) => c.id), ['f1', 'f2'])
    assert.doesNotMatch(JSON.stringify(llamada.args.p_clips), /Interna/)
    assert.match(texto(), /Compartida con 4 jugadoras\. Disponible hasta el .+\. Les llega un aviso al celular\./)
    await m.clic(m.boton('Listo'))
    assert.equal(cerrada, true)
  } finally {
    await m.cerrar()
  }
})

test('Seguimiento: por jugadora si la vio, cuánto y cuándo; coordinación puede cerrarla', async () => {
  const datos = [{
    id: 'a1', creado_en: '2026-11-27T15:00:00Z', vence_en: '2099-12-04T23:59:59-03:00', cerrada_en: null, vigente: true, mensaje: 'Mírenlo', mostrar_notas: false, total: 2,
    jugadoras: [{ id: 'j1', nombre: 'Martina', apellido: 'Gómez', vistos: 1, ultima: '2026-11-27T20:00:00Z' }, { id: 'j2', nombre: 'Bea', apellido: 'Benítez', vistos: 0, ultima: null }],
  }]
  const sb = supabaseFalso({ rpc: { analisis_seguimiento_playlist: () => ({ data: datos, error: null }), analisis_cerrar_asignacion: () => ({ data: null, error: null }) } })
  const m = await montarComponente({ supabase: sb })
  try {
    const Seguimiento = (await m.cargar('/src/components/analisis/SeguimientoPlaylist.jsx')).default
    await m.render(m.h(Seguimiento, { playlist: { id: 'pl1', nombre: 'Salidas' }, puedeCerrar: true, onCerrar() {} }))
    await m.esperar(60)
    const filas = [...document.querySelectorAll('.seg-tabla tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent))
    assert.deepEqual(filas.map((f) => f.slice(0, 2)), [['Gómez, Martina', '50 % (1 de 2)'], ['Benítez, Bea', 'No la vio']])
    assert.match(document.body.textContent, /1 de 2 la vieron/)
    await m.clic(m.boton('Dejar de mostrarla ahora'))
    assert.deepEqual(sb.llamadas.filter((l) => l.nombre === 'analisis_cerrar_asignacion').map((l) => l.args), [{ p_id: 'a1' }])
  } finally {
    await m.cerrar()
  }
})

test('Videos de la jugadora: sin enlaces ni descarga, YouTube tapado, su nombre encima y el clip queda visto', async () => {
  const lista = [{ id: 'a1', nombre: 'Salidas por abajo', mensaje: 'Mírenlo antes del jueves', vence_en: '2099-12-04T23:59:59-03:00', clips: 2, vistos: 0 }]
  const video = {
    id: 'a1', nombre: 'Salidas por abajo', mensaje: 'Mírenlo antes del jueves', vence_en: '2099-12-04T23:59:59-03:00', marca: 'Martina G.',
    clips: [
      { id: 'c1', video_id: 'abcdefghijk', inicio: 10, fin: 18, rotulo: "Salida · vs Estrella del Sur · 1T 3'",
        dibujo: { version: 1, objetos: [], pausas: [], subtitulos: [{ id: 's', desde: 10, hasta: 18, texto: 'Mirá el perfil' }] } },
      { id: 'c2', video_id: 'abcdefghijk', inicio: 30, fin: 36, rotulo: 'Pérdida' },
    ],
  }
  const sb = supabaseFalso({ rpc: { portal_videos: () => ({ data: lista, error: null }), portal_video: () => ({ data: video, error: null }), portal_video_visto: () => ({ data: null, error: null }) } })
  const registro = {}
  const m = await montarComponente({ supabase: sb, ancho: 400, alto: 800, antes: (w) => youtubeFalso(w, registro) })
  try {
    const Videos = (await m.cargar('/src/jugadora/VideosJugadora.jsx')).default
    await m.render(m.h(Videos))
    await m.esperar(60)
    const texto = () => document.body.textContent
    assert.match(texto(), /Salidas por abajo/)
    assert.match(texto(), /«Mírenlo antes del jueves»/)
    assert.match(texto(), /Disponible hasta el .+ · 2 clips · Sin ver/)
    await m.clic(m.boton('Ver video'))
    await m.esperar(80)
    // Reproductor de YouTube sin controles, sin teclado ni pantalla completa de YouTube.
    assert.deepEqual([registro.opciones.playerVars.controls, registro.opciones.playerVars.disablekb, registro.opciones.playerVars.fs, registro.opciones.playerVars.rel], [0, 1, 0, 0])
    // Capa encima que tapa YouTube, interfaz recortada, sin enlaces ni descarga.
    assert.ok(document.querySelector('.jg-video .jg-video-escudo'), 'Capa encima del video')
    assert.ok(document.querySelector('.jg-video .dib-zoom.dib-sin-interfaz'), 'Interfaz de YouTube recortada')
    assert.equal(document.querySelectorAll('a').length, 0, 'Sin enlaces')
    assert.doesNotMatch(texto(), /Descargar|Abrir en YouTube/)
    assert.match(document.querySelector('.jg-video-marca').textContent, /^Visto por: Martina G\.$/)
    assert.match(texto(), /Clip 1\/2 · Salida · vs Estrella del Sur · 1T 3'/)
    assert.equal(document.querySelector('.jg-video-nota'), null, 'Sin nota (no se activó)')
    // Al llegar al final del clip, queda visto y pasa al siguiente.
    registro.player.t = 17.8
    await m.esperar(700)
    assert.deepEqual(sb.llamadas.filter((l) => l.nombre === 'portal_video_visto').map((l) => l.args), [{ p_id: 'a1', p_clip: 'c1' }])
    registro.player.t = 18.1
    await m.esperar(700)
    assert.match(texto(), /Clip 2\/2 · Pérdida/)
  } finally {
    await m.cerrar()
  }
})

test('Videos de la jugadora: si venció mientras la tenía abierta, avisa que ya no está disponible', async () => {
  const sb = supabaseFalso({ rpc: {
    portal_videos: () => ({ data: [{ id: 'a1', nombre: 'Vieja', mensaje: null, vence_en: '2099-01-01T23:59:59-03:00', clips: 1, vistos: 1 }], error: null }),
    portal_video: () => ({ data: null, error: { code: 'P0002', message: 'Este video ya no está disponible.' } }),
  } })
  const m = await montarComponente({ supabase: sb, ancho: 400, alto: 800, antes: (w) => youtubeFalso(w, {}) })
  try {
    const Videos = (await m.cargar('/src/jugadora/VideosJugadora.jsx')).default
    await m.render(m.h(Videos))
    await m.esperar(60)
    assert.match(document.body.textContent, /Viste 1 de 1/)
    await m.clic(m.boton('Volver a verlo'))
    await m.esperar(60)
    assert.match(document.querySelector('[role="alert"]').textContent, /Este video ya no está disponible\./)
  } finally {
    await m.cerrar()
  }
})

// Pantalla completa de Videos: abre el video de 2 clips con el navegador preparado por `antes`.
const VIDEO_DOS_CLIPS = {
  id: 'a1', nombre: 'Salidas por abajo', mensaje: null, vence_en: '2099-12-04T23:59:59-03:00', marca: 'Martina G.',
  clips: [{ id: 'c1', video_id: 'abcdefghijk', inicio: 10, fin: 18, rotulo: 'Salida' }, { id: 'c2', video_id: 'abcdefghijk', inicio: 30, fin: 36, rotulo: 'Pérdida' }],
}
async function abrirVideoJugadora(antes) {
  const sb = supabaseFalso({ rpc: {
    portal_videos: () => ({ data: [{ id: 'a1', nombre: 'Salidas por abajo', mensaje: null, vence_en: VIDEO_DOS_CLIPS.vence_en, clips: 2, vistos: 0 }], error: null }),
    portal_video: () => ({ data: VIDEO_DOS_CLIPS, error: null }), portal_video_visto: () => ({ data: null, error: null }),
  } })
  const registro = {}
  const m = await montarComponente({ supabase: sb, ancho: 390, alto: 844, antes: (w) => { youtubeFalso(w, registro); antes?.(w) } })
  const Videos = (await m.cargar('/src/jugadora/VideosJugadora.jsx')).default
  await m.render(m.h(Videos))
  await m.esperar(60)
  await m.clic(m.boton('Ver video'))
  await m.esperar(80)
  return { m, registro }
}
const recuadro = () => document.querySelector('.jg-video-pantalla')

test('Pantalla completa en iPhone (sin pantalla completa de elementos): agranda el recuadro y los límites del clip siguen', async () => {
  const { m, registro } = await abrirVideoJugadora((w) => { delete w.HTMLElement.prototype.requestFullscreen; delete w.Element.prototype.requestFullscreen })
  try {
    assert.equal(m.boton('Achicar'), undefined, 'Sin agrandar, no hay Achicar')
    await m.clic(m.boton('Pantalla completa'))
    assert.equal(recuadro().dataset.modo, 'simulada')
    assert.equal(recuadro().getAttribute('role'), 'dialog')
    assert.equal(document.body.style.overflow, 'hidden', 'La página de atrás no se mueve')
    // Todo lo que protege el video va adentro del recuadro agrandado.
    for (const sel of ['.jg-video-escudo', '.jg-video-marca', '.dib-zoom.dib-sin-interfaz', '.jg-video-controles']) {
      assert.ok(recuadro().querySelector(sel), `${sel} dentro del recuadro`)
    }
    assert.equal(m.boton('Pantalla completa'), undefined)
    assert.ok(m.boton('Achicar'))
    assert.doesNotMatch(document.body.textContent, /\bSalir\b/, 'Nada dice «Salir»')
    assert.equal(registro.opciones.playerVars.fs, 0, 'Nunca la pantalla completa de YouTube')
    assert.match(document.querySelector('.jg-video-barra-rotulo').textContent, /^Clip 1\/2 · Salida$/)
    // Al llegar al fin del clip pasa al siguiente sin salir de la pantalla completa.
    registro.player.t = 18.1
    await m.esperar(700)
    assert.match(document.querySelector('.jg-video-barra-rotulo').textContent, /^Clip 2\/2 · Pérdida$/)
    assert.equal(recuadro().dataset.modo, 'simulada')
    // En el último clip, al llegar al fin se frena ahí: no sigue con el resto del partido.
    registro.player.playVideo(); registro.player.t = 36.4
    await m.esperar(700)
    assert.equal(registro.player.estado, 2, 'En pausa')
    assert.equal(registro.player.t, 36, 'Vuelve al fin del clip')
    // Tocar Reproducir fuera del clip vuelve al inicio del clip.
    await m.act(async () => { registro.opciones.events.onStateChange({ target: registro.player, data: 2 }) })
    registro.player.t = 200
    await m.clic(m.boton('Reproducir'))
    assert.equal(registro.player.t, 30)
    await m.clic(m.boton('Achicar'))
    assert.equal(recuadro().dataset.modo, undefined)
    assert.equal(document.body.style.overflow, '')
    assert.ok(m.boton('Pantalla completa'))
  } finally {
    await m.cerrar()
  }
})

test('Pantalla completa en Android: real sobre el recuadro, gira a horizontal y el botón Atrás la cierra', async () => {
  const estado = { el: null, pedidos: [], salidas: 0, giro: [] }
  const { m } = await abrirVideoJugadora((w) => {
    Object.defineProperty(w.document, 'fullscreenElement', { configurable: true, get: () => estado.el })
    w.HTMLElement.prototype.requestFullscreen = async function (opciones) { estado.el = this; estado.pedidos.push({ el: this, opciones }); w.document.dispatchEvent(new w.Event('fullscreenchange')) }
    w.document.exitFullscreen = async () => { estado.salidas++; estado.el = null; w.document.dispatchEvent(new w.Event('fullscreenchange')) }
    Object.defineProperty(w.screen, 'orientation', { configurable: true, value: { lock: async (o) => { estado.giro.push(o) }, unlock: () => estado.giro.push('libre') } })
  })
  try {
    await m.clic(m.boton('Pantalla completa'))
    assert.equal(recuadro().dataset.modo, 'real')
    assert.equal(estado.pedidos[0].el, recuadro(), 'Se agranda el recuadro propio, no el video de YouTube')
    assert.deepEqual(estado.giro, ['landscape'])
    assert.ok(recuadro().querySelector('.jg-video-escudo') && recuadro().querySelector('.jg-video-marca'))
    // Botón Atrás de Android: el navegador sale solo y la app vuelve a la vista normal.
    await m.act(async () => { estado.el = null; m.w.document.dispatchEvent(new m.w.Event('fullscreenchange')) })
    await m.esperar()
    assert.equal(recuadro().dataset.modo, undefined)
    // Achicar con el botón.
    await m.clic(m.boton('Pantalla completa'))
    assert.equal(recuadro().dataset.modo, 'real')
    await m.clic(m.boton('Achicar'))
    assert.equal(estado.salidas, 1)
    assert.equal(recuadro().dataset.modo, undefined)
    assert.equal(estado.giro.at(-1), 'libre')
  } finally {
    await m.cerrar()
  }
})

test('Pantalla completa rechazada por el navegador: queda agrandada con estilos', async () => {
  const { m } = await abrirVideoJugadora((w) => { w.HTMLElement.prototype.requestFullscreen = async () => { throw new Error('no permitido') } })
  try {
    await m.clic(m.boton('Pantalla completa'))
    assert.equal(recuadro().dataset.modo, 'simulada')
    // Escape achica.
    await m.act(async () => { m.w.document.dispatchEvent(new m.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await m.esperar()
    assert.equal(recuadro().dataset.modo, undefined)
  } finally {
    await m.cerrar()
  }
})

test('Exportar MP4: en un navegador sin WebCodecs avisa qué usar y no deja exportar', async () => {
  const m = await montarComponente({ supabase: supabaseFalso() })
  try {
    const Exportar = (await m.cargar('/src/components/analisis/ExportarMp4.jsx')).default
    await m.render(m.h(Exportar, { titulo: 'Salidas', clips: CLIPS.map((c) => ({ ...c, partidoId: 'p1', eventoId: 'e', espejo: false })), onCerrar() {} }))
    await m.esperar(60)
    assert.match(document.querySelector('[role="alert"]').textContent, /usá Chrome o Edge actualizados en la compu/)
    assert.ok(m.boton('Exportar MP4').disabled)
    assert.match(document.body.textContent, /no se sube a ningún lado/)
    assert.ok(document.querySelector('input[type="file"]'), 'Pide el archivo del partido')
  } finally {
    await m.cerrar()
  }
})
