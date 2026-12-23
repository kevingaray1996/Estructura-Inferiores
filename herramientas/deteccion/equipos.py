# Paso de "configuración del partido": agrupa a las personas de la cancha por color de camiseta
# y arma una hoja con ejemplos de cada grupo, para que el analista diga qué es cada grupo
# (equipo A, equipo B, árbitro, arquero A, arquero B, otro).
# Uso: equipos.py pasada.json video.mp4 grupos.json hoja.jpg [cantidad_de_grupos]
import sys, json
import numpy as np, cv2


def vector(hu):
    return np.sqrt(np.array(hu))          # raíz: distancia de Hellinger entre histogramas


def kmedias(X, k, it=60, semilla=0):
    rng = np.random.default_rng(semilla); C = [X[rng.integers(len(X))]]
    for _ in range(1, k):                 # arranque k-means++
        d = np.min([((X - c) ** 2).sum(1) for c in C], 0); C.append(X[rng.choice(len(X), p=d / d.sum())])
    C = np.array(C)
    for _ in range(it):
        a = np.argmin(((X[:, None] - C[None]) ** 2).sum(2), 1)
        C = np.array([X[a == j].mean(0) if (a == j).any() else C[j] for j in range(k)])
    return C, a


def main():
    pas, video, salida, hoja = sys.argv[1:5]; k = int(sys.argv[5]) if len(sys.argv) > 5 else 6
    P = json.load(open(pas)); L, W = P['largo'], P['ancho']
    filas = []
    for c in P['cuadros']:
        for p in c['personas']:
            if p['hu'] and abs(p['m'][0]) <= L / 2 and abs(p['m'][1]) <= W / 2 and p['c'] > .45 and p['b'][3] > 18:
                filas.append((c['i'], p['b'], vector(p['hu'])))
    X = np.array([f[2] for f in filas]); C, a = kmedias(X, k)
    cnt = np.bincount(a, minlength=k)
    json.dump({'centros': C.round(4).tolist(), 'cantidad': cnt.tolist()}, open(salida, 'w'))
    # hoja: una fila por grupo, 14 ejemplos al azar
    cap = cv2.VideoCapture(video); rng = np.random.default_rng(1); filas_img = []
    for j in range(k):
        idx = np.where(a == j)[0]; sel = rng.choice(idx, min(14, len(idx)), replace=False) if len(idx) else []
        tiles = []
        for s in sorted(sel, key=lambda s: filas[s][0]):
            i, (x, y, w, h), _ = filas[s]; cap.set(1, i); _, f = cap.read()
            cx, cy = x + w / 2, y + h / 2; r = max(w, h) * .8
            cr = f[int(max(0, cy - r)):int(cy + r), int(max(0, cx - r)):int(cx + r)]
            tiles.append(cv2.resize(cr, (80, 80)) if cr.size else np.zeros((80, 80, 3), np.uint8))
        while len(tiles) < 14: tiles.append(np.zeros((80, 80, 3), np.uint8))
        fila = np.hstack(tiles); fila = np.hstack([np.zeros((80, 170, 3), np.uint8), fila])
        cv2.putText(fila, f'grupo {j}', (8, 35), 0, .8, (255, 255, 255), 2)
        cv2.putText(fila, f'{cnt[j]} vistas', (8, 65), 0, .6, (200, 200, 200), 1)
        filas_img.append(fila)
    cv2.imwrite(hoja, np.vstack(filas_img)); print('grupos', cnt.tolist())


if __name__ == '__main__':
    main()
