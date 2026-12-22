# Detección automática en video (prueba)

Prototipo para detectar jugadoras, equipos y pelota en video de partido, y armar un primer
conteo de pases y pérdidas. Se probó con un clip de 2:45 min, 1920x1080, cámara alta con paneo.

## Qué hace cada archivo

| Archivo | Qué hace |
|---|---|
| `detector.py` | Corre el modelo de detección (YOLOX, formato ONNX) sobre mosaicos de 640x480 para ver objetos chicos. |
| `pasada.py` | Recorre el video (por defecto 5 cuadros/seg) y guarda personas (con equipo por color de camiseta) y candidatas a pelota en un JSON. |
| `cesped.py` | Calcula el borde superior de la cancha en cada cuadro para descartar carteles, público y logos. |
| `analizar.py` | Sigue jugadoras y pelota en el tiempo, rellena huecos cortos, decide la poseedora y arma pases / pérdidas. |
| `dibujar.py` | Genera el video final con equipos, pelota, poseedora y contador. |
| `hoja.py` | Hoja de recortes alrededor de la pelota para revisar a ojo un tramo. |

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
python analizar.py pasada.json analisis.json cesped.json
python dibujar.py partido.mp4 pasada.json analisis.json resultado.mp4
```

Colores de equipo en `pasada.py` (función `equipo`): amarillo = propio, rojo/rosa = rival, celeste = árbitra.
Hay que ajustarlos según las camisetas de cada partido.

## Resultados de la prueba (CPU de 4 núcleos, sin placa de video)

- Jugadoras y equipos: muy bien, casi todas detectadas y bien separadas por color.
- Pelota: encontrada en ~50 % de los cuadros. Se pierde por el aire, en sombra, lejos o entre muchas jugadoras.
- Pases: acierta varios, pero se escapan muchos (marcó 9 en 2:45 min).
- Tiempo: ~1,8 s por cuadro → ~25 min para 2:45 min de video.

## Lo que haría falta para que sea útil

1. Procesar con GPU (onnxruntime-gpu / TensorRT) y a 10–25 cuadros/seg, para ver pases de primera.
2. Un detector de pelota entrenado específicamente (datasets públicos de fútbol + clips propios).
3. Un seguimiento de jugadoras más robusto (ByteTrack / BoT-SORT, con licencia permisiva) para no intercambiar identidades.
4. Pasar posiciones a coordenadas de cancha (homografía) para medir distancias en metros.

La idea final es semiautomática: el sistema propone pases y pérdidas y el analista los confirma en la app.
