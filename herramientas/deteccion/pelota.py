# Seguidor de pelota con zoom: en cada cuadro busca la pelota con lupa (recorte ampliado) cerca de donde
# se espera que esté, según dónde estaba y hacia dónde iba. Si la pierde mucho tiempo, la vuelve a buscar
# en toda la cancha con las candidatas de la pasada.
# Uso: python pelota.py modelo.onnx video.mp4 pasada.json cesped.json pelota.json [barrido.json]
# Con barrido.json (salida de barrido.py) usa esas candidatas, mucho mejores en video de baja resolución.
import sys, os, json, cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detector import Detector

modelo, video, pasada, borde_f, salida = sys.argv[1:6]
BARRIDO = json.load(open(sys.argv[6])) if len(sys.argv) > 6 else None
P = json.load(open(pasada)); C = P['cuadros']; ANCHO, ALTO = P['ancho'], P['alto']
BORDE = json.load(open(borde_f)); N = len(C)
det = Detector(modelo, int(os.environ.get('HILOS', 4)))
VENT = (320, 240)            # tamaño base de la lupa (se amplía x2 para el detector)
MAX_PERDIDA = 10             # cuadros (2 s a 5 por segundo) siguiendo la predicción antes de buscar de nuevo
PEL_MIN_NUEVA = float(os.environ.get('PEL_MIN_NUEVA', .50))  # confianza para "encontrar" una pelota nueva sin historia
UMBRAL_LUPA = float(os.environ.get('UMBRAL_LUPA', .40))      # confianza mínima para seguirla con la lupa
UMBRAL_CERCA = float(os.environ.get('UMBRAL_CERCA', .20))    # ...o menor, si está muy cerca de donde se esperaba
MARGEN_NUEVA = float(os.environ.get('MARGEN_NUEVA', -5))     # px sobre el borde de la cancha (negativo = dentro) para buscar de nuevo

def en_cesped(k, x, y, margen=15):
    b = BORDE[k]
    return y >= b[min(len(b) - 1, max(0, int(x * len(b) / ANCHO)))] - margen

def es_cabeza(k, x, y):
    return any(p['b'][0] < x < p['b'][0] + p['b'][2] and p['b'][1] < y < p['b'][1] + p['b'][3] * .3 for p in C[k]['personas'])

def candidatas_pasada(k):
    fuente = BARRIDO[k] if BARRIDO else C[k]['pelotas']
    return [(b['x'], b['y'], b['c']) for b in fuente
            if b['d'] < 40 and en_cesped(k, b['x'], b['y'], 15) and not es_cabeza(k, b['x'], b['y'])]

def lupa(f, k, q, escala):
    w, h = int(VENT[0] * escala), int(VENT[1] * escala)
    x0 = int(min(max(0, q[0] - w / 2), ANCHO - w)); y0 = int(min(max(0, q[1] - h / 2), ALTO - h))
    res = det.correr(f[y0:y0 + h, x0:x0 + w], x0, y0, ((32, .03),))
    return [(x + bw / 2, y + bh / 2, c) for _, c, x, y, bw, bh in res
            if (bw + bh) / 2 < 40 and en_cesped(k, x + bw / 2, y + bh / 2, 40) and not es_cabeza(k, x + bw / 2, y + bh / 2)]

cap = cv2.VideoCapture(video); objetivo = {c['i']: k for k, c in enumerate(C)}
pel = [None] * N; estado = None   # estado: {'p': (x, y), 'v': (vx, vy), 'k': cuadro, 'quieto': cuadros sin moverse}
prohibidos = []                   # lugares donde se "pegó" a algo que no es la pelota (logos, marcas)
i = 0; k = -1
while k < N - 1:
    ok = cap.grab()
    if not ok: break
    if i not in objetivo: i += 1; continue
    k = objetivo[i]; i += 1
    _, f = cap.retrieve()
    globales = [c for c in candidatas_pasada(k) if not any(np.hypot(c[0] - a, c[1] - b) < 15 for a, b in prohibidos)]
    elegido = None
    if estado and k - estado['k'] <= MAX_PERDIDA:
        h = k - estado['k']
        q = (estado['p'][0] + estado['v'][0] * h, estado['p'][1] + estado['v'][1] * h)
        cands = lupa(f, k, q, min(2.0, 1 + .25 * (h - 1))) + globales
        cands = [c for c in cands if not any(np.hypot(c[0] - a, c[1] - b) < 15 for a, b in prohibidos)]
        radio = 50 + 35 * h
        mejor = None
        for x, y, c in cands:
            d = np.hypot(x - q[0], y - q[1])
            if not (c >= UMBRAL_LUPA or (c >= UMBRAL_CERCA and d < radio * .5)): continue
            s = c * np.exp(-(d / radio) ** 2)
            if d < radio * 2 and (mejor is None or s > mejor[0]): mejor = (s, x, y, c)
        if mejor:
            _, x, y, c = mejor; elegido = (x, y, 'lupa')
            vx, vy = (x - estado['p'][0]) / h, (y - estado['p'][1]) / h
            mov = np.hypot(x - estado['p'][0], y - estado['p'][1])
            estado = {'p': (x, y), 'v': (.6 * vx + .4 * estado['v'][0], .6 * vy + .4 * estado['v'][1]), 'k': k,
                      'quieto': estado['quieto'] + 1 if mov < 3 else 0}
            # pegada a algo fijo durante 3 s sin ninguna jugadora cerca: no es la pelota
            if estado['quieto'] >= 15 and not any(np.hypot(x - (p['b'][0] + p['b'][2] / 2), y - (p['b'][1] + p['b'][3])) < p['b'][3] * 1.5 for p in C[k]['personas']):
                prohibidos.append((x, y)); estado = None
                for kk in range(max(0, k - 15), k + 1):
                    if pel[kk] and np.hypot(pel[kk][0] - x, pel[kk][1] - y) < 15: pel[kk] = None
                elegido = None
    if elegido is None and (estado is None or k - estado['k'] > MAX_PERDIDA):
        # buscar de nuevo en toda la cancha: la candidata más confiable de la pasada, confirmada con lupa
        for x, y, c in sorted(globales, key=lambda c: -c[2]):
            if c < .12: break
            if not en_cesped(k, x, y, MARGEN_NUEVA): continue
            conf = max([cc for xx, yy, cc in lupa(f, k, (x, y), 1.0) if np.hypot(xx - x, yy - y) < 15] + [0])
            if max(c, conf) >= PEL_MIN_NUEVA or conf >= .2:
                elegido = (x, y, 'nueva'); estado = {'p': (x, y), 'v': (0, 0), 'k': k, 'quieto': 0}; break
    pel[k] = elegido
    if k % 100 == 0: print(k, 'cuadros', flush=True)

# rellenar huecos cortos (hasta 1 s) con línea recta
conocidos = [k for k in range(N) if pel[k]]
for a, b in zip(conocidos, conocidos[1:]):
    if 1 < b - a <= 6:
        for k in range(a + 1, b):
            t = (k - a) / (b - a); pel[k] = (pel[a][0] + t * (pel[b][0] - pel[a][0]), pel[a][1] + t * (pel[b][1] - pel[a][1]), 'int')
json.dump({'pel': pel, 'prohibidos': prohibidos}, open(salida, 'w'))
print('pelota en', sum(1 for p in pel if p), 'de', N, 'cuadros; vista', sum(1 for p in pel if p and p[2] != 'int'))
