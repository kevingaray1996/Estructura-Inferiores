# "Camarógrafo virtual" (como el seguimiento de la Veo): a partir de una toma amplia, recorta la imagen
# siguiendo la jugada, con zoom según lo juntas o separadas que estén las jugadoras cerca de la pelota.
# Usa la calibración y el análisis en metros. Trabaja después del partido, así el movimiento sale suave
# (mira un poco hacia adelante y hacia atrás en el tiempo, sin retraso).
# Uso: camara_virtual.py video.mp4 calib.json analisis.json salida.mp4 [con_mini=1]
import sys, os, json
import numpy as np, cv2
from scipy.ndimage import gaussian_filter1d

SIGMA_POS = 0.9    # segundos de suavizado del encuadre
SIGMA_ZOOM = 1.6   # segundos de suavizado del zoom
RADIO_MIN, RADIO_MAX = 11.0, 30.0   # metros alrededor de la jugada que entran en cuadro (a lo ancho)
ANCHO_MIN = 480    # recorte mínimo en píxeles (más zoom que esto se ve muy borroso en 720p)


def proyectar(H, x, y):
    q = H @ np.array([x, y, 1.0]); return q[:2] / q[2]


def objetivo(A):
    """Punto de la cancha (en metros) que hay que mirar y radio de la jugada, para cada cuadro analizado."""
    n = len(A['pel']); pt = np.full((n, 2), np.nan); rad = np.full(n, np.nan)
    for k in range(n):
        jug = [j for j in A['jug'][k] if j['dentro'] and j['rol'] in ('A', 'B', 'arqA', 'arqB')]
        p = A['pel'][k]
        if p:
            b = np.array(p['m'])
            cerca = sorted(jug, key=lambda j: np.hypot(j['m'][0] - b[0], j['m'][1] - b[1]))[:6]
            if cerca:
                c = np.mean([j['m'] for j in cerca], 0); pt[k] = .7 * b + .3 * c
                rad[k] = np.max([np.hypot(j['m'][0] - pt[k][0], j['m'][1] - pt[k][1]) for j in cerca]) * 1.3
            else:
                pt[k] = b
        elif jug:
            # sin pelota a la vista: el centro de la jugada (las jugadoras más juntas)
            m = np.array([j['m'] for j in jug]); c = np.median(m, 0)
            pt[k] = c; rad[k] = np.percentile(np.hypot(*(m - c).T), 60)
    # huecos: sigue con lo último conocido
    for arr in (pt, rad):
        ult = None
        for k in range(n):
            if np.all(np.isfinite(arr[k])): ult = arr[k].copy()
            elif ult is not None: arr[k] = ult
        prim = next((arr[k].copy() for k in range(n) if np.all(np.isfinite(arr[k]))), None)
        for k in range(n):
            if not np.all(np.isfinite(arr[k])): arr[k] = prim if prim is not None else 0
    return pt, np.clip(rad, RADIO_MIN, RADIO_MAX)


def main():
    video, calp, anp, salida = sys.argv[1:5]; mini = (sys.argv[5] != '0') if len(sys.argv) > 5 else True
    Cal = json.load(open(calp)); A = json.load(open(anp))
    Hs = {c['i']: np.array(c['H']) for c in Cal['cuadros']}; idx = A['i']; n = len(idx)
    fa = A['fps_analisis']
    pt, rad = objetivo(A)
    pt = gaussian_filter1d(pt, SIGMA_POS * fa, axis=0, mode='nearest')
    rad = gaussian_filter1d(rad, SIGMA_ZOOM * fa, mode='nearest')
    cap = cv2.VideoCapture(video); fps = cap.get(5); W, H = int(cap.get(3)), int(cap.get(4))
    vw = cv2.VideoWriter(salida, cv2.VideoWriter_fourcc(*'mp4v'), fps, (W, H))
    paso = idx[1] - idx[0]
    # primero calculo todos los recortes (en píxeles) y los suavizo una vez más a la velocidad del video
    total = int(cap.get(7)); cx, cy, cw = np.zeros(total), np.zeros(total), np.zeros(total)
    for fr in range(total):
        kf = fr / paso; k0 = min(int(kf), n - 1); k1 = min(k0 + 1, n - 1); u = kf - k0
        Hm = Hs[idx[k0]] * (1 - u) + Hs[idx[k1]] * u
        p = pt[k0] * (1 - u) + pt[k1] * u; r = rad[k0] * (1 - u) + rad[k1] * u
        c = proyectar(Hm, *p); a = proyectar(Hm, p[0] - r, p[1]); b = proyectar(Hm, p[0] + r, p[1])
        cx[fr], cy[fr] = c; cw[fr] = np.clip(abs(b[0] - a[0]), ANCHO_MIN, W)
    cx = gaussian_filter1d(cx, fps * .25, mode='nearest'); cy = gaussian_filter1d(cy, fps * .25, mode='nearest')
    cw = gaussian_filter1d(cw, fps * .4, mode='nearest')
    for fr in range(total):
        ok, f = cap.read()
        if not ok: break
        w = cw[fr]; h = w * H / W
        x0 = np.clip(cx[fr] - w / 2, 0, W - w); y0 = np.clip(cy[fr] - h * .55, 0, H - h)
        M = np.float32([[W / w, 0, -x0 * W / w], [0, H / h, -y0 * H / h]])
        out = cv2.warpAffine(f, M, (W, H), flags=cv2.INTER_CUBIC)
        if mini:
            # vista chica de la toma original con el recuadro de lo que "filma" el camarógrafo virtual
            s = .26; pw, ph = int(W * s), int(H * s); pv = cv2.resize(f, (pw, ph), interpolation=cv2.INTER_AREA)
            cv2.rectangle(pv, (int(x0 * s), int(y0 * s)), (int((x0 + w) * s), int((y0 + h) * s)), (0, 215, 255), 2)
            out[H - ph - 12:H - 12, W - pw - 12:W - 12] = pv
            cv2.rectangle(out, (W - pw - 13, H - ph - 13), (W - 11, H - 11), (255, 255, 255), 1)
        vw.write(out)
    vw.release()
    # control: de las veces que se vio la pelota, cuántas quedó dentro del recorte (con un margen)
    dentro = tot = 0
    for k, pel in enumerate(A['pel']):
        if not pel or pel.get('relleno'): continue
        fr = idx[k]
        if fr >= total: continue
        w = cw[fr]; h = w * H / W; x0 = np.clip(cx[fr] - w / 2, 0, W - w); y0 = np.clip(cy[fr] - h * .55, 0, H - h)
        x, y = pel['px']; tot += 1
        dentro += (x0 + .05 * w <= x <= x0 + .95 * w) and (y0 + .05 * h <= y <= y0 + .95 * h)
    print('listo', total, 'cuadros; pelota dentro del recorte:', round(100 * dentro / max(tot, 1)), '% de', tot, 'veces vista')


if __name__ == '__main__':
    main()
