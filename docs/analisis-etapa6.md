# Análisis etapa 6: exportar a MP4 y compartir con las jugadoras

## Parte A: exportar a MP4

### Técnica

Se usa la librería **mediabunny** (versión fija 1.66.0, licencia MPL-2.0, sin dependencias de código), que trabaja
sobre **WebCodecs**, los decodificadores y codificadores de video del navegador.

- **Archivos grandes (2 a 4 GB):** mediabunny lee el archivo del partido de a pedazos (`BlobSource` sobre el `File`
  elegido). Primero lee el índice del MP4/MOV/MKV y después solo los pedazos de cada clip. El partido nunca se carga
  entero en memoria y nunca sale de la compu.
- **Velocidad:** WebCodecs usa la placa de video, así que decodificar y codificar H.264 es varias veces más rápido que
  en software.
- **Por qué no ffmpeg.wasm:** tiene que copiar el archivo adentro de su memoria (con un tope de 2 a 4 GB, justo el
  tamaño de un partido) y codifica por software, unas 5 a 10 veces más lento.
- **Por qué no un demuxer propio:** leer el índice de un MP4 a mano es mucho código y no serviría para MKV o MOV.
- **Salida:** MP4 con H.264, 720p o 1080p, 30 cuadros por segundo; audio AAC opcional.
  - En Chrome y Edge se elige primero dónde guardar el archivo y se va escribiendo directo en el disco (la memoria no
    crece aunque la playlist sea larga).
  - Si el navegador no permite elegir dónde guardar, se arma en memoria y se descarga al final (con aviso si es largo).
- **Qué hace falta:** Chrome o Edge actualizados en la compu. Antes de empezar se pregunta al navegador si puede
  codificar H.264 (`canEncodeVideo('avc')`). Si no puede, se avisa: «Para exportar usá Chrome o Edge actualizados en
  la compu».

### Cómo se arma el video (plan de cuadros)

Es lógica pura y probada (`src/utils/analisis/exportar/plan.js`). Para cada clip, en orden, el plan dice qué cuadro
del clip (tiempo de YouTube) va en cada cuadro del MP4 y con qué estado de animación:

- **Placa de inicio** (opcional): 2,5 s con el escudo y el nombre de la playlist.
- **Tramo normal:** cada cuadro del MP4 avanza 1/30 s del clip.
- **Cámara lenta:** avanza `velocidad`/30 s por cuadro (0,5x hace el tramo el doble de largo).
- **Pausa:** el mismo cuadro del clip se repite durante su duración. La animación de los dibujos sigue con lo que va
  de pausa, igual que en la app.
- Sobre cada cuadro se dibuja:
  - el zoom de cámara (que agranda también los dibujos);
  - los dibujos, con la misma `escenaEn` y la misma capa SVG del reproductor;
  - el subtítulo;
  - el rótulo «Clip 2/8 · Salida · vs Estrella del Sur» (opcional);
  - el escudo chico en una esquina (opcional).
- **Sonido** (opcional, apagado por defecto): se copia el audio del archivo solo en los tramos a velocidad normal.
  En las pausas y la cámara lenta va silencio.

### Sincronización (desfase)

- El archivo del partido puede no arrancar en el mismo segundo que el video de YouTube. Entonces:
  `tiempo en el archivo = tiempo en YouTube + desfase`.
- Al elegir el archivo se muestran lado a lado un cuadro del archivo y el mismo momento en YouTube (el primer clip de
  ese partido). Con ±1 s y ±0,1 s se corre el archivo hasta que coincidan.
- El desfase se guarda en el navegador por partido y por archivo (nombre y tamaño). El archivo está en esa compu, así
  que el desfase tiene sentido en esa compu. No hace falta tocar la base.
- La próxima vez que se elige el mismo archivo, el desfase ya viene puesto.

## Parte B: compartir con las jugadoras

### Modelo de datos (SQL: `supabase/migrations/20261128120000_compartir_playlists.sql`)

No se modifica ni se mueve ningún dato existente. Solo se crean tablas, funciones y una tarea de pg_cron nuevas.

| Tabla | Qué guarda |
|---|---|
| `analisis_asignaciones` | Una por cada vez que se comparte: la playlist, la categoría, el nombre, el mensaje (hasta 200), si muestra las notas (apagado por defecto), cuándo vence, si manda el recordatorio y la **foto de los clips** de ese momento (hasta 200). También quién la compartió, cuándo y si se cerró antes. |
| `analisis_asignacion_jugadoras` | A qué jugadoras va (siempre de la categoría de la playlist). |
| `analisis_asignacion_vistas` | Qué clip vio cada jugadora: la primera y la última vez, y cuántas veces. |

- **Foto de los clips:** cada clip guarda el id del clip de la playlist, la acción y el espejo, el video de YouTube,
  el inicio y el fin, la etiqueta, el partido, el minuto, la nota y si va con dibujos.
  - La acción, el espejo, la nota y «con dibujos» los copia la base de la playlist (no los manda la pantalla).
  - Los dibujos se leen en el momento de mirar, así que una corrección del dibujo llega a las jugadoras.
  - Si después se cambia la playlist, lo compartido no cambia. Para mandar la versión nueva, se comparte de nuevo.
- **Vencimiento:** 3, 7 (por defecto), 14 o 30 días, o una fecha. Vence al final de ese día, a las 23:59 de
  Argentina. Coordinación puede cerrarla antes.
- **Grupos:** «Arqueras», «Defensoras», «Volantes» y «Delanteras» salen de la posición del plantel (las mismas
  equivalencias que el Plantel). La pantalla resuelve el grupo a una lista de jugadoras, y la base guarda la lista.
- **Seguridad de las tablas nuevas:**
  - RLS activado y forzado.
  - Nada para anon.
  - authenticated solo puede **leer**, y solo quien puede ver las playlists de esa categoría (coordinación: todas;
    técnica: la suya).
  - Red RESTRICTIVE `sin_cuentas_jugadoras` en las tres tablas.
  - Nadie escribe directo: todo pasa por funciones.
- **Las tablas de Análisis de siempre no cambian:** siguen cerradas para las jugadoras.

### Funciones del cuerpo técnico

| Función | Quién | Qué hace |
|---|---|---|
| `analisis_compartir_playlist(playlist, jugadoras[], vence_en, mensaje, mostrar_notas, recordar, clips)` | solo `puede_administrar_analisis()` | Valida todo (playlist, jugadoras de su categoría, vencimiento futuro y de hasta 60 días, clips de esa playlist), guarda la asignación y deja el aviso push en la cola de avisos. Devuelve el id. |
| `analisis_cerrar_asignacion(id)` | solo `puede_administrar_analisis()` | La cierra antes de tiempo: deja de verse en ese momento. |
| `analisis_seguimiento_playlist(playlist)` | quien puede ver esa playlist | Las asignaciones con, por jugadora: si la vio, cuántos clips vio de cuántos y cuándo fue la última vez. |

### Funciones que usa la jugadora (lo único que ve)

Todas son `SECURITY DEFINER`. Arrancan con `portal_privado.jugadora_activa()`: la identidad sale de la cuenta del
usuario logueado, nunca de un parámetro, y una cuenta desactivada no ve nada. Además, solo devuelven asignaciones que
cumplen **todo** esto: son de ella, no vencieron y no se cerraron.

- **`portal_videos()` → lista.** Por cada asignación: `id`, `nombre`, `mensaje`, `vence_en`, `clips` (cantidad) y
  `vistos` (cuántos vio ella). Nada más.
- **`portal_video(id)` → objeto:**
  - `nombre`, `mensaje`, `vence_en`;
  - `marca`: «Martina G.», su propio nombre para la marca de agua;
  - `clips`: por cada clip, `id`, `video_id`, `inicio`, `fin`, `rotulo`, `dibujo` (solo si el clip va con dibujos y
    los tiene) y `nota` (solo si se activó «Mostrar notas»).
  - Si la asignación no es de ella, venció o se cerró: error «Este video ya no está disponible».
  - No devuelve: ids de acciones ni de partidos, jugadoras, otras asignaciones, la URL del partido ni notas que no se
    activaron.
- **`portal_video_visto(id, clip)`:** anota que vio ese clip. Solo en una asignación suya y vigente, y solo para un
  clip de esa asignación.

### Aviso push y recordatorio

- **Al compartir:** se agrega un envío a la cola de avisos que ya existe (`avisos_envios`, tipo `manual`, solo para
  las jugadoras elegidas) con el texto «Video nuevo del cuerpo técnico: [nombre de la playlist]». Respeta la
  preferencia «Mensajes» de cada jugadora. El título lo pone el sistema de avisos: «Mensaje del cuerpo técnico» o
  «Mensaje de coordinación».
- **Recordatorio (opcional, activado por defecto):** una tarea de pg_cron nueva (`videos-recordatorio`, cada hora)
  busca las asignaciones que vencen en las próximas 24 horas y manda un aviso a las jugadoras que todavía no vieron
  ningún clip: «Tu video «X» vence mañana. Miralo antes.». Se manda una sola vez por asignación.

### Protección (disuasiva)

- **En la pantalla:**
  - Sin botón de descarga ni enlace a YouTube.
  - Una capa transparente encima del video tapa los clics al título y al logo de YouTube.
  - Se recorta la interfaz de YouTube (el mismo truco del editor).
  - Los controles son propios.
- **Marca de agua:** el nombre de la jugadora sobreimpreso y semitransparente («Visto por: Martina G.»). Cambia de
  lugar cada 7 segundos.
- **Al vencer:** la base deja de devolver los clips (no alcanza con ocultarlos en la pantalla).
- **Límites:**
  - Grabar la pantalla no se puede impedir.
  - El celular recibe el código del video de YouTube (lo necesita para reproducirlo). Alguien que sepa podría buscar
    el partido completo con ese código.
  - Conviene que los partidos estén en YouTube como **no listados**.

## Estado (28/11/2026: etapa terminada en la rama, sin pasar a main)

### Hecho

- **SQL** `20261128120000_compartir_playlists`, con reversión y verificación, probado en PGlite
  (`tests/compartirPlaylists.postgres.mjs`). Lo corre el usuario en Supabase.
- **Exportar MP4:**
  - plan de cuadros (`exportar/plan.js`) y motor en el navegador (`exportar/exportarMp4.js`, mediabunny 1.66.0);
  - pantalla `ExportarMp4.jsx`: archivo por partido, sincronización lado a lado con ±1 s / ±0,1 s y el desfase
    guardado en la compu, opciones, progreso con tiempo estimado y Cancelar;
  - botones en la playlist, en el clip elegido de la línea de tiempo y en la tarjeta de cada acción (solo
    coordinación en la compu).
- **Prueba en Chrome real** (`tests/navegador/`):
  - `exportarMp4.html`: video sintético con el número de cada cuadro; el MP4 sale cuadro por cuadro exacto (135 de 135)
    con pausa, cámara lenta y desfase, más placa, rótulo, escudo y Cancelar;
  - `exportarPantalla.html`: la pantalla completa, de elegir el archivo a descargar el MP4.
- **Compartir:**
  - `CompartirPlaylist.jsx`: jugadoras sueltas, grupos por posición o todo el plantel; 3/7/14/30 días o una fecha;
    mensaje; notas (apagadas por defecto); recordatorio;
  - `SeguimientoPlaylist.jsx` («Jugadoras»): quién la vio, cuánto y cuándo; cerrarla antes de tiempo.
- **Portal:** pestaña «Videos» (`src/jugadora/VideosJugadora.jsx`) y una tarjeta en Inicio (el aviso push abre
  Inicio).
  - Reproductor sin enlaces ni descarga, con una capa encima de YouTube, la interfaz recortada y controles propios.
  - Dibujos, pausas, subtítulos, cámara lenta y zoom (`CapaReproduccion`).
  - Marca de agua «Visto por: …» que cambia de lugar cada 7 s.
  - Anota cada clip visto.
- **Tests:** `exportarPlan.test.mjs`, `compartir.test.mjs`, `compartirPantallas.interaccion.mjs` y
  `compartirPlaylists.postgres.mjs`.

### Pendiente o a mirar después

- Probarlo con un partido real de 2 a 4 GB. La prueba automática usa videos cortos generados en el navegador.
- En el reproductor de la jugadora queda visible el botón grande de «play» que YouTube muestra en pausa. Está tapado
  por la capa (no se puede tocar), pero se ve. Es propio de YouTube y no se puede sacar.
