# Busca la pelota con zoom x2 (recortes de 320x240) solo dentro de la cancha calibrada.
# Hace falta cuando la pelota mide pocos píxeles (cámara lejana o video de baja calidad).
# Uso: barrido_cancha.py modelo.onnx video.mp4 calib.json pasada.json   (reemplaza las pelotas de la pasada)
import sys, os, json, time
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detector import Detector, mosaicos, unir


def main():
    modelo, video, calp, pasp = sys.argv[1:5]
    C = json.load(open(calp)); P = json.load(open(pasp)); L, W = P['largo'], P['ancho']
    cal = {c['i']: c for c in C['cuadros']}; por_i = {c['i']: c for c in P['cuadros']}
    det = Detector(modelo, int(os.environ.get('HILOS', 4)))
    borde = np.array([[-L / 2 - 1, -W / 2 - 1], [L / 2 + 1, -W / 2 - 1], [L / 2 + 1, W / 2 + 1], [-L / 2 - 1, W / 2 + 1]], np.float32)
    cap = cv2.VideoCapture(video); i, n, t0 = 0, 0, time.time()
    while True:
        ok = cap.grab()
        if not ok: break
        if i in cal and i in por_i:
            _, f = cap.retrieve(); Hh, Ww = f.shape[:2]; H = np.array(cal[i]['H']); Hinv = np.linalg.inv(H)
            m = np.zeros((Hh, Ww), np.uint8)
            pts = np.linspace(borde, np.roll(borde, -1, 0), 40, axis=1).reshape(-1, 2)
            q = np.c_[pts, np.ones(len(pts))] @ H.T; q = q[q[:, 2] > 1e-6]
            if len(q) >= 3: cv2.fillPoly(m, [cv2.convexHull((q[:, :2] / q[:, 2:]).clip(-5000, 5000).astype(np.int32))], 1)
            ds = []
            for x, y, w, h in mosaicos(Ww, Hh, 320, 240, 40):
                if m[y:y + h, x:x + w].mean() > .05: ds += det.correr(f[y:y + h, x:x + w], x, y, ((32, .05),))
            pel = []
            for _, conf, x, y, w, h in unir(ds, 6):
                ce = cv2.perspectiveTransform(np.float32([[[x + w / 2, y + h / 2]]]), Hinv)[0, 0]
                if abs(ce[0]) > L / 2 + .5 or abs(ce[1]) > W / 2 + .3: continue
                pel.append({'c': round(conf, 3), 'x': round(x + w / 2, 1), 'y': round(y + h / 2, 1), 'd': round((w + h) / 2, 1),
                            'm': [round(float(ce[0]), 2), round(float(ce[1]), 2)]})
            por_i[i]['pelotas'] = pel; n += 1
            if n % 50 == 0: print(n, 'cuadros', round(time.time() - t0), 's', flush=True)
        i += 1
    json.dump(P, open(pasp, 'w')); print('fin', n, round(time.time() - t0), 's')


if __name__ == '__main__':
    main()
