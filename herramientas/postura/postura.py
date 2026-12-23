# Análisis de postura en gimnasio (vista de frente): esqueleto con MediaPipe Pose (licencia Apache 2.0)
# y medidas por repetición: inclinación de hombros y de cadera, rodillas hacia adentro y lado de mayor carga.
# Uso: postura.py modelo.task video.mp4 salida.mp4 resumen.json [fps_analisis]
# Todas las medidas son en el plano de la imagen (2D): sirven para comparar y detectar desbalances,
# no reemplazan una plataforma de fuerza.
import sys, json
import numpy as np, cv2
import mediapipe as mp
from mediapipe.tasks import python as mpt
from mediapipe.tasks.python import vision
from scipy.signal import find_peaks
from scipy.ndimage import uniform_filter1d

# índices de MediaPipe (izquierda/derecha son de la jugadora)
HI, HD, CI, CD, MI, MD = 11, 12, 13, 14, 15, 16
CAI, CAD, RI, RD, TI, TD = 23, 24, 25, 26, 27, 28
HUESOS = [(HI, HD), (HI, CI), (CI, MI), (HD, CD), (CD, MD), (HI, CAI), (HD, CAD), (CAI, CAD),
          (CAI, RI), (RI, TI), (CAD, RD), (RD, TD), (TI, 31), (TD, 32), (27, 29), (28, 30)]
import os
ZONA = [float(v) for v in os.environ.get('ZONA', '0,1').split(',')]
VERDE, AMARILLO, ROJO = (60, 190, 60), (0, 215, 255), (40, 40, 220)


def semaforo(v, a, b):
    return VERDE if v < a else AMARILLO if v < b else ROJO


def inclinacion(p_izq, p_der):
    """Grados respecto de la horizontal y qué lado queda más bajo."""
    dx, dy = p_izq[0] - p_der[0], p_izq[1] - p_der[1]
    ang = np.degrees(np.arctan2(abs(dy), abs(dx)))
    return ang, ('izquierdo' if dy > 0 else 'derecho')


def valgo(cad, rod, tob, lado):
    """Ángulo de proyección frontal de la rodilla: cuánto se desvía la rodilla de la línea cadera-tobillo.
    Positivo = rodilla hacia adentro."""
    v1, v2 = cad - rod, tob - rod
    ang = 180 - np.degrees(np.arccos(np.clip(np.dot(v1, v2) / (np.linalg.norm(v1) * np.linalg.norm(v2) + 1e-9), -1, 1)))
    # hacia adentro: de frente, la rodilla izquierda de la jugadora está a la derecha de la imagen
    t = (rod[1] - cad[1]) / (tob[1] - cad[1] + 1e-9); x_linea = cad[0] + t * (tob[0] - cad[0])
    adentro = (rod[0] < x_linea) if lado == 'izq' else (rod[0] > x_linea)
    return ang if adentro else -ang


def elegir(poses, W, H, previa, x0=0):
    """Se queda con la persona que hace el ejercicio: la que está más adelante (pies más abajo en la imagen)
    entre las que están cerca del centro de la zona; si hay una muy cerca de la del cuadro anterior, sigue con esa."""
    cand = []
    for lm in poses:
        p = np.array([[l.x * W + x0, l.y * H] for l in lm])
        cadera = (p[CAI] + p[CAD]) / 2; pies = max(p[TI][1], p[TD][1])
        cand.append((p, cadera, pies))
    if not cand: return None
    if previa is not None:
        d = [np.linalg.norm(c[1] - previa) for c in cand]
        if min(d) < .08 * H: return cand[int(np.argmin(d))][0]
    centro = x0 + W / 2
    centrales = [c for c in cand if abs(c[1][0] - centro) < .3 * W] or cand
    return max(centrales, key=lambda c: c[2])[0]


def main():
    modelo, video, salida, resp = sys.argv[1:5]; FPS = float(sys.argv[5]) if len(sys.argv) > 5 else 30
    op = vision.PoseLandmarkerOptions(base_options=mpt.BaseOptions(model_asset_path=modelo),
                                      running_mode=vision.RunningMode.VIDEO, num_poses=4,
                                      min_pose_detection_confidence=.5, min_tracking_confidence=.5)
    det = vision.PoseLandmarker.create_from_options(op)
    cap = cv2.VideoCapture(video); fps = cap.get(5); W, H = int(cap.get(3)), int(cap.get(4)); paso = max(1, round(fps / FPS))
    cuadros, imgs, i, previa = [], [], 0, None
    while True:
        ok, f = cap.read()
        if not ok: break
        if i % paso == 0:
            # zona de trabajo (por ejemplo, entre los soportes de la barra), en fracción del ancho
            x0, x1 = int(ZONA[0] * W), int(ZONA[1] * W)
            img = np.ascontiguousarray(cv2.cvtColor(f[:, x0:x1], cv2.COLOR_BGR2RGB))
            r = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=img), int(i * 1000 / fps))
            p = elegir(r.pose_landmarks, x1 - x0, H, previa, x0) if r.pose_landmarks else None
            if p is not None: previa = (p[CAI] + p[CAD]) / 2
            cuadros.append(p); imgs.append(i)
        i += 1
    n = len(cuadros); ok = np.array([c is not None for c in cuadros])
    # medidas por cuadro
    M = {k: np.full(n, np.nan) for k in ('hombros', 'cadera', 'valgo_izq', 'valgo_der', 'carga', 'altura_cadera')}
    lado_h, lado_c = [None] * n, [None] * n
    for k, p in enumerate(cuadros):
        if p is None: continue
        M['hombros'][k], lado_h[k] = inclinacion(p[HI], p[HD]); M['cadera'][k], lado_c[k] = inclinacion(p[CAI], p[CAD])
        M['valgo_izq'][k] = valgo(p[CAI], p[RI], p[TI], 'izq'); M['valgo_der'][k] = valgo(p[CAD], p[RD], p[TD], 'der')
        # carga: corrimiento de la cadera respecto del centro de los pies, en % del ancho entre pies
        # (positivo = hacia la izquierda de la jugadora, que de frente es la derecha de la imagen)
        pies = (p[TI] + p[TD]) / 2; ancho = abs(p[TI][0] - p[TD][0]) + 1e-6
        M['carga'][k] = 100 * (((p[CAI] + p[CAD]) / 2)[0] - pies[0]) / ancho
        M['altura_cadera'][k] = ((p[CAI] + p[CAD]) / 2)[1]
    for k in M:
        v = M[k]; m = ~np.isnan(v)
        if m.sum() > 3: M[k][m] = uniform_filter1d(v[m], 5)
    # repeticiones: cada vez que la cadera baja y vuelve a subir
    y = M['altura_cadera']; yy = np.where(np.isnan(y), np.nanmedian(y), y)
    muslo = np.nanmedian([np.linalg.norm(p[CAI] - p[RI]) for p in cuadros if p is not None])
    fondos, _ = find_peaks(yy, prominence=.35 * muslo, distance=int(FPS * .8))
    parado = np.nanpercentile(yy, 10)
    reps = []
    for j, fk in enumerate(fondos):
        ini = fk
        while ini > 0 and yy[ini - 1] < yy[ini] and yy[ini] > parado + .15 * muslo: ini -= 1
        fin = fk
        while fin < n - 1 and yy[fin + 1] < yy[fin] and yy[fin] > parado + .15 * muslo: fin += 1
        s = slice(ini, fin + 1)
        def mx(a): return float(np.nanmax(a[s])) if np.any(~np.isnan(a[s])) else None
        hl = [lado_h[q] for q in range(ini, fin + 1) if lado_h[q]]; cl = [lado_c[q] for q in range(ini, fin + 1) if lado_c[q]]
        carga = float(np.nanmean(M['carga'][s]))
        reps.append({'rep': j + 1, 'inicio_s': round(imgs[ini] / fps, 2), 'fondo_s': round(imgs[fk] / fps, 2), 'fin_s': round(imgs[fin] / fps, 2),
                     'bajada_s': round((imgs[fk] - imgs[ini]) / fps, 2), 'subida_s': round((imgs[fin] - imgs[fk]) / fps, 2),
                     'hombros_max_grados': round(mx(M['hombros']), 1), 'hombro_mas_bajo': max(set(hl), key=hl.count) if hl else None,
                     'cadera_max_grados': round(mx(M['cadera']), 1), 'cadera_lado_mas_bajo': max(set(cl), key=cl.count) if cl else None,
                     'rodilla_izq_adentro_max': round(mx(M['valgo_izq']), 1), 'rodilla_der_adentro_max': round(mx(M['valgo_der']), 1),
                     'corrimiento_medio_pct': round(carga, 1), 'carga_mayor': 'izquierda' if carga > 0 else 'derecha'})
    json.dump({'repeticiones': reps, 'cuadros_con_jugadora_pct': round(100 * ok.mean())}, open(resp, 'w'), indent=1, ensure_ascii=False)
    # video
    cap = cv2.VideoCapture(video); vw = cv2.VideoWriter(salida, cv2.VideoWriter_fourcc(*'mp4v'), fps / paso, (W, H)); i = k = 0
    while k < n:
        ok_, f = cap.read()
        if not ok_: break
        if i % paso: i += 1; continue
        p = cuadros[k]
        if p is not None:
            for a, b in HUESOS: cv2.line(f, tuple(p[a].astype(int)), tuple(p[b].astype(int)), (255, 255, 255), 3)
            for q, v in ((RI, M['valgo_izq'][k]), (RD, M['valgo_der'][k])):
                cv2.circle(f, tuple(p[q].astype(int)), 12, semaforo(max(v, 0) if not np.isnan(v) else 0, 8, 15), -1)
            for q in (HI, HD, CAI, CAD, TI, TD): cv2.circle(f, tuple(p[q].astype(int)), 8, AMARILLO, -1)
            cv2.line(f, tuple(p[HI].astype(int)), tuple(p[HD].astype(int)), semaforo(M['hombros'][k], 3, 6), 5)
            cv2.line(f, tuple(p[CAI].astype(int)), tuple(p[CAD].astype(int)), semaforo(M['cadera'][k], 3, 6), 5)
        rep = sum(1 for r in reps if imgs[k] / fps >= r['fondo_s'])
        cv2.rectangle(f, (20, 20), (640, 330), (15, 15, 15), -1)
        filas = [(f'Repeticion {rep}', (255, 255, 255))]
        if p is not None:
            v = M['hombros'][k]; filas.append((f'Hombros: {v:.1f} grados (baja el {lado_h[k]})', semaforo(v, 3, 6)))
            v = M['cadera'][k]; filas.append((f'Cadera: {v:.1f} grados (baja el {lado_c[k]})', semaforo(v, 3, 6)))
            vi, vd = M['valgo_izq'][k], M['valgo_der'][k]
            filas.append((f'Rodilla izq adentro: {max(vi, 0):.0f} grados', semaforo(max(vi, 0), 8, 15)))
            filas.append((f'Rodilla der adentro: {max(vd, 0):.0f} grados', semaforo(max(vd, 0), 8, 15)))
            c = M['carga'][k]; filas.append((f'Corrida hacia la {"izquierda" if c > 0 else "derecha"}: {abs(c):.0f}%', semaforo(abs(c), 10, 20)))
        for r_, (t, col) in enumerate(filas): cv2.putText(f, t, (36, 65 + 50 * r_), 0, 1.0, col, 2)
        vw.write(f); i += 1; k += 1
    vw.release(); print(json.dumps(reps, ensure_ascii=False, indent=1)); print('jugadora encontrada en', round(100 * ok.mean()), '% de los cuadros')


if __name__ == '__main__':
    main()
