# Borde superior de la cancha, por columna: de arriba hacia abajo, primera fila donde empieza césped firme.
import sys, os, json, cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detector import mascara_cesped, color_cancha
from scipy.ndimage import median_filter
def borde(f, cancha, ancho=480):
    h0, w0 = f.shape[:2]; alto = int(ancho * h0 / w0)
    hsv = cv2.cvtColor(cv2.resize(f, (ancho, alto)), cv2.COLOR_BGR2HSV)
    g = mascara_cesped(hsv, cancha)
    # de arriba hacia abajo: primera fila donde empieza césped firme (8 filas seguidas mayormente césped)
    gi = np.cumsum(np.vstack([np.zeros((1, ancho)), g]), 0)
    vent = (gi[8:] - gi[:-8]) / 8  # fracción de césped en las 8 filas siguientes
    firme = vent > .75
    tope = np.where(firme.any(0), firme.argmax(0), alto).astype(float)
    tope = median_filter(tope, size=61, mode='nearest')
    tope = np.maximum(tope, np.median(tope) - alto * .06)
    return (tope * h0 / alto).round().astype(int)
if __name__ == '__main__':
    video, pasada, salida = sys.argv[1:4]
    P = json.load(open(pasada)); C = P['cuadros'] if isinstance(P, dict) else P
    cancha = P.get('cancha') if isinstance(P, dict) else None
    cancha = cancha or color_cancha(video)
    cap = cv2.VideoCapture(video); out = []; i = 0; objetivo = [c['i'] for c in C]; s = set(objetivo)
    while i <= objetivo[-1]:
        ok = cap.grab()
        if not ok: break
        if i in s:
            _, f = cap.retrieve(); out.append(borde(f, cancha)[::4].tolist())  # 120 valores, cada 16 px
        i += 1
    json.dump(out, open(salida, 'w'))
