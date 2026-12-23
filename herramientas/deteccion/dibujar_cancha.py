# Video con el análisis en metros + mapas de calor.
#  - Marca chica arriba de la cabeza con el color del equipo (nada en los pies).
#  - Las personas fuera de la cancha se ven en gris: no cuentan para nada.
#  - Líneas de la cancha calculadas, mini cancha vista desde arriba y contador.
# Uso: dibujar_cancha.py video.mp4 calib.json analisis.json salida.mp4 calor.png
import sys, os, json
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from calibrar import lineas_modelo, proyectar

GRIS = (150, 150, 150)


def color_rol(rol, eqs):
    if rol in ('A', 'arqA'): return tuple(eqs['A']['color'])
    if rol in ('B', 'arqB'): return tuple(eqs['B']['color'])
    if rol == 'arbitro': return (30, 30, 30)
    return GRIS


def marca(img, x, y, col, tipo, grande=False):
    s = 9 if grande else 6
    if tipo == 'arq':
        cv2.rectangle(img, (x - s, y - 2 * s), (x + s, y), col, -1); cv2.rectangle(img, (x - s, y - 2 * s), (x + s, y), (255, 255, 255), 1)
    elif tipo == 'fuera':
        cv2.circle(img, (x, y - 4), 3, GRIS, -1)
    else:
        pts = np.array([[x - s, y - 2 * s], [x + s, y - 2 * s], [x, y]], np.int32)
        cv2.fillPoly(img, [pts], col); cv2.polylines(img, [pts], True, (255, 255, 255) if col != (255, 255, 255) else (60, 60, 60), 1)
    if grande: cv2.circle(img, (x, y - s), 2 * s + 3, (0, 215, 255), 2)


def cancha_vacia(L, W, esc, borde=8):
    w, h = int(L * esc) + 2 * borde, int(W * esc) + 2 * borde
    img = np.full((h, w, 3), (40, 90, 40), np.uint8)
    P = lineas_modelo(L, W, paso=.2)
    for x, y in P: cv2.circle(img, (int((x + L / 2) * esc) + borde, int((y + W / 2) * esc) + borde), 1, (235, 235, 235), -1)
    return img, lambda x, y: (int((x + L / 2) * esc) + borde, int((y + W / 2) * esc) + borde)


def mapa_calor(A, L, W, nombre, ataca, esc=7):
    img, _ = cancha_vacia(L, W, esc, 10)
    h = cv2.GaussianBlur(np.array(A, float), (0, 0), 2.5)
    if h.max() > 0: h = h / h.max()
    h = cv2.resize(h, (int(L * esc), int(W * esc)))
    lut = np.zeros((256, 3), np.uint8)
    for i in range(256):        # amarillo -> naranja -> rojo
        f = i / 255; lut[i] = (0, int(255 * (1 - .75 * f)), 255)
    col = lut[(h * 255).astype(np.uint8)]; a = np.clip(h * 1.4, 0, .85)[..., None]
    roi = img[10:10 + col.shape[0], 10:10 + col.shape[1]]
    img[10:10 + col.shape[0], 10:10 + col.shape[1]] = (roi * (1 - a) + col * a).astype(np.uint8)
    P = lineas_modelo(L, W, paso=.2)
    for x, y in P: cv2.circle(img, (int((x + L / 2) * esc) + 10, int((y + W / 2) * esc) + 10), 1, (235, 235, 235), -1)
    top = np.full((50, img.shape[1], 3), 20, np.uint8)
    flecha = '-->' if ataca == 'der' else '<--'
    cv2.putText(top, f'{nombre}   ataca {flecha}', (12, 34), 0, .9, (255, 255, 255), 2)
    return np.vstack([top, img])


def main():
    video, calp, anp, salida, calorp = sys.argv[1:6]
    Cal = json.load(open(calp)); A = json.load(open(anp)); L, W = A['largo'], A['ancho']; eqs = A['equipos']
    Hs = {c['i']: np.array(c['H']) for c in Cal['cuadros']}; idx = A['i']; n = len(idx)
    P = lineas_modelo(L, W, paso=1.0)
    cap = cv2.VideoCapture(video); fps = cap.get(5); Wpx, Hpx = int(cap.get(3)), int(cap.get(4))
    vw = cv2.VideoWriter(salida, cv2.VideoWriter_fourcc(*'mp4v'), fps, (Wpx, Hpx + 60))
    mini, a_mini = cancha_vacia(L, W, 2.4)
    paso = idx[1] - idx[0]; fr = 0; acum = {'A': {'pases': 0, 'perdidas': 0, 'pos': 0}, 'B': {'pases': 0, 'perdidas': 0, 'pos': 0}}
    ev_por_k = {}
    for e in A['ev']: ev_por_k.setdefault(e['k'], []).append(e)
    cartel, cartel_hasta = None, -1
    while True:
        ok, f = cap.read()
        if not ok: break
        kf = fr / paso; k0 = min(int(kf), n - 1); k1 = min(k0 + 1, n - 1); u = kf - k0
        if fr % paso == 0 and k0 < n:
            for e in ev_por_k.get(k0, []):
                acum[e['eq']]['pases' if e['tipo'] == 'pase' else 'perdidas'] += 1
                cartel = e; cartel_hasta = fr + int(fps * 1.5)
            if A['ten'][k0]: acum[A['ten'][k0]['eq']]['pos'] += 1
        H = Hs[idx[k0]] * (1 - u) + Hs[idx[k1]] * u
        uv, okp = proyectar(H, P)
        capa = f.copy()
        for (x, y), o in zip(uv, okp):
            if o and 0 <= x < Wpx and 0 <= y < Hpx: cv2.circle(capa, (int(x), int(y)), 1, (0, 255, 255), -1)
        f = cv2.addWeighted(capa, .5, f, .5, 0)
        j1 = {j['id']: j for j in A['jug'][k1]}; ten = A['ten'][k0]
        mm = mini.copy()
        for j in A['jug'][k0]:
            b = np.array(j['b'], float)
            if j['id'] in j1: b = b * (1 - u) + np.array(j1[j['id']]['b'], float) * u
            x, y = int(b[0] + b[2] / 2), int(b[1] - 3)
            if not j['dentro']: marca(f, x, int(b[1] + 2), GRIS, 'fuera'); continue
            col = color_rol(j['rol'], eqs)
            marca(f, x, y, col, 'arq' if j['rol'] in ('arqA', 'arqB') else 'jug', grande=bool(ten and ten['id'] == j['id']))
            cv2.circle(mm, a_mini(*j['m']), 4, col, -1); cv2.circle(mm, a_mini(*j['m']), 4, (255, 255, 255) if col != (255, 255, 255) else (60, 60, 60), 1)
        p = A['pel'][k0]
        if p:
            p1 = A['pel'][k1] or p
            px = [p['px'][i] * (1 - u) + p1['px'][i] * u for i in (0, 1)]
            cv2.circle(f, (int(px[0]), int(px[1])), 7, (0, 215, 255), 2)
            cv2.circle(mm, a_mini(*p['m']), 3, (0, 215, 255), -1)
        f[Hpx - mm.shape[0] - 6:Hpx - 6, Wpx - mm.shape[1] - 6:Wpx - 6] = mm
        if cartel and fr <= cartel_hasta:
            txt = ('PASE ' if cartel['tipo'] == 'pase' else 'PERDIDA ') + eqs[cartel['eq']]['nombre']
            cv2.rectangle(f, (Wpx // 2 - 230, 70), (Wpx // 2 + 230, 115), (20, 20, 20), -1)
            cv2.putText(f, txt, (Wpx // 2 - 215, 103), 0, .9, (0, 215, 255), 2)
        barra = np.full((60, Wpx, 3), 15, np.uint8); tot = max(1, acum['A']['pos'] + acum['B']['pos'])
        for r, e in enumerate(('A', 'B')):
            col = tuple(eqs[e]['color']); txt = f"{eqs[e]['nombre']}  pases {acum[e]['pases']}  perdidas {acum[e]['perdidas']}  posesion {round(100 * acum[e]['pos'] / tot)}%"
            cv2.circle(barra, (18, 18 + 26 * r), 7, col, -1)
            cv2.putText(barra, txt, (34, 25 + 26 * r), 0, .65, (255, 255, 255), 2)
        s = int(fr / fps); cv2.putText(barra, f'{s // 60}:{s % 60:02d}', (Wpx - 90, 40), 0, .9, (255, 255, 255), 2)
        vw.write(np.vstack([f, barra])); fr += 1
    vw.release()
    a = mapa_calor(A['calor']['A'], L, W, eqs['A']['nombre'], eqs['A'].get('ataca', 'der'))
    b = mapa_calor(A['calor']['B'], L, W, eqs['B']['nombre'], eqs['B'].get('ataca', 'izq'))
    cv2.imwrite(calorp, np.vstack([a, np.full((12, a.shape[1], 3), 255, np.uint8), b]))
    print('listo', fr, 'cuadros')


if __name__ == '__main__':
    main()
