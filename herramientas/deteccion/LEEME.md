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
