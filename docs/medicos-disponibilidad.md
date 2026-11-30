# Médicos · Disponibilidad para entrenar

Para que el director técnico (y todo el cuerpo técnico) arme el entrenamiento sabiendo con quién cuenta, sin ver
nada clínico.

## Qué ve el cuerpo técnico
Una de 4 opciones por jugadora:

| Opción | Significa |
| --- | --- |
| Entrena normal | Hace todo con el grupo |
| Entrena con límites | Con el grupo, con restricciones (van en la nota) |
| Solo trabajo aparte | Gimnasio, kinesiología o trabajo individual |
| No entrena | No participa |

Más una **nota corta** (hasta 140 letras, para el entrenador: «sin contacto», «máximo 30 minutos») y la **vuelta
estimada**. Se muestra en **Hoy** («Para entrenar hoy»), **Convocatoria** y **Perfil** (pestaña Datos). Avisa si
cambió hace poco, si la vuelta estimada ya pasó o si hace más de 14 días que nadie la actualiza.

No ve: diagnóstico, zona del cuerpo, informes, peso ni bienestar.

## Quién la carga
Médico, preparador físico y coordinación, desde la ficha médica de la jugadora (bloque «Disponibilidad para
entrenar»). Si la jugadora tiene una etapa de vuelta cargada, la app sugiere el nivel (reposo → No entrena,
kinesiología → Solo trabajo aparte, vuelta parcial → Con límites, alta → Entrena normal) y la vuelta estimada.
Se puede cambiar antes de guardar.

## Base de datos
Tabla `public.disponibilidad_jugadoras` (una fila por jugadora). Permisos: leen coordinación, técnico, médico y
preparador físico; escriben coordinación, médico y preparador físico. Cuentas de jugadoras y `anon`: nada.
El diagnóstico sigue solo en `fichas_medicas`; esta tabla no lo copia.

- Migración: `supabase/migrations/20261130120000_disponibilidad_jugadoras.sql`
- Reversión: `supabase/rollback/20261130120000_disponibilidad_jugadoras.sql`
- Verificación: `supabase/verification/20261130_disponibilidad_jugadoras.sql`
- Test: `tests/disponibilidadJugadoras.postgres.mjs`

La app funciona antes de correr el SQL: la ficha avisa que todavía no está activada y Hoy, Convocatoria y Perfil no
muestran nada.
