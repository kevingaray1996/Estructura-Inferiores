# Detección automática en video (prueba)

Prototipo para detectar jugadoras, equipos y pelota en video de partido, y armar un primer
conteo de pases y pérdidas. Se probó con un clip de 2:45 min, 1920x1080, cámara alta con paneo.

## Qué hace cada archivo

| Archivo | Qué hace |
|---|---|
| `detector.py` | Corre el modelo (YOLOX, ONNX) sobre recortes. También calcula el color del césped de cada video (natural o sintético). |
| `pasada.py` | Recorre el video (5 cuadros/seg) y guarda personas, con equipo por color de camiseta, y candidatas a pelota. |
| `cesped.py` | Borde superior de la cancha en cada cuadro, para descartar carteles, público y logos. |
| `barrido.py` | Busca la pelota con zoom x2 en toda la cancha (recortes de 320x240). Clave en video de 720p, donde la pelota es muy chica. |
| `pelota.py` | Seguidor de pelota con "lupa": la busca ampliada donde se espera que esté, según dónde estaba y hacia dónde iba. |
| `analizar.py` | Sigue a las jugadoras, decide quién tiene la pelota y arma pases y pérdidas. |
| `evaluar.py` | Mide la calidad contra marcas hechas a mano (`marcas/`) y contra el Excel de acciones de la app. |
| `dibujar.py` | Video final con equipos, pelota, poseedora y contador. |
| `hoja.py` | Hoja de recortes alrededor de la pelota para revisar un tramo a ojo. |

## Modelo

Se usó **YOLOX-M** (licencia Apache 2.0, uso libre), no YOLOv8 (Ultralytics es AGPL-3.0: obliga a
publicar el código de la app o a pagar licencia). Descarga:

https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_m.onnx

Clases que se usan del modelo genérico (COCO): 0 = persona, 32 = pelota.

## Cómo correrlo

Herramienta aparte de la app (Python). No se publica en Vercel ni toca la base de datos.

```
pip install -r requirements.txt
python pasada.py yolox_m.onnx partido.mp4 pasada.json 5
python cesped.py partido.mp4 pasada.json cesped.json
python barrido.py yolox_s.onnx partido.mp4 pasada.json cesped.json barrido.json
python pelota.py yolox_s.onnx partido.mp4 pasada.json cesped.json pelota.json barrido.json
python analizar.py pasada.json analisis.json cesped.json pelota.json
python dibujar.py partido.mp4 pasada.json analisis.json resultado.mp4
# medir:
python evaluar.py pasada.json analisis.json marcas/<archivo>.json acciones.xlsx <segundo de inicio del clip>
```

Modelos: `yolox_m.onnx` y `yolox_s.onnx` del mismo enlace (cambiar el nombre del archivo).
Umbrales del seguidor ajustables con variables de entorno: `UMBRAL_LUPA`, `UMBRAL_CERCA`, `PEL_MIN_NUEVA`.

Colores de equipo en `pasada.py` (función `equipo`): amarillo = propio, rojo/rosa = rival, celeste = árbitra.
Hay que ajustarlos según las camisetas de cada partido.

## Versión con cancha en metros (cámara táctica o Veo)

Flujo nuevo: la imagen se traduce a metros de cancha, así solo cuenta lo que pasa dentro de las líneas
(por los pies), y salen la mini cancha desde arriba y el mapa de calor.

```
python calibrar.py partidos/<partido>_calibracion.json partido.mp4 calib.json
python pasada_cancha.py yolox_s.onnx partido.mp4 calib.json pasada.json
python barrido_cancha.py yolox_s.onnx partido.mp4 calib.json pasada.json   # solo si la pelota se ve muy chica
python equipos.py pasada.json partido.mp4 grupos.json hoja.jpg 7          # mirar la hoja y nombrar cada grupo
python analizar_cancha.py pasada.json grupos.json partidos/<partido>_equipos.json analisis.json
python dibujar_cancha.py partido.mp4 calib.json analisis.json resultado.mp4 calor.png
```

- **Calibración** (`*_calibracion.json`): unos puntos de la cancha marcados en el primer cuadro (metros e imagen),
  y qué tapar (marcador de la TV, logo de Veo). El programa sigue el movimiento de cámara y se corrige solo con las
  líneas blancas. Si no se conocen las medidas de la cancha, las estima (`buscar_medidas`) o se fijan a mano.
- **Equipos** (`*_equipos.json`): qué es cada grupo de color de `equipos.py` (A, B, arbitro, otro), para qué lado
  defiende cada equipo y su color de dibujo. Los arqueros se reconocen por quedarse en su área.

Prueba con 3 minutos de Independiente vs Vélez (TV táctica, 720p) y Comunicaciones vs River (Veo, sigue la jugada):
la cancha queda bien calibrada en los dos; los equipos se separan bien; quedan afuera suplentes, técnicos,
alcanzapelotas y la cancha de al lado. En Independiente la pelota mide 4-5 píxeles y se pierde mucho (pases casi
sin detectar); en River la pelota se ve casi siempre y los pases salen a medias. La árbitra del amistoso no se pudo
separar por color de las jugadoras de Comunicaciones.

## Camarógrafo virtual (como el seguimiento de la Veo)

Con la calibración y el análisis en metros, recorta la toma amplia siguiendo la jugada: mira la pelota y las
jugadoras más cercanas, y acerca más o menos según lo juntas que estén. Se hace después del partido, así el
movimiento sale suave. Abajo a la derecha se ve la toma original con el recuadro de lo que "filma".

```
python camara_virtual.py partido.mp4 calib.json analisis.json virtual.mp4      # 0 al final: sin la vista chica
```

Prueba en Independiente vs Vélez (3 min): la pelota quedó dentro del recorte el 93 % de las veces que se vio.
Con una toma fija en 4K va a rendir mucho más (se puede acercar más sin que se vea borroso).

## Clips automáticos

Propone jugadas para revisar y arma un video resumen con un cartel en cada clip: llegada al área,
pelota quieta en zona de córner, disputa (2 o más de cada equipo cerca de la pelota), pérdida en el propio
tercio y ataque rápido después de recuperar. Junta las jugadas que caen cerca en un mismo clip.

```
python clips.py analisis.json partido.mp4 clips.json resumen.mp4 [segundos_antes=5] [segundos_despues=4]
```

Se puede usar sobre el video original o sobre el del camarógrafo virtual (mismo largo).
Prueba con 3 min: 8 clips en River (97 s de video) y 6 en Independiente (59 s); casi todos son jugadas reales
cerca de las áreas, alguno sale por una pelota mal ubicada.

## Resultados

Prueba 2 (Estrella del Sur, 19/04/2026, minuto 7:00 a 12:34; 720p, cancha sintética, CPU de 4 núcleos):

| Versión | Pelota bien ubicada | Marcó otra cosa | Inventó pelota | Pases anotados encontrados |
|---|---|---|---|---|
| Inicial (solo pasada) | 7/17 (41 %) | 2 | 1/8 | 1/8 |
| + seguidor con lupa | 8/17 (47 %) | 1 | 0/8 | 0/8 |
| + barrido con zoom, umbrales bajos | 5/17 (29 %) | 8 | 4/8 | 4/8 |
| + barrido con zoom, umbrales exigentes (actual) | 12/17 (71 %) | 0 | 0/8 | 4/8 |

Tiempo: pasada ~21 min + barrido ~28 min + seguidor ~4 min para 5:34 min de video (sin placa de video).
Con GPU debería andar cerca del tiempo real.

Ojo: el Excel de la app no tiene todos los pases del partido (8 en 5:34 min), así que solo se mide
cuántos de los anotados encuentra, no cuántos pases "de más" marca.

Prueba 1 (1080p, césped natural): pelota en ~50 % de los cuadros con la versión inicial.

## Lo que haría falta para que sea útil

1. Procesar con GPU (onnxruntime-gpu / TensorRT) y a 10–25 cuadros/seg, para ver pases de primera.
2. Un detector de pelota entrenado específicamente (datasets públicos de fútbol + clips propios).
3. Un seguimiento de jugadoras más robusto (ByteTrack / BoT-SORT, con licencia permisiva) para no intercambiar identidades.
4. Pasar posiciones a coordenadas de cancha (homografía) para medir distancias en metros.

La idea final es semiautomática: el sistema propone pases y pérdidas y el analista los confirma en la app.
