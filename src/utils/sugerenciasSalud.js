// Sugerencias de salud con fundamento (sin IA paga): reglas fijas que miran los datos cargados y devuelven textos ya
// escritos, con el porqué y la fuente. También la «Consulta rápida», que orienta sobre una molestia SIN guardar nada.
// La usa components/MedicosSection.jsx (ficha de la jugadora) y components/ConsultaRapida.jsx.
// Nunca diagnostica ni indica tratamientos: sugiere qué considerar y cuándo derivar. La decisión es del profesional.
import { LADOS_CORPORALES, ZONAS_CORPORALES, estadoFicha, nombreZona, ubicacionFicha } from './mapaCorporal.js'
import { diasEntre, hoyISO, resumenVuelta, zonasRepetidas } from './vueltaJugar.js'

export const AVISO_SUGERENCIAS = 'Sugerencia automática según los datos cargados. No es un diagnóstico ni reemplaza la evaluación de un profesional.'

// Fuentes (bibliografía publicada y conocida en medicina del deporte).
export const FUENTES = {
  hagglund: 'Hägglund M, Waldén M, Ekstrand J. Previous injury as a risk factor for injury in elite football: a prospective study over two consecutive seasons. Br J Sports Med. 2006;40:767-772.',
  fifa11: 'Soligard T y col. Comprehensive warm-up programme to prevent injuries in young female footballers (FIFA 11+): cluster randomised controlled trial. BMJ. 2008;337:a2469.',
  gabbett: 'Gabbett TJ. The training-injury prevention paradox: should athletes be training smarter and harder? Br J Sports Med. 2016;50:273-280.',
  ardern: 'Ardern CL y col. 2016 Consensus statement on return to sport from the First World Congress in Sports Physical Therapy, Bern. Br J Sports Med. 2016;50:853-864.',
  milewski: 'Milewski MD y col. Chronic lack of sleep is associated with increased sports injuries in adolescent athletes. J Pediatr Orthop. 2014;34:129-133.',
  saw: 'Saw AE, Main LC, Gastin PB. Monitoring the athlete training response: subjective self-reported measures trump commonly used objective measures. Br J Sports Med. 2016;50:281-291.',
  ioc_jovenes: 'Bergeron MF y col. International Olympic Committee consensus statement on youth athletic development. Br J Sports Med. 2015;49:843-851.',
  crecimiento: 'van der Sluis A y col. Sport injuries aligned to peak height velocity in talented pubertal soccer players. Int J Sports Med. 2014;35:351-355.',
  reds: 'Mountjoy M y col. IOC consensus statement on relative energy deficiency in sport (RED-S): 2018 update. Br J Sports Med. 2018;52:687-697.',
  conmocion: 'Patricios JS y col. Consensus statement on concussion in sport: the 6th International Conference on Concussion in Sport, Amsterdam 2022 (y su herramienta de reconocimiento CRT6). Br J Sports Med. 2023;57:695-711.',
  ottawa: 'Stiell IG y col. Reglas de Ottawa para tobillo (Ann Emerg Med. 1992;21:384-390) y rodilla (Ann Emerg Med. 1995;26:405-413): cuándo un golpe o torsión necesita evaluación con imágenes.',
}

const DIA = 86400000
const restar = (hoy, dias) => hoyISO(new Date(new Date(`${hoy}T12:00:00`).getTime() - dias * DIA))
const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const lugar = (zona, lado) => `${nombreZona(zona)}${lado && lado !== 'central' ? ` (${LADOS_CORPORALES[lado]?.toLowerCase()})` : ''}`

// Palabras que la jugadora puede escribir en Bienestar («¿Qué parte del cuerpo te duele?») → zona del mapa.
const PALABRAS_ZONA = [
  [/rodill/, 'rodilla'], [/tobill/, 'tobillo'], [/isquio|femoral|posterior del muslo/, 'isquiotibial'],
  [/cuadri|anterior del muslo/, 'cuadriceps'], [/gemel|pantorr|soleo/, 'pantorrilla'], [/aductor|ingle|pubis/, 'aductor'],
  [/cadera/, 'cadera'], [/glute|cola/, 'gluteo'], [/lumbar|cintura|espalda baja/, 'lumbar'], [/espalda/, 'espalda_alta'],
  [/hombro/, 'hombro'], [/codo/, 'codo'], [/muneca|mano|dedo de la mano/, 'mano'], [/cuello|cervical/, 'cuello'],
  [/talon|planta|pie|empeine/, 'pie'], [/abdom|panza/, 'abdomen'], [/pecho/, 'pecho'],
]
export function zonaDesdeTexto(texto) {
  const t = normalizar(texto)
  return t ? PALABRAS_ZONA.find(([re]) => re.test(t))?.[1] || null : null
}

const sugerencia = (id, nivel, titulo, dato, texto, porque, fuente) => ({ id, nivel, titulo, dato, sugerencia: texto, porque, fuente: FUENTES[fuente] })

// datos: { fichas (de la jugadora), bienestar (últimos 28 días: fecha, sueno, fatiga, dolor_muscular, zona_dolor),
// nutricion (fecha, peso, altura), carga ({ acwr } o null), hoy }. Devuelve las sugerencias de más a menos urgente.
export function sugerenciasJugadora({ fichas = [], bienestar = [], nutricion = [], carga = null, hoy = hoyISO() } = {}) {
  const lista = []
  const activas = fichas.filter((f) => estadoFicha(f) !== 'antecedente')

  // 1) Molestia o lesión repetida en la misma zona.
  for (const r of zonasRepetidas(fichas, hoy)) {
    lista.push(sugerencia(`repetida-${r.zona}-${r.lado}`, 'alerta', `Se repite en ${r.texto}`, `${r.cantidad} registros en 6 meses, el último el ${r.ultima.split('-').reverse().join('/')}.`,
      'Considerar una evaluación de esa zona y sumar trabajo preventivo (fuerza, equilibrio y el calentamiento FIFA 11+) antes de volver a la carga completa.',
      'Haber tenido una lesión en una zona es uno de los factores que más aumenta el riesgo de volver a lesionarse ahí, y el calentamiento preventivo redujo las lesiones en futbolistas jóvenes mujeres.', 'hagglund'))
  }

  // 2) Dolor informado por la jugadora en Bienestar en una zona con antecedentes.
  const recientes = bienestar.filter((b) => b.fecha >= restar(hoy, 13) && b.fecha <= hoy)
  const zonasConHistorial = new Set(fichas.map((f) => ubicacionFicha(f)?.zona).filter(Boolean))
  const dolorPorZona = new Map()
  for (const b of recientes) {
    const z = zonaDesdeTexto(b.zona_dolor)
    if (z) dolorPorZona.set(z, [...(dolorPorZona.get(z) || []), b.fecha])
  }
  for (const [z, fechas] of dolorPorZona) {
    const conHistorial = zonasConHistorial.has(z)
    const activaAhi = activas.some((f) => ubicacionFicha(f)?.zona === z)
    if (activaAhi) continue
    lista.push(sugerencia(`bienestar-${z}`, conHistorial ? 'alerta' : 'atencion', `Informó dolor en ${nombreZona(z)}`,
      `Lo escribió en Bienestar ${fechas.length} ${fechas.length === 1 ? 'vez' : 'veces'} en las últimas 2 semanas${conHistorial ? ', y ya tiene registros en esa zona' : ''}.`,
      'Preguntarle cómo está antes del próximo entrenamiento. Si sigue, usar la Consulta rápida o registrarlo como molestia.',
      'Lo que la jugadora informa de sí misma (dolor, cansancio, sueño) suele anticipar problemas antes que las mediciones de rendimiento.', 'saw'))
  }

  // 3) Carga que subió de golpe con una molestia activa.
  if (carga?.acwr != null && carga.acwr > 1.5 && activas.length) {
    lista.push(sugerencia('carga-alta', 'alerta', 'Carga que subió de golpe con una molestia activa',
      `La carga de la última semana es ${carga.acwr.toFixed(2).replace('.', ',')} veces la habitual (lo esperable es entre 0,8 y 1,3).`,
      'Considerar bajar o repartir la carga de los próximos días hasta que la molestia mejore.',
      'Los aumentos bruscos de carga respecto de lo habitual se asocian con más lesiones; subir de a poco protege.', 'gabbett'))
  }

  // 4) Vuelta a jugar: estimada vencida, situación larga sin etapa, alta reciente.
  for (const f of activas) {
    const r = resumenVuelta(f, hoy)
    const donde = ubicacionFicha(f) ? lugar(ubicacionFicha(f).zona, ubicacionFicha(f).lado) : 'registro sin zona'
    if (r.vueltaVencida) {
      lista.push(sugerencia(`vencida-${f.id}`, 'atencion', `Vuelta estimada vencida: ${donde}`, `Estaba prevista hace ${-r.vueltaEnDias} días.`,
        'Revisar con el profesional cómo sigue y actualizar la etapa y la nueva fecha estimada.',
        'La vuelta al deporte es un proceso por etapas que se decide con criterios, no solo con el paso del tiempo.', 'ardern'))
    }
    const dias = f.fecha ? diasEntre(f.fecha, hoy) : null
    if (dias != null && dias > 21 && !f.fase_retorno) {
      lista.push(sugerencia(`sin-etapa-${f.id}`, 'info', `Lleva ${dias} días sin etapa cargada: ${donde}`, 'No tiene cargada ninguna etapa de vuelta a jugar.',
        'Cargar en qué etapa está (reposo, kinesiología, vuelta parcial o alta) para que todo el cuerpo técnico lo sepa.',
        'Ordenar la vuelta en etapas y compartirla entre profesionales es parte de una vuelta al deporte segura.', 'ardern'))
    }
  }
  for (const f of fichas) {
    if (f.fase_retorno === 'alta' && f.fecha_fase && diasEntre(f.fecha_fase, hoy) <= 21 && diasEntre(f.fecha_fase, hoy) >= 0) {
      const u = ubicacionFicha(f)
      lista.push(sugerencia(`alta-${f.id}`, 'info', `Volvió hace ${diasEntre(f.fecha_fase, hoy)} días${u ? `: ${lugar(u.zona, u.lado)}` : ''}`,
        'Está en las primeras semanas después del alta deportiva.',
        'Seguir de cerca la carga y lo que informa en Bienestar; sumar minutos de a poco antes de un partido completo.',
        'El riesgo de volver a lesionarse es mayor en las semanas siguientes a la vuelta; la progresión gradual lo reduce.', 'ardern'))
    }
  }

  // 5) Bienestar: poco sueño o mucho cansancio varios días (escala 1 = mejor, 5 = peor).
  const semana = bienestar.filter((b) => b.fecha >= restar(hoy, 6) && b.fecha <= hoy)
  const malos = (clave) => semana.filter((b) => Number(b[clave]) >= 4).length
  if (malos('sueno') >= 3) {
    lista.push(sugerencia('sueno', 'atencion', 'Dormió mal varios días', `En ${malos('sueno')} de los últimos 7 días informó sueño malo o muy malo.`,
      'Hablar con ella (y con la familia si hace falta) sobre horarios de descanso, y tenerlo en cuenta en la carga de la semana.',
      'En deportistas adolescentes, dormir poco de forma sostenida se asoció con más lesiones.', 'milewski'))
  }
  if (malos('fatiga') >= 3 || malos('dolor_muscular') >= 3) {
    lista.push(sugerencia('fatiga', 'atencion', 'Cansancio o dolor muscular alto varios días',
      `En los últimos 7 días: ${malos('fatiga')} con fatiga alta y ${malos('dolor_muscular')} con dolor muscular alto.`,
      'Considerar una sesión más liviana o de recuperación y volver a preguntarle en 48 horas.',
      'Lo que la jugadora informa de sí misma reacciona antes que otras mediciones cuando la carga es demasiada.', 'saw'))
  }

  // 6) Crecimiento y peso (Nutrición).
  const conAltura = nutricion.filter((n) => n.altura != null && n.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const ultimaAltura = conAltura.at(-1)
  const altura6m = ultimaAltura && [...conAltura].reverse().find((n) => n.fecha <= restar(ultimaAltura.fecha, 150) && n.fecha >= restar(ultimaAltura.fecha, 240))
  if (ultimaAltura && altura6m && Number(ultimaAltura.altura) - Number(altura6m.altura) >= 3) {
    const cm = Math.round((Number(ultimaAltura.altura) - Number(altura6m.altura)) * 10) / 10
    lista.push(sugerencia('estiron', 'atencion', 'Está creciendo rápido', `Creció ${String(cm).replace('.', ',')} cm en unos 6 meses.`,
      'En esta etapa conviene cuidar los saltos y la carga repetida, y prestar atención a dolores de rodilla, talón o cadera.',
      'Durante el estirón aumentan las lesiones por sobrecarga en jugadoras y jugadores jóvenes.', 'crecimiento'))
  }
  const conPeso = nutricion.filter((n) => n.peso != null && n.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const ultimoPeso = conPeso.at(-1)
  const pesoAntes = ultimoPeso && [...conPeso].reverse().find((n) => n.fecha <= restar(ultimoPeso.fecha, 21) && n.fecha >= restar(ultimoPeso.fecha, 70))
  if (ultimoPeso && pesoAntes) {
    const cambio = (Number(ultimoPeso.peso) - Number(pesoAntes.peso)) / Number(pesoAntes.peso) * 100
    if (cambio <= -5) {
      lista.push(sugerencia('peso-baja', 'alerta', 'Bajó de peso', `Bajó ${Math.abs(cambio).toFixed(1).replace('.', ',')} % en pocas semanas.`,
        'Que lo vea un profesional (médico o nutricionista) y hablar con ella sobre la alimentación con cuidado, sin comentarios sobre el cuerpo.',
        'Comer menos de lo que se gasta afecta la salud, los huesos y el rendimiento, y es frecuente en deportistas mujeres jóvenes.', 'reds'))
    }
  }

  const orden = { alerta: 0, atencion: 1, info: 2 }
  return lista.sort((a, b) => orden[a.nivel] - orden[b.nivel])
}

// ---------- Consulta rápida (no se guarda) ----------

export const PREGUNTAS_CONSULTA = {
  inicio: { titulo: '¿Cómo empezó?', opciones: { golpe: 'Con un golpe', torsion: 'Con una torsión o mal apoyo', sprint: 'En un pique, salto o remate', gradual: 'De a poco', sin_causa: 'Sin causa clara' } },
  tipo: { titulo: '¿Cómo es el dolor?', opciones: { punzante: 'Punzante (como un pinchazo)', sordo: 'Sordo o pesado', tirantez: 'Tirantez', hormigueo: 'Ardor u hormigueo' } },
  cuando: { titulo: '¿Cuándo duele?', multiple: true, opciones: { reposo: 'En reposo', noche: 'De noche', apoyar: 'Al apoyar o caminar', correr: 'Al correr o saltar', despues: 'Después de entrenar' } },
  signos: { titulo: '¿Pasa alguna de estas cosas?', multiple: true, opciones: {
    golpe_cabeza: 'Se golpeó la cabeza o está mareada, confundida o con dolor de cabeza',
    no_apoya: 'No puede apoyar o caminar 4 pasos',
    deformidad: 'Se ve una deformidad',
    hinchazon: 'Se hinchó rápido (en la primera hora)',
    chasquido: 'Sintió o escuchó un chasquido',
    traba: 'La rodilla se traba o «se le va»',
    adormecimiento: 'Adormecimiento, hormigueo o pérdida de fuerza',
    fiebre: 'Fiebre o la zona está caliente y roja',
  } },
}

const MUSCULARES = ['isquiotibial', 'cuadriceps', 'pantorrilla', 'aductor', 'gluteo']
const CRECIMIENTO = { rodilla: 'debajo de la rótula', pie: 'el talón', cadera: 'la cadera o la pelvis' }

// r: { zona, lado, inicio, tipo, cuando: [], signos: [], dias, intensidad (1-10) }. historial: fichas de la jugadora (opcional).
export function evaluarConsulta(r, historial = []) {
  const alarma = [], orientacion = [], mientras = []
  const s = new Set(r.signos || []), c = new Set(r.cuando || [])
  const fuentes = new Set()
  const usar = (f) => { fuentes.add(FUENTES[f]) }

  if (s.has('golpe_cabeza') || r.zona === 'cuello' && r.inicio === 'golpe') {
    alarma.push('Sacarla de la actividad ahora: no vuelve a entrenar ni a jugar hoy, aunque diga que se siente bien. Que la evalúe un profesional hoy y que no quede sola.')
    usar('conmocion')
  }
  if (s.has('no_apoya') && ['tobillo', 'pie', 'rodilla'].includes(r.zona)) { alarma.push('No puede apoyar: derivarla hoy para evaluar si hace falta una radiografía.'); usar('ottawa') }
  if (s.has('deformidad')) alarma.push('Hay una deformidad: inmovilizar como esté, no intentar acomodar y derivar de urgencia.')
  if (s.has('adormecimiento')) alarma.push('Adormecimiento, hormigueo o pérdida de fuerza: derivar hoy a un profesional.')
  if (s.has('fiebre')) alarma.push('Fiebre o zona caliente y roja: que la vea un médico hoy.')
  if (s.has('hinchazon') && ['golpe', 'torsion'].includes(r.inicio)) { alarma.push('Se hinchó rápido después de un golpe o una torsión: derivar hoy para descartar una lesión de ligamento o hueso.'); usar('ottawa') }
  if (r.zona === 'rodilla' && (s.has('chasquido') || s.has('traba'))) alarma.push('Chasquido, traba o sensación de que la rodilla «se va»: no seguir entrenando y derivar para evaluar ligamentos y meniscos.')
  if (MUSCULARES.includes(r.zona) && r.inicio === 'sprint' && (r.tipo === 'punzante' || s.has('chasquido'))) alarma.push('Dolor punzante y repentino en un pique o salto: cortar la actividad y derivar, puede ser una lesión muscular.')
  if ((c.has('noche') || c.has('reposo')) && ['gradual', 'sin_causa'].includes(r.inicio) && Number(r.dias) >= 7) alarma.push('Duele en reposo o de noche desde hace más de una semana sin un golpe: que lo evalúe un médico.')
  if (r.zona === 'lumbar' && Number(r.dias) >= 14) alarma.push('Dolor lumbar de más de 2 semanas en una deportista joven: que lo evalúe un profesional.')
  if (Number(r.intensidad) >= 7) alarma.push(`Dolor ${r.intensidad} sobre 10: no entrenar hoy y derivar.`)

  if (MUSCULARES.includes(r.zona) && (r.tipo === 'tirantez' || r.tipo === 'sordo') && !alarma.length) {
    orientacion.push('Una tirantez o dolor sordo en el músculo, sin un momento claro de lesión, suele corresponder a una sobrecarga o a una molestia muscular leve.')
  }
  if (['gradual', 'sin_causa'].includes(r.inicio) && (c.has('correr') || c.has('despues'))) {
    orientacion.push('Un dolor que aparece de a poco y molesta al correr o después de entrenar suele estar relacionado con la carga (cuánto y cómo viene entrenando).')
    usar('gabbett')
  }
  if (CRECIMIENTO[r.zona] && ['gradual', 'sin_causa'].includes(r.inicio)) {
    orientacion.push(`En edad de crecimiento, el dolor de a poco en ${CRECIMIENTO[r.zona]} al correr o saltar es frecuente y suele estar ligado al crecimiento. Conviene que lo evalúe un profesional; en general no hace falta reposo total sino ajustar la carga.`)
    usar('crecimiento'); usar('ioc_jovenes')
  }
  if (r.zona === 'tobillo' && r.inicio === 'torsion' && !alarma.length) {
    orientacion.push('Las torsiones de tobillo suelen afectar los ligamentos. Si puede apoyar y casi no se hinchó, suele bastar con control y una vuelta gradual.')
    usar('ottawa')
  }
  if (r.tipo === 'hormigueo' && !s.has('adormecimiento')) orientacion.push('El ardor o el hormigueo pueden venir de un nervio: si se repite o aumenta, conviene que lo vea un profesional.')
  const previas = historial.filter((f) => ubicacionFicha(f)?.zona === r.zona)
  if (previas.length) {
    orientacion.push(`Ya tiene ${previas.length} ${previas.length === 1 ? 'registro' : 'registros'} en ${nombreZona(r.zona)}: una molestia en una zona ya lesionada merece más atención.`)
    usar('hagglund')
  }
  if (!orientacion.length && !alarma.length) orientacion.push('Con estos datos no aparece ninguna señal de alarma. Es importante ver cómo evoluciona en los próximos días.')

  if (alarma.length) {
    mientras.push('No entrenar hasta que la evalúe un profesional.')
    mientras.push('Avisar a la familia y dejarlo registrado en la app.')
  } else {
    mientras.push('Evitar los ejercicios que le reproducen el dolor y mantener los que no le duelen.')
    mientras.push('No «jugar con dolor»: si aparece durante el entrenamiento, cortar ese ejercicio.')
    mientras.push('Volver a preguntarle en 48 a 72 horas y pedirle que lo informe en Bienestar.')
    mientras.push('Si sigue más de 3 días, empeora o aparece alguna señal de alarma, registrarlo como molestia y derivarla.')
  }
  return { alarma, orientacion, mientras, nivel: alarma.length ? 'alerta' : orientacion.length > 1 || previas.length ? 'atencion' : 'info', fuentes: [...fuentes].filter(Boolean) }
}

// Texto para el registro si se decide guardarla como molestia (lo que se respondió, sin interpretar).
export function descripcionConsulta(r) {
  const P = PREGUNTAS_CONSULTA
  return [
    P.inicio.opciones[r.inicio] && `Inicio: ${P.inicio.opciones[r.inicio].toLowerCase()}`,
    P.tipo.opciones[r.tipo] && `Dolor: ${P.tipo.opciones[r.tipo].toLowerCase()}`,
    r.cuando?.length && `Duele: ${r.cuando.map((x) => P.cuando.opciones[x]?.toLowerCase()).filter(Boolean).join(', ')}`,
    r.intensidad && `Intensidad ${r.intensidad}/10`,
    r.dias != null && r.dias !== '' && `Hace ${r.dias} ${Number(r.dias) === 1 ? 'día' : 'días'}`,
  ].filter(Boolean).join('. ') + ' (desde Consulta rápida).'
}

export const ZONAS_CONSULTA = ZONAS_CORPORALES
