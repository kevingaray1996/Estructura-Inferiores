# Calibración de la cancha cuadro a cuadro: traduce la imagen a metros de cancha (homografía).
# Arranca con unos puntos marcados a mano en el primer cuadro (config del partido) y después:
#   1) estima el movimiento de cámara entre cuadros (puntos ORB, sirve para paneo y zoom),
#   2) corrige ajustando el dibujo de la cancha a las líneas blancas que se ven.
# Uso: calibrar.py config.json video.mp4 calib.json [fps_analisis]
import sys, json, time, os
import numpy as np, cv2
from scipy.optimize import least_squares
from scipy.ndimage import map_coordinates
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detector import color_cancha, mascara_cesped


def lineas_modelo(L, W, paso=0.5):
    """Puntos (en metros) sobre las líneas reglamentarias, con origen en el centro de la cancha
    (x a lo largo, de -L/2 a L/2; y a lo ancho, de -W/2 a W/2, negativo = lado lejano a la cámara).
    La cantidad de puntos por línea es fija (no depende de L y W) para poder ajustar las medidas."""
    segs = []
    def seg(a, b, nom):
        segs.append(np.linspace(a, b, max(2, int(nom / paso))))
    def arco(c, r, a0, a1):
        n = max(4, int(r * abs(a1 - a0) / paso)); t = np.linspace(a0, a1, n)
        segs.append(np.stack([c[0] + r * np.cos(t), c[1] + r * np.sin(t)], 1))
    seg((0, 0), (L, 0), 105); seg((0, W), (L, W), 105); seg((0, 0), (0, W), 68); seg((L, 0), (L, W), 68)
    seg((L / 2, 0), (L / 2, W), 68)
    arco((L / 2, W / 2), 9.15, 0, 2 * np.pi)
    for x0, s in ((0, 1), (L, -1)):
        for prof, anc in ((16.5, 40.32), (5.5, 18.32)):
            y0, y1 = W / 2 - anc / 2, W / 2 + anc / 2
            seg((x0, y0), (x0 + s * prof, y0), prof); seg((x0 + s * prof, y0), (x0 + s * prof, y1), anc)
            seg((x0 + s * prof, y1), (x0, y1), prof)
        a = np.arccos(5.5 / 9.15)
        arco((x0 + s * 11, W / 2), 9.15, -a, a) if s == 1 else arco((x0 + s * 11, W / 2), 9.15, np.pi - a, np.pi + a)
    return np.concatenate(segs) - np.array([L / 2, W / 2])


def mascara_lineas(f, cancha, tapar):
    hsv = cv2.cvtColor(f, cv2.COLOR_BGR2HSV); v = hsv[..., 2]
    ces = mascara_cesped(hsv, cancha).astype(np.uint8)
    ces = cv2.morphologyEx(ces, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    cerca = cv2.dilate(ces, np.ones((15, 15), np.uint8)) > 0
    th = cv2.morphologyEx(v, cv2.MORPH_TOPHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))
    m = ((th > 18) & (hsv[..., 1] < 90) & cerca).astype(np.uint8)
    for x, y, w, h in tapar: m[y:y + h, x:x + w] = 0
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    ok = np.zeros(n, bool); ok[1:] = np.maximum(st[1:, 2], st[1:, 3]) >= 22
    m = ok[lab].astype(np.uint8)
    dt = cv2.distanceTransform(1 - m, cv2.DIST_L2, 3)
    return m, dt, cerca


def proyectar(Hp2i, P):
    q = np.c_[P, np.ones(len(P))] @ Hp2i.T
    ok = q[:, 2] > 1e-6
    return q[:, :2] / np.where(ok, q[:, 2], 1)[:, None], ok


def homografia4(a, b):
    """Homografía exacta de 4 puntos, en doble precisión (la de OpenCV usa float32 y rompe el ajuste fino)."""
    A = []
    for (x, y), (u, v) in zip(a, b):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
    h = np.linalg.solve(np.array(A), b.reshape(-1))
    return np.r_[h, 1].reshape(3, 3)


class Calibrador:
    def __init__(self, W, H):
        self.W, self.H = W, H
        # puntos de control de la imagen (en la zona de cancha); sus coordenadas en metros son los parámetros
        self.ctrl = np.float32([[.2 * W, .55 * H], [.8 * W, .55 * H], [.8 * W, .92 * H], [.2 * W, .92 * H]])

    def H_de(self, q):
        Hh = np.linalg.inv(homografia4(self.ctrl.astype(float), q.reshape(4, 2)))
        return Hh / Hh[2, 2]

    def q_de(self, Hp2i):
        p = cv2.perspectiveTransform(self.ctrl[None], np.linalg.inv(Hp2i))[0]
        return p.reshape(-1).astype(float)

    def refinar(self, Hp2i, dt, cerca, L, W, libre_dim=False, peso_prior=.3, dim_prior=None):
        q0 = self.q_de(Hp2i); x0 = np.r_[q0, L, W] if libre_dim else q0
        P0 = lineas_modelo(L, W)
        uv, ok = proyectar(Hp2i, P0)
        dentro = ok & (uv[:, 0] > 2) & (uv[:, 0] < self.W - 3) & (uv[:, 1] > 2) & (uv[:, 1] < self.H - 3)
        dentro[dentro] &= cerca[uv[dentro, 1].astype(int), uv[dentro, 0].astype(int)]
        if dentro.sum() < 40: return Hp2i, L, W, 0.0, int(dentro.sum())
        idx = np.where(dentro)[0]

        def res(x):
            q = x[:8]; l, w = (x[8], x[9]) if libre_dim else (L, W)
            P = lineas_modelo(l, w)[idx] if libre_dim else P0[idx]
            try: Hh = self.H_de(q)
            except np.linalg.LinAlgError: return np.full(len(idx) + 8, 50.)
            u, okk = proyectar(Hh, P)
            d = map_coordinates(dt, [np.clip(u[:, 1], 0, self.H - 1), np.clip(u[:, 0], 0, self.W - 1)], order=1, mode='nearest')
            d = np.where(okk, np.minimum(d, 15), 15)
            r = [d, peso_prior * (q - q0)]
            if libre_dim and dim_prior: r.append(.5 * (x[8:] - np.array(dim_prior)))
            return np.concatenate(r)
        s = least_squares(res, x0, loss='cauchy', f_scale=3, max_nfev=200, diff_step=1e-4)
        q = s.x[:8]; l, w = (s.x[8], s.x[9]) if libre_dim else (L, W)
        Hh = self.H_de(q)
        u, okk = proyectar(Hh, lineas_modelo(l, w)[idx])
        d = map_coordinates(dt, [np.clip(u[:, 1], 0, self.H - 1), np.clip(u[:, 0], 0, self.W - 1)], order=1, mode='nearest')
        calidad = float((d < 3).mean())
        return Hh, l, w, calidad, len(idx)


def buscar_medidas(puntos, dt, cerca, C):
    pi = np.float32([p['px'] for p in puntos]); mejor = (1e9, None, None, None)
    for w in np.arange(44, 76, 1.0):
        for l in np.arange(80, 112, 2.0):
            pm = np.float32([[p['c'][0], p['c'][1] if p['c'][1] is not None else -w / 2] for p in puntos])
            Hc, _ = cv2.findHomography(pm, pi)
            if Hc is None: continue
            uv, ok = proyectar(Hc, lineas_modelo(l, w))
            d = ok & (uv[:, 0] > 2) & (uv[:, 0] < C.W - 3) & (uv[:, 1] > 2) & (uv[:, 1] < C.H - 3)
            if d.sum() < 40: continue
            d[d] &= cerca[uv[d, 1].astype(int), uv[d, 0].astype(int)]
            if d.sum() < 40: continue
            c = np.minimum(dt[uv[d, 1].astype(int), uv[d, 0].astype(int)], 15).mean()
            if c < mejor[0]: mejor = (c, Hc, l, w)
    print('medidas probadas: mejor largo', mejor[2], 'ancho', mejor[3], 'error', round(mejor[0], 1), flush=True)
    return mejor[1], mejor[2], mejor[3]


def movimiento(g0, g1, tapar, orb):
    m = np.full(g0.shape, 255, np.uint8)
    for x, y, w, h in tapar: m[y // 2:(y + h) // 2, x // 2:(x + w) // 2] = 0
    k0, d0 = orb.detectAndCompute(g0, m); k1, d1 = orb.detectAndCompute(g1, m)
    if d0 is None or d1 is None or len(k0) < 20 or len(k1) < 20: return None
    mt = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(d0, d1)
    if len(mt) < 20: return None
    a = np.float32([k0[x.queryIdx].pt for x in mt]) * 2; b = np.float32([k1[x.trainIdx].pt for x in mt]) * 2
    M, inl = cv2.findHomography(a, b, cv2.RANSAC, 3.0)
    if M is None or inl.sum() < 15: return None
    return M


def main():
    cfg_p, video, salida = sys.argv[1:4]; FPS = float(sys.argv[4]) if len(sys.argv) > 4 else 5
    cfg = json.load(open(cfg_p)); tapar = cfg.get('tapar', [])
    L, Wd = cfg['cancha']['largo'], cfg['cancha']['ancho']
    cancha = color_cancha(video)
    cap = cv2.VideoCapture(video); fps = cap.get(5); paso = max(1, round(fps / FPS))
    orb = cv2.ORB_create(2000)
    out, i, prev, Hc, t0 = [], 0, None, None, time.time()
    while True:
        ok = cap.grab()
        if not ok: break
        if i % paso == 0:
            _, f = cap.retrieve(); Hh, Ww = f.shape[:2]
            if Hc is None: C = Calibrador(Ww, Hh)
            g = cv2.cvtColor(cv2.resize(f, (Ww // 2, Hh // 2)), cv2.COLOR_BGR2GRAY)
            _, dt, cerca = mascara_lineas(f, cancha, tapar)
            if Hc is None:
                if not cfg['cancha'].get('buscar_medidas'):
                    pm = np.float32([p['m'] for p in cfg['puntos']]) - np.float32([L / 2, Wd / 2]); pi = np.float32([p['px'] for p in cfg['puntos']])
                    Hc, _ = cv2.findHomography(pm, pi)
                else:
                    # puntos marcados respecto del centro ("c"; y=None es la línea lateral lejana):
                    # pruebo medidas posibles y me quedo con la que mejor coincide con las líneas blancas
                    Hc, L, Wd = buscar_medidas(cfg['puntos'], dt, cerca, C)
                prior = (L, Wd) if cfg['cancha'].get('buscar_medidas') else (cfg['cancha']['largo'], cfg['cancha']['ancho'])
                for _ in range(3):
                    Hc, L, Wd, cal, n = C.refinar(Hc, dt, cerca, L, Wd, libre_dim=cfg['cancha'].get('ajustar', False),
                                                  peso_prior=.05, dim_prior=prior)
                if 'largo_fijo' in cfg['cancha']: L = cfg['cancha']['largo_fijo']
                if 'ancho_fijo' in cfg['cancha']: Wd = cfg['cancha']['ancho_fijo']
                print('cancha estimada', round(L, 1), 'x', round(Wd, 1), 'calidad', round(cal, 2), flush=True)
            else:
                M = movimiento(prev, g, tapar, orb)
                pred = M @ Hc if M is not None else Hc
                if cfg['cancha'].get('ajustar_en_juego'):
                    # las medidas se siguen afinando de a poco cuando se ven bien las líneas
                    Hn, l2, w2, cal, n = C.refinar(pred, dt, cerca, L, Wd, libre_dim=True, dim_prior=(L, Wd))
                    if cal > .6: L, Wd = .9 * L + .1 * l2, .9 * Wd + .1 * w2
                    elif cal >= .25: Hn, _, _, cal, n = C.refinar(pred, dt, cerca, L, Wd)
                else:
                    Hn, _, _, cal, n = C.refinar(pred, dt, cerca, L, Wd)
                if cal < .25 and n > 0: Hn = pred   # no se ven líneas confiables: me quedo con el movimiento
                Hc = Hn
            Hc = Hc / Hc[2, 2]
            out.append({'i': i, 't': round(i / fps, 2), 'H': np.round(Hc, 8).tolist(), 'cal': round(cal, 2), 'n': n})
            prev = g
            if len(out) % 100 == 0: print(len(out), 'cuadros', round(time.time() - t0), 's', flush=True)
        i += 1
    json.dump({'fps': fps, 'largo': L, 'ancho': Wd, 'cuadros': out}, open(salida, 'w'))
    print('fin', len(out), round(time.time() - t0), 's')


if __name__ == '__main__':
    main()
