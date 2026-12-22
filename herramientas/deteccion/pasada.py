# Pasada de detección: guarda, por cuadro, personas (con color de equipo), candidatas a pelota y la zona de césped.
import sys, json, time, cv2, numpy as np
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detector import Detector, mosaicos, unir, tiene_cesped
modelo, video, salida = sys.argv[1:4]; FPS = float(sys.argv[4])
det = Detector(modelo)

def zona_cesped(f):
    p = cv2.resize(f, (480, 270)); hsv = cv2.cvtColor(p, cv2.COLOR_BGR2HSV)
    m = ((hsv[..., 0] > 30) & (hsv[..., 0] < 90) & (hsv[..., 1] > 50) & (hsv[..., 2] > 40)).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    if n < 2: return None
    k = 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])
    cs, _ = cv2.findContours((lab == k).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    hull = cv2.convexHull(max(cs, key=cv2.contourArea)) * 4
    return hull.reshape(-1, 2).astype(int).tolist()

def equipo(img, x, y, w, h):
    x0, y0 = int(max(0, x + w * .2)), int(max(0, y + h * .12)); x1, y1 = int(x + w * .8), int(y + h * .5)
    p = img[y0:y1, x0:x1]
    if p.size == 0: return 'otro', 0
    hsv = cv2.cvtColor(p, cv2.COLOR_BGR2HSV).reshape(-1, 3); sv = (hsv[:, 1] > 70) & (hsv[:, 2] > 70); hh = hsv[:, 0]
    am = ((hh >= 18) & (hh <= 38) & sv).mean(); ro = (((hh <= 8) | (hh >= 150)) & sv).mean(); ce = ((hh >= 80) & (hh <= 105) & sv).mean()
    m = max(am, ro, ce)
    if m < .12: return 'otro', round(float(m), 2)
    return ('propio' if m == am else 'rival' if m == ro else 'arbitra'), round(float(m), 2)

cap = cv2.VideoCapture(video); fps = cap.get(5); paso = max(1, round(fps / FPS))
out, i, t0 = [], 0, time.time()
while True:
    ok = cap.grab()
    if not ok: break
    if i % paso == 0:
        _, f = cap.retrieve(); H, W = f.shape[:2]
        tl = [m for m in mosaicos(W, H, 640, 480) if tiene_cesped(f[m[1]:m[1]+m[3], m[0]:m[0]+m[2]])]
        ds = []
        for x, y, w, h in tl: ds += det.correr(f[y:y+h, x:x+w], x, y, ((0, .3), (32, .05)))
        ds = unir(ds)
        c = {'i': i, 't': round(i / fps, 2), 'cesped': zona_cesped(f), 'personas': [], 'pelotas': []}
        for cls, conf, x, y, w, h in ds:
            if cls == 0:
                eq, frac = equipo(f, x, y, w, h)
                c['personas'].append({'eq': eq, 'fr': frac, 'c': round(conf, 2), 'b': [round(x), round(y), round(w), round(h)]})
            else:
                c['pelotas'].append({'c': round(conf, 3), 'x': round(x + w / 2, 1), 'y': round(y + h / 2, 1), 'd': round((w + h) / 2, 1)})
        out.append(c)
        if len(out) % 50 == 0:
            print(len(out), 'cuadros', round(time.time() - t0), 's', flush=True); json.dump(out, open(salida, 'w'))
    i += 1
json.dump({'fps': fps, 'ancho': W, 'alto': H, 'cuadros': out}, open(salida, 'w'))
print('fin', len(out), round(time.time() - t0))
