import numpy as np, cv2, onnxruntime as ort

class Detector:
    def __init__(self, modelo, hilos=4):
        so = ort.SessionOptions(); so.intra_op_num_threads = hilos
        self.s = ort.InferenceSession(modelo, so, providers=['CPUExecutionProvider'])
        self.inp = self.s.get_inputs()[0]; self.H, self.W = self.inp.shape[2], self.inp.shape[3]
        g, st = [], []
        for k in (8, 16, 32):
            h, w = self.H // k, self.W // k
            xv, yv = np.meshgrid(np.arange(w), np.arange(h))
            g.append(np.stack((xv, yv), 2).reshape(-1, 2)); st.append(np.full((h * w, 1), k))
        self.G, self.ST = np.concatenate(g), np.concatenate(st)

    def correr(self, img, ox=0, oy=0, clases=((0, .35), (32, .08))):
        h0, w0 = img.shape[:2]; r = min(self.H / h0, self.W / w0)
        pad = np.full((self.H, self.W, 3), 114, np.uint8)
        pad[:int(h0 * r), :int(w0 * r)] = cv2.resize(img, (int(w0 * r), int(h0 * r)), interpolation=cv2.INTER_LINEAR)
        o = self.s.run(None, {self.inp.name: pad.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
        xy = (o[:, :2] + self.G) * self.ST; wh = np.exp(o[:, 2:4]) * self.ST
        sc = o[:, 4:5] * o[:, 5:]; res = []
        for cls, u in clases:
            c = sc[:, cls]; m = c > u
            if not m.any(): continue
            b = np.concatenate([xy[m] - wh[m] / 2, wh[m]], 1) / r; cm = c[m]
            for k in np.array(cv2.dnn.NMSBoxes(b.tolist(), cm.tolist(), u, .45)).flatten():
                x, y, w, h = b[k]; res.append((cls, float(cm[k]), x + ox, y + oy, w, h))
        return res

def mosaicos(W, H, tw, th, solape=64):
    xs = list(range(0, max(1, W - tw) + 1, tw - solape)); ys = list(range(0, max(1, H - th) + 1, th - solape))
    if xs[-1] + tw < W: xs.append(W - tw)
    if ys[-1] + th < H: ys.append(H - th)
    return [(x, y, tw, th) for y in ys for x in xs]

def unir(dets, dist=10):
    fin = []
    for d in sorted(dets, key=lambda d: -d[1]):
        cx, cy = d[2] + d[4] / 2, d[3] + d[5] / 2
        if all(not (d[0] == e[0] and abs(cx - e[2] - e[4] / 2) < max(dist, e[4] / 2) and abs(cy - e[3] - e[5] / 2) < max(dist, e[5] / 2)) for e in fin):
            fin.append(d)
    return fin

def color_cancha(video, muestras=12):
    """Color típico del césped de este video (natural o sintético): mediana de tono y saturación
    en la parte media-baja de la imagen, donde casi siempre hay cancha."""
    cap = cv2.VideoCapture(video); n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)); hs = []
    for i in range(muestras):
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(n * (i + .5) / muestras)); ok, f = cap.read()
        if not ok: continue
        h, w = f.shape[:2]; hsv = cv2.cvtColor(f[int(h * .6):int(h * .9), int(w * .25):int(w * .75)], cv2.COLOR_BGR2HSV).reshape(-1, 3)
        verde = hsv[(hsv[:, 0] > 25) & (hsv[:, 0] < 95) & (hsv[:, 1] > 30)]
        if len(verde): hs.append(np.median(verde, 0))
    m = np.median(hs, 0)
    return {'h': float(m[0]), 's': float(m[1])}

def mascara_cesped(hsv, cancha):
    return (np.abs(hsv[..., 0].astype(int) - cancha['h']) <= 10) & (hsv[..., 1] > cancha['s'] * .72) & (hsv[..., 2] > 30)

def tiene_cesped(tile, cancha):
    hsv = cv2.cvtColor(cv2.resize(tile, (64, 64)), cv2.COLOR_BGR2HSV)
    return mascara_cesped(hsv, cancha).mean() > 0.25
