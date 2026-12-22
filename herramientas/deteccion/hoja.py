# Hoja de recortes alrededor de la pelota, para revisar a ojo la secuencia.
import sys, json, cv2, numpy as np
video, pasada, an, salida, k0, k1, paso = sys.argv[1:8]; k0, k1, paso = int(k0), int(k1), int(paso)
P = json.load(open(pasada)); C = P['cuadros'] if isinstance(P, dict) else P; A = json.load(open(an))
COL = {'propio': (0, 215, 255), 'rival': (180, 80, 255), 'arbitra': (230, 200, 0), 'otro': (150, 150, 150)}
cap = cv2.VideoCapture(video); ims = []; ult = (960, 600)
for k in range(k0, k1, paso):
    cap.set(1, C[k]['i']); _, f = cap.read()
    for j in A['jug'][k]:
        x, y, w, h = map(int, j['b']); e = A['eq'][str(j['id'])]
        t = A['ten'][k]; cv2.rectangle(f, (x, y), (x + w, y + h), COL[e], 1)
        cv2.putText(f, str(j['id']), (x, y - 4), 0, .7, COL[e], 2)
    t = A['ten'][k]
    if A['pos'][k] and t: cv2.rectangle(f, (int(t['x'] - t['h'] * .3), int(t['y'] - t['h'])), (int(t['x'] + t['h'] * .3), int(t['y'])), COL['propio' if A['pos'][k] == 'p' else 'rival'], 6)
    if A['pel'][k]:
        ult = (int(A['pel'][k][0]), int(A['pel'][k][1])); cv2.circle(f, ult, 16, (255, 255, 255), 2 if A['pel'][k][2] == 'det' else 1)
    x0 = min(max(0, ult[0] - 320), 1920 - 640); y0 = min(max(0, ult[1] - 240), 1080 - 480)
    c = cv2.resize(f[y0:y0 + 480, x0:x0 + 640], (400, 300))
    cv2.putText(c, f"{C[k]['t']}s", (5, 25), 0, .8, (255, 255, 255), 2)
    for e in A['ev']:
        if e['t2'] == C[k]['t']: cv2.putText(c, e['tipo'].upper() + ' ' + e['eq'], (5, 290), 0, .9, (255, 255, 255), 3)
    ims.append(c)
while len(ims) % 5: ims.append(np.zeros_like(ims[0]))
cv2.imwrite(salida, np.vstack([np.hstack(ims[i:i + 5]) for i in range(0, len(ims), 5)]))
