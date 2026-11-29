// Pantalla completa del recuadro propio (src/utils/pantallaCompleta.js): real si el navegador deja, si no simulada;
// nunca tira error y nunca usa la pantalla completa del video del sistema.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { elementoEnPantallaCompleta, entrarPantallaCompleta, salirPantallaCompleta } from '../src/utils/pantallaCompleta.js'

function pantallaFalsa() {
  const llamadas = []
  return { llamadas, orientation: { lock: async (o) => { llamadas.push(['lock', o]) }, unlock: () => llamadas.push(['unlock']) } }
}

test('Sin pantalla completa de elementos (iPhone): simulada, sin girar', async () => {
  const pantalla = pantallaFalsa()
  assert.equal(await entrarPantallaCompleta({}, { pantalla }), 'simulada')
  assert.equal(await entrarPantallaCompleta(null, { pantalla }), 'simulada')
  assert.deepEqual(pantalla.llamadas, [])
})

test('Con pantalla completa (Android): real y pide girar a horizontal', async () => {
  const pantalla = pantallaFalsa()
  let pedido = null
  const el = { requestFullscreen(opciones) { pedido = { el: this, opciones } } }
  assert.equal(await entrarPantallaCompleta(el, { pantalla }), 'real')
  assert.equal(pedido.el, el)
  assert.deepEqual(pedido.opciones, { navigationUI: 'hide' })
  assert.deepEqual(pantalla.llamadas, [['lock', 'landscape']])
})

test('Safari viejo (webkit) también cuenta como real', async () => {
  let pedido = false
  assert.equal(await entrarPantallaCompleta({ webkitRequestFullscreen() { pedido = true } }, { pantalla: {} }), 'real')
  assert.equal(pedido, true)
})

test('Si el navegador rechaza la pantalla completa, queda simulada; si no deja girar, sigue siendo real', async () => {
  assert.equal(await entrarPantallaCompleta({ requestFullscreen: async () => { throw new Error('no') } }, { pantalla: {} }), 'simulada')
  const noGira = { orientation: { lock: () => Promise.reject(new Error('no se puede')) } }
  assert.equal(await entrarPantallaCompleta({ requestFullscreen: async () => {} }, { pantalla: noGira }), 'real')
  const sinPromesa = { orientation: { lock: () => { throw new Error('no se puede') } } }
  assert.equal(await entrarPantallaCompleta({ requestFullscreen: async () => {} }, { pantalla: sinPromesa }), 'real')
})

test('Salir: cierra solo si hay pantalla completa abierta y siempre libera el giro', async () => {
  const pantalla = pantallaFalsa()
  let salidas = 0
  const doc = { fullscreenElement: null, exitFullscreen: async () => { salidas++ } }
  await salirPantallaCompleta({ doc, pantalla })
  assert.equal(salidas, 0)
  doc.fullscreenElement = {}
  await salirPantallaCompleta({ doc, pantalla })
  assert.equal(salidas, 1)
  assert.deepEqual(pantalla.llamadas, [['unlock'], ['unlock']])
  // Webkit y errores al salir no rompen nada.
  const docWebkit = { webkitFullscreenElement: {}, webkitExitFullscreen: async () => { throw new Error('ya salió') } }
  await salirPantallaCompleta({ doc: docWebkit, pantalla: {} })
  assert.equal(elementoEnPantallaCompleta(docWebkit), docWebkit.webkitFullscreenElement)
  assert.equal(elementoEnPantallaCompleta({}), null)
})

test('Nunca usa la pantalla completa del video del sistema ni la de YouTube', () => {
  const fuente = readFileSync('src/utils/pantallaCompleta.js', 'utf8').replace(/\/\/.*$/gm, '')
  assert.doesNotMatch(fuente, /webkitEnterFullscreen/)
  const videos = readFileSync('src/jugadora/VideosJugadora.jsx', 'utf8')
  assert.match(videos, /fs: 0/)
})
