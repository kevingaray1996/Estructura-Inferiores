# Postura en gimnasio (prueba)

Esqueleto con **MediaPipe Pose** (Google, licencia Apache 2.0: se puede usar también para un servicio pago,
mencionando que se usa). Mide, filmando **de frente**:

- inclinación de hombros y de cadera (grados, y qué lado queda más bajo),
- rodillas hacia adentro (ángulo de proyección frontal de cada rodilla),
- corrimiento de la cadera respecto de los pies (estimación del lado con más carga, no es un peso real),
- repeticiones, con tiempo de bajada y de subida.

Semáforo en pantalla: verde bien, amarillo a mirar, rojo fuera de rango (hombros/cadera 3° y 6°,
rodillas 8° y 15°, corrimiento 10 % y 20 %). Son valores de prueba para ajustar con el preparador físico.

```
pip install mediapipe opencv-python-headless scipy
# modelo: https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task
ZONA=.3,.68 python postura.py pose_landmarker_heavy.task video.mp4 salida.mp4 resumen.json 30
```

`ZONA` limita la búsqueda a una franja de la imagen (fracción del ancho), por ejemplo entre los soportes de la
barra, para no tomar a compañeras o al preparador que ayuda. Profundidad de la sentadilla, espalda y saltos
necesitan otra toma: de costado y con la cámara fija.
