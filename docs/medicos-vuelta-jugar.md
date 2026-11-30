# Médicos: disponibilidad, vuelta a jugar y números del área

Etapas 1 y 2 de las mejoras de Médicos (noviembre 2026). Complementa `docs/mapa-corporal-medicos.md`. Después siguen
las sugerencias automáticas y la consulta rápida (sin guardar), la ficha de salud única y la subida de informes.

## Etapa 1 (sin cambios en la base)

- En un registro del mapa, **«No puede entrenar ni jugar»** cambia `jugadores.estado` a `lesionado` (y
  `estado_detalle` con zona, lado y observaciones). Es el estado que usan Inicio, Hoy, Plantel y Convocatoria.
  Se tilda solo al elegir «Lesión informada»; destildarlo la deja disponible.
- Solo la ve **Coordinación**: en la base (RLS de `jugadores`) solo Coordinación y Técnica pueden cambiar el estado, y
  Técnica no entra a Médicos. Un usuario médico ve un aviso. Si se suman médicos, hace falta un cambio de base.
- Guardar, borrar, «Marcar como disponible» y el cambio de estado confirman que la base guardó (`.select('id')`) y,
  si no, avisan sin perder lo cargado.
- Textos en femenino, botones Editar/Borrar de 40 px, antecedentes con el color del texto (sin violeta), buscador
  por observaciones, zona y tipo.
- Nutrición vuelve al menú (Coordinación, Médico y Preparación Física; esta última solo lectura). Avisa errores,
  controla peso (20–200 kg) y altura (100–230 cm), guarda el link del informe. Un técnico no la ve.

## Etapa 2 (migración 20261129120000_medicos_vuelta_jugar)

Columnas nuevas en `fichas_medicas` (los registros existentes no cambian):

| Columna | Qué guarda |
|---|---|
| `fase_retorno` | Reposo, Kinesiología, Vuelta parcial o Alta deportiva. Solo en registros del mapa. |
| `fecha_fase` | Desde cuándo está en esa etapa. La app la pone el día que cambia (nunca antes del inicio). |
| `impide_jugar` | Si ese registro la dejó afuera. Queda marcado aunque vuelva: es lo que cuenta los días perdidos. |

La vuelta estimada usa la columna que ya existía, `fecha_estimada_alta`.

Decisiones:
- **Días sin jugar** = desde el inicio del registro hasta el alta deportiva, la resolución o hoy (lo primero).
  Si una jugadora tiene dos situaciones a la vez, los días se cuentan una sola vez.
- Al destildar «No puede entrenar ni jugar» en un registro que la había dejado afuera, la etapa pasa a «Alta
  deportiva» con la fecha de hoy. Elegir «Alta deportiva» destilda la opción (Coordinación la puede volver a tildar).
- Solo se marca `impide_jugar` en el registro que la deja afuera (si ya estaba lesionada por otro, una molestia
  nueva no suma días).
- **Números del área** (Este año / Últimos 90 días / Todo, sobre las jugadoras del filtro): registros, lesiones,
  días sin jugar, afuera hoy, zonas con más registros, por categoría y molestias que se repiten en la misma zona y lado
  (3 o más en 6 meses).
- **Peso durante la lesión**: último peso de Nutrición hasta el inicio contra el último después. Si falta alguno, no
  se muestra.
- La app funciona antes de correr el SQL: detecta si existen las columnas y, si no, no muestra la etapa ni los días.

Lógica: `src/utils/vueltaJugar.js`. Tests: `tests/medicosVueltaJugar.test.mjs`, `tests/medicosVueltaJugar.postgres.mjs`.

## Sugerencias y Consulta rápida (sin cambios en la base, sin IA paga)

Reglas fijas en `src/utils/sugerenciasSalud.js`: miran los datos cargados y devuelven textos ya escritos con **dato,
sugerencia, por qué y fuente** (bibliografía de medicina del deporte, en `FUENTES`). Nunca diagnostican ni indican
tratamientos; siempre dicen que la decisión es del profesional. Las ven Médico, Preparación Física y Coordinación
(los roles de Médicos).

**Sugerencias en la ficha de la jugadora** (de más a menos urgente):
- Molestia repetida en la misma zona y lado (3 o más en 6 meses).
- Dolor escrito en Bienestar («¿Qué parte del cuerpo te duele?», texto libre ubicado por palabras clave) en las
  últimas 2 semanas; pesa más si ya tuvo registros ahí. No aparece si ya hay una situación activa en esa zona.
- Carga de la semana más de 1,5 veces la habitual (ACWR del semáforo de Físico) con una molestia activa.
- Vuelta estimada vencida; más de 21 días sin etapa cargada; alta deportiva hace 21 días o menos.
- Bienestar: sueño malo, fatiga o dolor muscular altos en 3 o más de los últimos 7 días (escala 1 = mejor, 5 = peor).
- Nutrición: estirón de 3 cm o más en unos 6 meses; baja de peso de 5 % o más en 3 a 10 semanas.

**Consulta rápida** (`src/components/ConsultaRapida.jsx`): desde la vista general o la ficha. Se elige la zona en el
mapa y se responden preguntas cortas (cómo empezó, cómo es el dolor, cuándo duele, señales, días, intensidad). Devuelve
señales de alarma (derivar hoy: golpe en la cabeza, no puede apoyar, deformidad, hinchazón rápida tras golpe o torsión,
chasquido o traba de rodilla, dolor punzante en un pique, dolor nocturno de más de una semana, lumbar de más de 2
semanas, intensidad 7 o más), orientación general y qué hacer mientras tanto. **No guarda nada.** Desde la ficha,
«Registrar como molestia» abre el formulario del mapa con la zona y una descripción de lo respondido, y se guarda solo
si se aprieta Guardar.

Tests: `tests/sugerenciasSalud.test.mjs`.
