// Sugerencias de salud con fundamento y Consulta rápida (src/utils/sugerenciasSalud.js). Reglas fijas, sin IA paga:
// cada sugerencia trae dato, sugerencia, porqué y fuente; la consulta no guarda nada. Datos inventados.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FUENTES, descripcionConsulta, evaluarConsulta, sugerenciasJugadora, zonaDesdeTexto } from '../src/utils/sugerenciasSalud.js'

const HOY = '2026-11-29'
const molestia = (fecha, extra = {}) => ({ id: fecha, jugador_id: 'a', fecha, zona_corporal: 'tobillo', lateralidad: 'derecha', tipo_incidencia: 'molestia', estado_seguimiento: 'resuelta', recuperado: true, fecha_resolucion: fecha, ...extra })
const ids = (lista) => lista.map((s) => s.id)

test('Cada sugerencia trae dato, sugerencia, porqué y fuente; de más a menos urgente', () => {
  const lista = sugerenciasJugadora({
    fichas: [molestia('2026-07-01'), molestia('2026-09-01'), molestia('2026-11-20')],
    bienestar: [{ fecha: '2026-11-28', sueno: 4 }, { fecha: '2026-11-27', sueno: 5 }, { fecha: '2026-11-25', sueno: 4 }],
    hoy: HOY,
  })
  assert.deepEqual(ids(lista), ['repetida-tobillo-derecha', 'sueno'])
  for (const s of lista) for (const campo of ['titulo', 'dato', 'sugerencia', 'porque', 'fuente']) assert.ok(s[campo], `${s.id}: ${campo}`)
  assert.equal(lista[0].fuente, FUENTES.hagglund)
  assert.equal(sugerenciasJugadora({ hoy: HOY }).length, 0, 'Sin datos, sin sugerencias')
})

test('Bienestar: el dolor que escribe la jugadora se ubica en el mapa y pesa más si ya tuvo algo ahí', () => {
  assert.equal(zonaDesdeTexto('Me duele la RODILLA izquierda'), 'rodilla')
  assert.equal(zonaDesdeTexto('isquios'), 'isquiotibial')
  assert.equal(zonaDesdeTexto('espalda baja'), 'lumbar')
  assert.equal(zonaDesdeTexto('nada'), null)
  const conHistorial = sugerenciasJugadora({ fichas: [molestia('2026-03-01')], bienestar: [{ fecha: '2026-11-26', zona_dolor: 'el tobillo' }], hoy: HOY })
  assert.equal(conHistorial[0].id, 'bienestar-tobillo')
  assert.equal(conHistorial[0].nivel, 'alerta')
  // Si ya hay una situación activa en esa zona, no se repite el aviso.
  const activa = sugerenciasJugadora({ fichas: [molestia('2026-11-20', { estado_seguimiento: 'seguimiento', recuperado: false, fecha_resolucion: null })], bienestar: [{ fecha: '2026-11-26', zona_dolor: 'tobillo' }], hoy: HOY })
  assert.ok(!ids(activa).includes('bienestar-tobillo'))
})

test('Carga alta con molestia activa, vuelta vencida, sin etapa, alta reciente, estirón y baja de peso', () => {
  const activa = molestia('2026-10-20', { id: 'x', estado_seguimiento: 'seguimiento', recuperado: false, fecha_resolucion: null, fecha_estimada_alta: '2026-11-20' })
  const r = ids(sugerenciasJugadora({ fichas: [activa], carga: { acwr: 1.7 }, hoy: HOY }))
  assert.deepEqual(r, ['carga-alta', 'vencida-x', 'sin-etapa-x'])
  assert.deepEqual(ids(sugerenciasJugadora({ fichas: [activa], carga: { acwr: 1.2 }, hoy: HOY })).includes('carga-alta'), false)
  const alta = molestia('2026-10-01', { id: 'y', fase_retorno: 'alta', fecha_fase: '2026-11-19', impide_jugar: true })
  assert.deepEqual(ids(sugerenciasJugadora({ fichas: [alta], hoy: HOY })), ['alta-y'])
  const nutricion = [{ fecha: '2026-05-20', altura: 158, peso: 55 }, { fecha: '2026-10-01', peso: 55 }, { fecha: '2026-11-25', altura: 161.5, peso: 52 }]
  const n = sugerenciasJugadora({ nutricion, hoy: HOY })
  assert.deepEqual(ids(n), ['peso-baja', 'estiron'])
  assert.match(n[1].dato, /3,5 cm/)
})

test('Consulta rápida: señales de alarma y cuándo derivar', () => {
  const cabeza = evaluarConsulta({ zona: 'cuello', lado: 'central', inicio: 'golpe', tipo: 'sordo', signos: ['golpe_cabeza'], cuando: [] })
  assert.match(cabeza.alarma[0], /no vuelve a entrenar ni a jugar hoy/)
  assert.ok(cabeza.fuentes.includes(FUENTES.conmocion))
  assert.equal(cabeza.nivel, 'alerta')
  assert.match(cabeza.mientras[0], /No entrenar hasta que la evalúe un profesional/)
  const tobillo = evaluarConsulta({ zona: 'tobillo', lado: 'derecha', inicio: 'torsion', tipo: 'punzante', signos: ['no_apoya'], cuando: ['apoyar'] })
  assert.match(tobillo.alarma.join(' '), /radiografía/)
  assert.ok(tobillo.fuentes.includes(FUENTES.ottawa))
  const sprint = evaluarConsulta({ zona: 'isquiotibial', lado: 'izquierda', inicio: 'sprint', tipo: 'punzante', signos: [], cuando: ['correr'] })
  assert.match(sprint.alarma.join(' '), /lesión muscular/)
  assert.equal(evaluarConsulta({ zona: 'rodilla', lado: 'derecha', inicio: 'gradual', tipo: 'sordo', signos: [], cuando: [], intensidad: 8 }).nivel, 'alerta')
})

test('Consulta rápida: orientación general sin diagnóstico, crecimiento, antecedentes y descripción para registrar', () => {
  const muscular = evaluarConsulta({ zona: 'pantorrilla', lado: 'derecha', inicio: 'gradual', tipo: 'tirantez', signos: [], cuando: ['despues'], intensidad: 3 })
  assert.equal(muscular.alarma.length, 0)
  assert.match(muscular.orientacion.join(' '), /sobrecarga/)
  assert.match(muscular.mientras.join(' '), /No «jugar con dolor»/)
  const rodilla = evaluarConsulta({ zona: 'rodilla', lado: 'izquierda', inicio: 'gradual', tipo: 'sordo', signos: [], cuando: ['correr'] }, [molestia('2026-05-01', { zona_corporal: 'rodilla' })])
  assert.match(rodilla.orientacion.join(' '), /debajo de la rótula/)
  assert.match(rodilla.orientacion.join(' '), /Ya tiene 1 registro en Rodillas/)
  assert.ok(rodilla.fuentes.includes(FUENTES.crecimiento))
  for (const texto of [...muscular.orientacion, ...rodilla.orientacion]) assert.doesNotMatch(texto, /tenés un|es un desgarro|diagnóstico:/i)
  assert.equal(descripcionConsulta({ inicio: 'gradual', tipo: 'tirantez', cuando: ['correr', 'despues'], intensidad: 4, dias: '3' }),
    'Inicio: de a poco. Dolor: tirantez. Duele: al correr o saltar, después de entrenar. Intensidad 4/10. Hace 3 días (desde Consulta rápida).')
})

test('Pantallas: la consulta no toca la base; las sugerencias se ven en la ficha de Médicos', () => {
  const consulta = readFileSync('src/components/ConsultaRapida.jsx', 'utf8')
  assert.doesNotMatch(consulta, /supabase/)
  assert.match(consulta, /No se guarda nada/)
  const med = readFileSync('src/components/MedicosSection.jsx', 'utf8')
  assert.match(med, /sugerenciasJugadora\(/)
  assert.match(med, /Consulta rápida \(no se guarda\)/)
  assert.match(med, /setDescripcion\(descripcionConsulta\(r\)\)/, 'Registrar abre el formulario completo, sin guardar solo')
})
