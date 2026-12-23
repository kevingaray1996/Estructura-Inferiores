# Pasada de detección usando la calibración: solo busca dentro de la cancha (más un margen),
# y guarda cada persona con su posición en metros (por los pies) y una "huella" del color de la camiseta.
# Uso: pasada_cancha.py modelo.onnx video.mp4 calib.json salida.json
import sys, os, json, time
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detector import Detector, mosaicos, unir, color_cancha, mascara_cesped

MARGEN = 4.0   # metros fuera de las líneas donde igual se busca (para ver a quien está pegado a la línea)


def huella(img, x, y, w, h, cancha):
    """Histograma de color del torso (sin el verde del césped): tono x saturación para colores,
    y tres niveles de brillo para blanco / gris / negro."""
    x0, x1 = int(max(0, x + w * .25)), int(x + w * .75); y0, y1 = int(max(0, y + h * .15)), int(y + h * .5)
    p = img[y0:y1, x0:x1]
    if p.size == 0 or p.shape[0] < 2 or p.shape[1] < 2: return None
    hsv = cv2.cvtColor(p, cv2.COLOR_BGR2HSV).reshape(-1, 3)
    hsv = hsv[~mascara_cesped(hsv[None], cancha)[0]]
    if len(hsv) < 4: return None
    col = hsv[:, 1] >= 60
    hh = np.zeros(12 * 3 + 3)
    if col.any():
        hb = (hsv[col, 0].astype(int) * 12 // 180).clip(0, 11); sb = ((hsv[col, 1].astype(int) - 60) * 3 // 196).clip(0, 2)
        np.add.at(hh, hb * 3 + sb, 1)
    if (~col).any():
        vb = (hsv[~col, 2].astype(int) * 3 // 256).clip(0, 2); np.add.at(hh, 36 + vb, 1)
    return (hh / hh.sum()).round(3).tolist()


def main():
    modelo, video, calp, salida = sys.argv[1:5]
    C = json.load(open(calp)); L, W = C['largo'], C['ancho']
    cal = {c['i']: c for c in C['cuadros']}
    det = Detector(modelo, int(os.environ.get("HILOS", 4))); cancha = color_cancha(video)
    cap = cv2.VideoCapture(video); fps = cap.get(5); out, i, t0 = [], 0, time.time()
    borde = np.array([[-L / 2 - MARGEN, -W / 2 - MARGEN], [L / 2 + MARGEN, -W / 2 - MARGEN],
                      [L / 2 + MARGEN, W / 2 + MARGEN], [-L / 2 - MARGEN, W / 2 + MARGEN]], np.float32)
    while True:
        ok = cap.grab()
        if not ok: break
        if i in cal:
            _, f = cap.retrieve(); Hh, Ww = f.shape[:2]; c = cal[i]; H = np.array(c['H']); Hinv = np.linalg.inv(H)
            # zona de cancha en la imagen (si el borde queda detrás de la cámara, lo recorto a la imagen)
            m = np.zeros((Hh, Ww), np.uint8)
            pts = np.linspace(borde, np.roll(borde, -1, 0), 40, axis=1).reshape(-1, 2)
            q = np.c_[pts, np.ones(len(pts))] @ H.T; q = q[q[:, 2] > 1e-6]
            uv = (q[:, :2] / q[:, 2:]).clip(-5000, 5000)
            if len(uv) >= 3: cv2.fillPoly(m, [cv2.convexHull(uv.astype(np.int32))], 1)
            tl = [t for t in mosaicos(Ww, Hh, 427, 320, 48) if m[t[1]:t[1] + t[3], t[0]:t[0] + t[2]].mean() > .03]
            ds = []
            for x, y, w, h in tl: ds += det.correr(f[y:y + h, x:x + w], x, y, ((0, .3), (32, .05)))
            ds = unir(ds)
            r = {'i': i, 't': c['t'], 'personas': [], 'pelotas': []}
            for cls, conf, x, y, w, h in ds:
                pie = cv2.perspectiveTransform(np.float32([[[x + w / 2, y + h]]]), Hinv)[0, 0]
                if cls == 0:
                    if abs(pie[0]) > L / 2 + MARGEN or abs(pie[1]) > W / 2 + MARGEN: continue
                    r['personas'].append({'c': round(conf, 2), 'b': [round(x), round(y), round(w), round(h)],
                                          'm': [round(float(pie[0]), 2), round(float(pie[1]), 2)], 'hu': huella(f, x, y, w, h, cancha)})
                else:
                    ce = cv2.perspectiveTransform(np.float32([[[x + w / 2, y + h / 2]]]), Hinv)[0, 0]
                    r['pelotas'].append({'c': round(conf, 3), 'x': round(x + w / 2, 1), 'y': round(y + h / 2, 1), 'd': round((w + h) / 2, 1),
                                         'm': [round(float(ce[0]), 2), round(float(ce[1]), 2)]})
            out.append(r)
            if len(out) % 50 == 0: print(len(out), 'cuadros', round(time.time() - t0), 's', flush=True)
        i += 1
    json.dump({'fps': fps, 'ancho_px': Ww, 'alto_px': Hh, 'largo': L, 'ancho': W, 'cuadros': out}, open(salida, 'w'))
    print('fin', len(out), round(time.time() - t0), 's')


if __name__ == '__main__':
    main()
