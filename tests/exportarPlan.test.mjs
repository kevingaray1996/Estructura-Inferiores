// Etapa 6, exportar a MP4: el plan de cuadros (pausas con el cuadro congelado y la animación siguiendo, cámara lenta,
// placa de inicio, sonido solo a velocidad normal) y el desfase guardado por partido y archivo. Lógica pura.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DURACION_PLACA, FPS, cuadrosDeClip, desfaseGuardado, guardarDesfase, moverDesfase, nombreArchivo, planExportacion, textoRestante, tiempoRestante,
} from '../src/utils/analisis/exportar/plan.js'

const cerca = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`)

test('clip sin dibujos: un cuadro cada 1/30 s del inicio al fin, todo con sonido', () => {
  const { cuadros, sonido } = cuadrosDeClip({ inicio: 10, fin: 12 })
  assert.equal(cuadros.length, 2 * FPS)
  cerca(cuadros[1].t - cuadros[0].t, 1 / FPS)
  assert.ok(cuadros.every((c) => c.pausa === null && c.lento === null))
  assert.deepEqual(sonido, [{ desde: 10, hasta: 12, salida: 0 }])
})

test('pausa: el mismo cuadro repetido durante la pausa, con la animación siguiendo; el sonido se corta', () => {
  const clip = { inicio: 10, fin: 12, dibujo: { pausas: [{ id: 'p1', t: 11, duracion: 3 }] } }
  const { cuadros, sonido } = cuadrosDeClip(clip)
  assert.equal(cuadros.length, 2 * FPS + 3 * FPS, '2 s de clip + 3 s de pausa')
  const enPausa = cuadros.filter((c) => c.pausa)
  assert.equal(enPausa.length, 3 * FPS)
  assert.ok(enPausa.every((c) => c.t === 11), 'Cuadro congelado en el instante de la pausa')
  assert.deepEqual([enPausa[0].pausa.transcurrido, enPausa[1].pausa.transcurrido], [0, 1 / FPS].map((v) => Math.round(v * 1e6) / 1e6))
  cerca(enPausa[enPausa.length - 1].pausa.transcurrido, 3 - 1 / FPS, 1e-5)
  // Antes de la pausa avanza normal y el cuadro justo anterior no pasa de largo la pausa.
  const antes = cuadros.slice(0, cuadros.indexOf(enPausa[0]))
  assert.ok(antes.every((c) => c.t < 11))
  assert.equal(sonido.length, 2)
  assert.deepEqual([sonido[0].desde, sonido[0].hasta, sonido[0].salida], [10, 11, 0])
  cerca(sonido[1].desde, 11); cerca(sonido[1].salida, 1 + 3, 1e-5)
  // Una pausa que no cae justo en un cuadro igual se respeta (el cuadro se clava en su instante).
  const rara = cuadrosDeClip({ inicio: 10, fin: 11, dibujo: { pausas: [{ id: 'p', t: 10.517, duracion: 1 }] } })
  assert.equal(rara.cuadros.filter((c) => c.pausa).length, FPS)
  assert.ok(rara.cuadros.filter((c) => c.pausa).every((c) => c.t === 10.517))
})

test('cámara lenta: el tramo dura el doble a 0,5x (y cuatro veces a 0,25x) y va sin sonido', () => {
  const clip = { inicio: 0, fin: 4, dibujo: { lentos: [{ id: 'l1', desde: 1, hasta: 2, velocidad: 0.5 }, { id: 'l2', desde: 3, hasta: 3.5, velocidad: 0.25 }] } }
  const { cuadros, sonido } = cuadrosDeClip(clip)
  const lentos05 = cuadros.filter((c) => c.lento === 0.5), lentos025 = cuadros.filter((c) => c.lento === 0.25)
  assert.equal(lentos05.length, 2 * FPS)
  assert.equal(lentos025.length, 2 * FPS)
  assert.equal(cuadros.length, 2.5 * FPS + 2 * FPS + 2 * FPS, '2,5 s normales + 1 s a 0,5x + 0,5 s a 0,25x')
  cerca(lentos05[1].t - lentos05[0].t, 0.5 / FPS)
  assert.deepEqual(sonido.map((s) => [s.desde, Math.round(s.hasta * 1000) / 1000]), [[0, 1], [2, 3], [3.5, 4]])
  // Sin dibujos (opción apagada): sin pausas ni cámara lenta.
  const sin = cuadrosDeClip(clip, { conLentos: false })
  assert.equal(sin.cuadros.length, 4 * FPS)
})

test('plan completo: placa de inicio, clips seguidos y sonido en el segundo del MP4 donde va', () => {
  const clips = [
    { inicio: 10, fin: 12, dibujo: { pausas: [{ id: 'p', t: 11, duracion: 2 }] } },
    { inicio: 50, fin: 51 },
  ]
  const plan = planExportacion(clips, { placa: true })
  assert.equal(plan.placa, DURACION_PLACA * FPS)
  assert.equal(plan.clips[0].desde, plan.placa)
  assert.equal(plan.clips[1].desde, plan.placa + 4 * FPS)
  assert.equal(plan.total, plan.placa + 4 * FPS + FPS)
  cerca(plan.duracion, 2.5 + 4 + 1)
  cerca(plan.clips[1].sonido[0].salida, 2.5 + 4)
  assert.equal(planExportacion(clips, { placa: false, dibujos: false }).total, 3 * FPS)
})

test('progreso, desfase por partido y archivo, y nombre del archivo', () => {
  assert.equal(tiempoRestante(0, 100, 0), null)
  assert.equal(tiempoRestante(50, 100, 10), 10)
  assert.equal(tiempoRestante(100, 100, 10), 0)
  assert.equal(textoRestante(null), 'calculando…')
  assert.equal(textoRestante(42), '42 s')
  assert.equal(textoRestante(125), '2 min 05 s')
  assert.equal(moverDesfase(0, -0.1), -0.1)
  assert.equal(moverDesfase(1.2, 1), 2.2)
  const datos = new Map()
  const almacen = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) }
  const archivo = { name: 'partido.mp4', size: 3_000_000_000 }
  assert.equal(desfaseGuardado('p1', archivo, almacen), 0)
  guardarDesfase('p1', archivo, 12.34, almacen)
  assert.equal(desfaseGuardado('p1', archivo, almacen), 12.3)
  assert.equal(desfaseGuardado('p1', { ...archivo, size: 1 }, almacen), 0, 'Otro archivo, otro desfase')
  assert.equal(desfaseGuardado('p2', archivo, almacen), 0)
  assert.equal(nombreArchivo('Salidas: 1/2 "buenas"', new Date(2026, 10, 28)), 'Salidas 1 2 buenas (2026-11-28).mp4')
})
