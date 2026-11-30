// Resumen de salud de una jugadora (arriba de su ficha médica): situación de hoy, cuerpo, bienestar, carga y
// antecedentes en un vistazo. Lógica pura: junta lo que ya se calcula en vueltaJugar.js y sugerenciasSalud.js.
// No diagnostica ni escribe nada; si falta un dato, ese bloque dice «sin datos».
import { estadoFicha, nombreZona, ubicacionFicha, LADOS_CORPORALES } from './mapaCorporal.js'
import { hoyISO, numerosArea, resumenVuelta, textoVuelta, zonasRepetidas } from './vueltaJugar.js'

const DIA = 86400000
const restar = (hoy, dias) => hoyISO(new Date(new Date(`${hoy}T12:00:00`).getTime() - dias * DIA))
const promedio = (lista) => (lista.length ? Math.round((lista.reduce((s, n) => s + n, 0) / lista.length) * 10) / 10 : null)

const lugar = (zona, lado) => `${nombreZona(zona)}${lado && lado !== 'central' ? ` (${LADOS_CORPORALES[lado]?.toLowerCase()})` : ''}`

// Bienestar: escala 1 = mejor, 5 = peor. Semáforo por el peor de los tres promedios.
export const NIVELES_BIENESTAR = { sin_datos: 'Sin datos', bien: 'Bien', atencion: 'Atención', alerta: 'Alerta' }
export function nivelBienestar(p) {
  const valores = [p.sueno, p.fatiga, p.dolor].filter((v) => v != null)
  if (!valores.length) return 'sin_datos'
  const peor = Math.max(...valores)
  return peor >= 4 ? 'alerta' : peor >= 3 ? 'atencion' : 'bien'
}

// Carga reciente (ACWR): 0,8 a 1,3 es lo esperable; arriba de 1,5 sube de golpe.
export function nivelCarga(acwr) {
  if (acwr == null || Number.isNaN(Number(acwr))) return 'sin_datos'
  const n = Number(acwr)
  return n > 1.5 ? 'alta' : n > 1.3 ? 'subiendo' : n < 0.8 ? 'baja' : 'normal'
}
export const NIVELES_CARGA = { sin_datos: 'Sin datos', alta: 'Alta: subió de golpe', subiendo: 'Subiendo', baja: 'Baja', normal: 'Normal' }

// datos: { jugadora ({ id, estado, estado_detalle }), fichas, nutricion ({ fecha, peso, altura }),
// bienestar ({ fecha, sueno, fatiga, dolor_muscular }), carga ({ acwr } o null), hoy }
export function resumenSalud({ jugadora = {}, fichas = [], nutricion = [], bienestar = [], carga = null, hoy = hoyISO() } = {}) {
  // 1) Situación de hoy.
  const abiertas = fichas.filter((f) => estadoFicha(f) !== 'antecedente')
  const activas = abiertas.map((f) => {
    const u = ubicacionFicha(f)
    const r = resumenVuelta(f, hoy)
    return { id: f.id, donde: u ? lugar(u.zona, u.lado) : 'Sin zona clasificada', fase: r.nombreFase, vuelta: textoVuelta(r), vueltaEstimada: f.fecha_estimada_alta || null, vencida: r.vueltaVencida, impideJugar: !!f.impide_jugar }
  })
  const estimadas = activas.map((a) => a.vueltaEstimada).filter(Boolean).sort()
  const situacion = {
    puedeJugar: jugadora.estado !== 'lesionado',
    estado: jugadora.estado || 'disponible',
    detalle: jugadora.estado_detalle || '',
    activas,
    vueltaEstimada: estimadas.at(-1) || null,
    vueltaVencida: activas.some((a) => a.vencida),
  }

  // 2) Cuerpo: último peso y altura, y cómo cambió el peso en los últimos 60 días.
  const conPeso = nutricion.filter((n) => n.peso != null && n.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const conAltura = nutricion.filter((n) => n.altura != null && n.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const ultimoPeso = conPeso.at(-1) || null
  const pesoAntes = ultimoPeso && conPeso.find((n) => n.fecha >= restar(ultimoPeso.fecha, 60) && n.fecha < ultimoPeso.fecha)
  const cambioKg = ultimoPeso && pesoAntes ? Math.round((Number(ultimoPeso.peso) - Number(pesoAntes.peso)) * 10) / 10 : null
  const cambioPct = cambioKg != null ? (cambioKg / Number(pesoAntes.peso)) * 100 : null
  const cuerpo = {
    peso: ultimoPeso ? Number(ultimoPeso.peso) : null,
    fechaPeso: ultimoPeso?.fecha || null,
    altura: conAltura.length ? Number(conAltura.at(-1).altura) : null,
    cambioKg,
    bajaImportante: cambioPct != null && cambioPct <= -5,
  }

  // 3) Bienestar de las últimas 2 semanas.
  const recientes = bienestar.filter((b) => b.fecha >= restar(hoy, 13) && b.fecha <= hoy)
  const prom = {
    sueno: promedio(recientes.map((b) => Number(b.sueno)).filter((n) => n > 0)),
    fatiga: promedio(recientes.map((b) => Number(b.fatiga)).filter((n) => n > 0)),
    dolor: promedio(recientes.map((b) => Number(b.dolor_muscular)).filter((n) => n > 0)),
  }
  const bien = { dias: recientes.length, ...prom, nivel: nivelBienestar(prom) }

  // 4) Carga.
  const cargaResumen = { acwr: carga?.acwr ?? null, nivel: nivelCarga(carga?.acwr) }

  // 5) Antecedentes: últimos 12 meses y zonas que se repiten.
  const propias = fichas.map((f) => ({ ...f, jugador_id: jugadora.id }))
  const n = numerosArea(propias, [{ id: jugadora.id, estado: jugadora.estado }], { desde: restar(hoy, 365), hasta: hoy })
  const antecedentes = {
    lesiones: n.lesiones,
    molestias: n.molestias,
    diasSinJugar: n.diasPerdidos,
    repetidas: zonasRepetidas(propias, hoy).map((z) => ({ texto: z.texto, cantidad: z.cantidad })),
  }

  return { situacion, cuerpo, bienestar: bien, carga: cargaResumen, antecedentes }
}
