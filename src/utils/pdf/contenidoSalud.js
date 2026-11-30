// Qué muestran los informes de salud (de una jugadora y del área de Médicos), separado del dibujo para poder probarlo.
// Reúne lo que ya calculan utils/resumenSalud.js, utils/vueltaJugar.js y utils/mapaCorporal.js; no inventa números.
// Son documentos CONFIDENCIALES (uso interno): incluyen las observaciones escritas por el médico. Diseño: docs/pdf-estilo.md.
import { ESTADOS_CORPORALES, LADOS_CORPORALES, estadoFicha, nombreTipo, nombreZona, ubicacionFicha } from '../mapaCorporal.js'
import { hoyISO, numerosArea, pesoDuranteLesion, resumenVuelta, textoVuelta } from '../vueltaJugar.js'
import { formatoNumero } from './estilo.js'

const DIA = 86400000
// aaaa-mm-dd → dd/mm/aaaa, sin pasar por la zona horaria.
export function fechaISOaCorta(iso) {
  const [a, m, d] = String(iso || '').slice(0, 10).split('-')
  return a && m && d ? `${d}/${m}/${a}` : ''
}
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
const lugar = (zona, lado) => `${nombreZona(zona)}${lado && lado !== 'central' ? ` (${LADOS_CORPORALES[lado]?.toLowerCase()})` : ''}`
const porApellido = (a, b) => `${a.apellido || ''} ${a.nombre || ''}`.localeCompare(`${b.apellido || ''} ${b.nombre || ''}`, 'es')
export const nombreCompleto = (j) => [j?.apellido, j?.nombre].filter(Boolean).join(', ')

export const PERIODOS_INFORME = { anio: 'Este año', '90': 'Últimos 90 días', todo: 'Todo el historial' }
export function desdePeriodo(periodo, hoy = hoyISO()) {
  if (periodo === 'anio') return `${hoy.slice(0, 4)}-01-01`
  if (periodo === '90') return hoyISO(new Date(new Date(`${hoy}T12:00:00`).getTime() - 90 * DIA))
  return undefined
}

// ---------- Informe de salud de una jugadora ----------
// jugadora: fila de jugadores. fichas: sus registros médicos. resumen: salida de resumenSalud(). nutricion:
// [{ fecha, peso, altura }]. disponibilidad: salida de resumenDisponibilidad() o null.
export function datosInformeJugadora({ jugadora = {}, fichas = [], resumen, nutricion = [], disponibilidad = null, hoy = hoyISO() } = {}) {
  const s = resumen.situacion, a = resumen.antecedentes, c = resumen.cuerpo
  const abiertas = s.activas.length

  const tarjetas = [
    { etiqueta: 'Hoy', estado: s.puedeJugar ? (abiertas ? 'amarillo' : 'verde') : 'rojo', valor: s.puedeJugar ? 'Puede jugar' : 'No juega',
      nota: abiertas ? plural(abiertas, 'situación abierta', 'situaciones abiertas') : 'Sin situaciones abiertas', destacada: !s.puedeJugar },
    { etiqueta: 'Para entrenar', valor: disponibilidad?.etiqueta || 'Sin cargar',
      nota: disponibilidad?.vueltaEstimada && disponibilidad.nivel !== 'normal' ? `Vuelve ${fechaISOaCorta(disponibilidad.vueltaEstimada)}` : disponibilidad?.nota || 'Disponibilidad del cuerpo técnico' },
    { etiqueta: 'Lesiones (12 meses)', valor: String(a.lesiones), nota: plural(a.molestias, 'molestia', 'molestias') },
    { etiqueta: 'Días sin jugar (12 meses)', valor: String(a.diasSinJugar), nota: 'Días en que no pudo jugar' },
  ]

  const situacion = s.activas.map((x) => ({
    titulo: x.donde,
    detalle: [x.fase ? `Etapa: ${x.fase}` : 'Sin etapa cargada', x.vuelta, x.impideJugar ? 'No puede entrenar ni jugar' : ''].filter(Boolean).join(' · '),
    vencida: x.vencida,
  }))

  const cuerpo = { tarjetas: [], aviso: '' }
  if (c.peso != null) cuerpo.tarjetas.push({ etiqueta: 'Peso', valor: formatoNumero(c.peso, 1), unidad: 'kg', nota: c.fechaPeso ? `Medido el ${fechaISOaCorta(c.fechaPeso)}` : '' })
  if (c.altura != null) cuerpo.tarjetas.push({ etiqueta: 'Altura', valor: formatoNumero(c.altura, 0), unidad: 'cm' })
  if (c.cambioKg != null) cuerpo.tarjetas.push({ etiqueta: 'Cambio de peso (2 meses)', valor: `${c.cambioKg > 0 ? '+' : ''}${formatoNumero(c.cambioKg, 1)}`, unidad: 'kg', nota: c.bajaImportante ? 'Baja importante' : 'Sin cambios importantes', destacada: c.bajaImportante })
  if (c.bajaImportante) cuerpo.aviso = 'Bajó de peso 5 % o más en pocas semanas: conviene que lo vea un profesional.'

  const ordenadas = [...fichas].sort((x, y) => String(y.fecha || '').localeCompare(String(x.fecha || '')))
  const historial = ordenadas.map((f) => {
    const u = ubicacionFicha(f)
    const r = resumenVuelta(f, hoy)
    const abierta = estadoFicha(f) !== 'antecedente'
    const peso = f.impide_jugar || f.tipo_incidencia === 'lesion_informada' ? pesoDuranteLesion(f, nutricion) : null
    const detalle = [
      f.tipo_incidencia ? nombreTipo(f.tipo_incidencia) : 'Registro anterior',
      ESTADOS_CORPORALES[f.estado_seguimiento] || (f.recuperado ? 'Resuelta' : 'En seguimiento'),
      f.fecha_resolucion ? `Resuelta el ${fechaISOaCorta(f.fecha_resolucion)}` : '',
      textoVuelta(r),
      !u ? 'Sin zona clasificada' : '',
      peso ? `Peso ${formatoNumero(peso.antes, 1)} → ${formatoNumero(peso.despues, 1)} kg` : '',
      f.link_informe ? 'Tiene informe adjunto en la ficha' : '',
    ].filter(Boolean).join(' · ')
    return {
      titulo: `${fechaISOaCorta(f.fecha) || 'Sin fecha'} · ${u ? lugar(u.zona, u.lado) : 'Zona sin clasificar'}`,
      detalle,
      texto: String(f.descripcion || '').trim(),
      abierta,
      grave: abierta && f.tipo_incidencia === 'lesion_informada',
    }
  })

  const repetidas = a.repetidas.map((r) => `${r.texto}: ${plural(r.cantidad, 'vez', 'veces')} en los últimos 6 meses`)
  return {
    nombre: nombreCompleto(jugadora),
    detalle: [jugadora.posicion, jugadora.dorsal ? `Dorsal ${jugadora.dorsal}` : '', 'Informe de salud'].filter(Boolean).join(' · '),
    tarjetas, situacion, cuerpo, historial, repetidas,
  }
}

// ---------- Informe médico del área ----------
// jugadores: las del filtro de la pantalla (con categorias.nombre). fichas: todas las de esas jugadoras.
export function datosInformeArea({ fichas = [], jugadores = [], periodo = 'anio', hoy = hoyISO() } = {}) {
  const desde = desdePeriodo(periodo, hoy)
  const n = numerosArea(fichas, jugadores, { desde, hasta: hoy })
  const nombreDe = new Map(jugadores.map((j) => [j.id, j]))

  const tarjetas = [
    { etiqueta: 'Registros', valor: String(n.registros), nota: PERIODOS_INFORME[periodo] || '' },
    { etiqueta: 'Lesiones', valor: String(n.lesiones), nota: plural(n.molestias, 'molestia', 'molestias') },
    { etiqueta: 'Días sin jugar', valor: String(n.diasPerdidos), nota: n.promedioDiasPorLesion != null ? `${n.promedioDiasPorLesion} de promedio por situación` : 'Sin situaciones que la dejaron afuera', destacada: true },
    { etiqueta: 'Afuera hoy', valor: String(n.afuera), nota: 'Marcadas como lesionadas' },
  ]

  const zonas = n.porZona.slice(0, 8).map((z) => [z.zona, String(z.cantidad)])
  const categorias = n.porCategoria.map((c) => [c.categoria, String(c.registros), String(c.diasPerdidos)])
  const repetidas = n.repetidas.map((r) => [nombreCompleto(nombreDe.get(r.jugador_id)) || 'Jugadora', r.texto, String(r.cantidad), fechaISOaCorta(r.ultima)])

  const afuera = jugadores.filter((j) => j.estado === 'lesionado').sort(porApellido).map((j) => {
    const activas = fichas.filter((f) => f.jugador_id === j.id && estadoFicha(f) !== 'antecedente')
    const principal = activas.find((f) => f.impide_jugar) || activas[0] || null
    const r = principal ? resumenVuelta(principal, hoy) : null
    const vuelta = activas.map((f) => f.fecha_estimada_alta).filter(Boolean).sort().at(-1) || null
    return [
      nombreCompleto(j), j.categorias?.nombre || '—', r?.nombreFase || 'Sin etapa',
      vuelta ? fechaISOaCorta(vuelta) : '—', r?.diasAfuera != null ? String(r.diasAfuera) : '—',
    ]
  })
  return { periodo: PERIODOS_INFORME[periodo] || '', tarjetas, zonas, categorias, repetidas, afuera }
}
