# Barrido de pelota con zoom x2: recorre la cancha en recortes chicos (320x240) que el detector ve ampliados,
# porque en video de 720p la pelota es tan chica que el detector no la ve a tamaño normal.
# Conviene un modelo liviano (yolox_s). Uso: python barrido.py modelo.onnx video.mp4 pasada.json cesped.json barrido.json
import sys, os, json, time, cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detector import Detector, unir
modelo, video, pasada, borde_f, salida = sys.argv[1:6]
P = json.load(open(pasada)); C = P['cuadros']; W, H = P['ancho'], P['alto']; BORDE = json.load(open(borde_f))
det = Detector(modelo); TW, TH, SOL = 320, 240, 40
cap = cv2.VideoCapture(video); objetivo = {c['i']: k for k, c in enumerate(C)}
out = [None] * len(C); i = 0; t0 = time.time(); hechos = 0
while hechos < len(C):
    ok = cap.grab()
    if not ok: break
    if i in objetivo:
        k = objetivo[i]; _, f = cap.retrieve(); b = BORDE[k]
        arriba = max(0, int(min(b)) - 60)  # un poco por encima del borde, para pelotas en el aire
        ds = []
        for y in list(range(arriba, H - TH, TH - SOL)) + [H - TH]:
            for x in list(range(0, W - TW, TW - SOL)) + [W - TW]:
                ds += det.correr(f[y:y + TH, x:x + TW], x, y, ((32, .05),))
        out[k] = [{'x': round(x + w / 2, 1), 'y': round(y + h / 2, 1), 'd': round((w + h) / 2, 1), 'c': round(c, 3)} for _, c, x, y, w, h in unir(ds, 6)]
        hechos += 1
        if hechos % 100 == 0: print(hechos, 'cuadros', round(time.time() - t0), 's', flush=True)
    i += 1
json.dump(out, open(salida, 'w')); print('fin', hechos, round(time.time() - t0))
