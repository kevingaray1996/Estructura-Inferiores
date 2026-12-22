# Arma el video con todo dibujado: equipos, pelota, poseedora, contador de pases y pérdidas.
import sys, json, numpy as np, cv2
video, pasada, analisis, salida = sys.argv[1:5]
P = json.load(open(pasada)); C = P['cuadros']; A = json.load(open(analisis))
pel, pos, eqs, jug, ev = A['pel'], A['pos'], A['eq'], A['jug'], A['ev']
idx = {c['i']: k for k, c in enumerate(C)}; I = [c['i'] for c in C]
COL = {'propio': (0, 215, 255), 'rival': (180, 80, 255), 'arbitra': (230, 200, 0), 'otro': (150, 150, 150)}
NOM = {'propio': 'COMUNICACIONES', 'rival': 'RIVAL'}
cap = cv2.VideoCapture(video); fps = cap.get(5)
S = 1280 / P.get('ancho', 1920)
vw = cv2.VideoWriter(salida, cv2.VideoWriter_fourcc(*'mp4v'), fps, (1280, 720))
i = 0
def mezclar(a, b, f): return a + (b - a) * f
while True:
    ok, f = cap.read()
    if not ok or i > I[-1]: break
    k = np.searchsorted(I, i, 'right') - 1; k2 = min(k + 1, len(I) - 1)
    fr = 0 if k2 == k else (i - I[k]) / (I[k2] - I[k])
    f = cv2.resize(f, (1280, 720))
    # jugadoras (interpoladas por identidad)
    sig = {j['id']: j for j in jug[k2]}
    for j in jug[k]:
        e = j['eqf'] if j.get('eqf', 'otro') != 'otro' and j.get('fr', 0) >= .15 else eqs[str(j['id'])]; b = np.array(j['b'], float)
        if j['id'] in sig: b = mezclar(b, np.array(sig[j['id']]['b'], float), fr)
        x, y, w, h = (b * S).astype(int)
        t_ = A['ten'][k]; tiene = bool(pos[k]) and t_ is not None and t_['id'] == j['id']
        if e in ('propio', 'rival'):
            cv2.ellipse(f, (x + w // 2, y + h), (max(8, w // 2 + 3), max(3, h // 7)), 0, 0, 360, COL[e], 4 if tiene else 2)
            if tiene: cv2.drawMarker(f, (x + w // 2, y - 8), COL[e], cv2.MARKER_TRIANGLE_DOWN, 14, 3)
    # pelota con estela
    for kk in range(max(0, k - 8), k + 1):
        if pel[kk]:
            cv2.circle(f, (int(pel[kk][0] * S), int(pel[kk][1] * S)), 2, (255, 255, 255), -1)
    if pel[k]:
        p = np.array(pel[k][:2])
        if pel[k2]: p = mezclar(p, np.array(pel[k2][:2]), fr)
        cv2.circle(f, tuple((p * S).astype(int)), 11, (255, 255, 255), 2 if pel[k][2] == 'det' else 1)
    # contador
    t = i / fps; pasados = [e for e in ev if e['t2'] <= t]
    pa = {q: sum(1 for e in pasados if e['tipo'] == 'pase' and e['eq'] == q) for q in NOM}
    pe = {q: sum(1 for e in pasados if e['tipo'] == 'perdida' and e['eq'] == q) for q in NOM}
    cv2.rectangle(f, (0, 650), (1280, 720), (0, 0, 0), -1)
    cv2.putText(f, f"COMUNICACIONES  pases {pa['propio']}  perdidas {pe['propio']}", (20, 680), 0, .75, COL['propio'], 2)
    cv2.putText(f, f"RIVAL  pases {pa['rival']}  perdidas {pe['rival']}", (20, 708), 0, .75, COL['rival'], 2)
    cv2.putText(f, f"{int(t // 60)}:{int(t % 60):02d}", (1180, 695), 0, .8, (255, 255, 255), 2)
    rec = [e for e in pasados if t - e['t2'] < 1.5]
    if rec:
        e = rec[-1]; txt = ('PASE ' if e['tipo'] == 'pase' else 'PERDIDA ') + NOM[e['eq']]
        cv2.rectangle(f, (440, 12), (840, 56), (0, 0, 0), -1); cv2.putText(f, txt, (455, 44), 0, .9, COL[e['eq']], 2)
    vw.write(f); i += 1
vw.release()
