# Sigue pelota y jugadoras en el tiempo, decide la poseedora y arma pases / pérdidas.
import sys, json, numpy as np, cv2
# Uso: python analizar.py pasada.json analisis.json cesped.json [pelota.json]
# Con pelota.json (salida de pelota.py, seguidor con zoom) se usa esa pelota en vez de la de la pasada.
entrada, salida, borde_f = sys.argv[1:4]
PELOTA_F = sys.argv[4] if len(sys.argv) > 4 else None
BORDE = json.load(open(borde_f))
D = json.load(open(entrada)); C = D['cuadros'] if isinstance(D, dict) else D
ANCHO = D.get('ancho', 1920) if isinstance(D, dict) else 1920
N = len(C)
for _k, _c in enumerate(C): _c['k'] = _k
dt = C[1]['t'] - C[0]['t'] if N > 1 else .2

def en_cesped(c, x, y, margen=0):
    b = BORDE[c['k']]
    return y >= b[min(len(b) - 1, max(0, int(x * len(b) / ANCHO)))] - margen

# ---------- jugadoras: seguimiento simple por cercanía ----------
pistas, sig = {}, 0
activas = {}  # id -> (cuadro, x, y, h)
for k, c in enumerate(C):
    ps = [p for p in c['personas'] if en_cesped(c, p['b'][0] + p['b'][2] / 2, p['b'][1] + p['b'][3], 15)]
    c['jug'] = []
    usados = set(); pares = []
    for j, p in enumerate(ps):
        x, y, w, h = p['b']; fx, fy = x + w / 2, y + h
        for pid, (kk, ax, ay, ah) in activas.items():
            if k - kk > 5: continue
            d = np.hypot(fx - ax, fy - ay)
            if d < max(ah, h) * (0.9 + 0.4 * (k - kk - 1)): pares.append((d, j, pid))
    asign = {}
    for d, j, pid in sorted(pares):
        if j in asign or pid in usados: continue
        asign[j] = pid; usados.add(pid)
    for j, p in enumerate(ps):
        x, y, w, h = p['b']; fx, fy = x + w / 2, y + h
        pid = asign.get(j)
        if pid is None: pid = sig; sig += 1; pistas[pid] = {'votos': {}}
        activas[pid] = (k, fx, fy, h)
        pistas[pid]['votos'][p['eq']] = pistas[pid]['votos'].get(p['eq'], 0) + p['fr'] + 0.01
        c['jug'].append({'id': pid, 'x': fx, 'y': fy, 'h': h, 'b': p['b'], 'eqf': p['eq'], 'fr': p['fr']})
    activas = {pid: v for pid, v in activas.items() if k - v[0] <= 5}
for pid, p in pistas.items():
    v = {e: s for e, s in p['votos'].items() if e != 'otro'}
    p['eq'] = max(v, key=v.get) if v else 'otro'

# ---------- pelota: tramos coherentes ----------
cand = []
for k, c in enumerate(C):
    lista = [b for b in c['pelotas'] if en_cesped(c, b['x'], b['y'], 10) and b['d'] < 40]
    # descartar "pelotas" que en realidad son la cabeza de una jugadora
    lista = [b for b in lista if not any(j['b'][0] < b['x'] < j['b'][0] + j['b'][2] and j['b'][1] < b['y'] < j['b'][1] + j['b'][3] * .3 for j in c['jug'])]
    cand.append(lista)
tramos = []
for k in range(N):
    for b in cand[k]:
        mejor = None
        for tr in tramos:
            kk, bb = tr['pts'][-1]
            if 0 < k - kk <= 4:
                d = np.hypot(b['x'] - bb['x'], b['y'] - bb['y'])
                if d < 160 * (k - kk) and (mejor is None or d < mejor[0]): mejor = (d, tr)
        if mejor and mejor[1]['pts'][-1][0] != k: mejor[1]['pts'].append((k, b)); mejor[1]['s'] += b['c']
        else: tramos.append({'pts': [(k, b)], 's': b['c']})
buenos = [t for t in tramos if t['s'] >= .45 or (len(t['pts']) >= 3 and t['s'] >= .3)]
def quieto_y_solo(t):
    # logos y escudos: "pelota" que no se mueve durante mucho tiempo y sin ninguna jugadora cerca
    if t['pts'][-1][0] - t['pts'][0][0] < 8: return False
    xy = np.array([[b['x'], b['y']] for _, b in t['pts']])
    if xy.std(0).max() > 8: return False
    cerca = 0
    for k, b in t['pts']:
        if any(np.hypot(b['x'] - j['x'], b['y'] - j['y']) < j['h'] * 1.0 for j in C[k]['jug']): cerca += 1
    return cerca < .3 * len(t['pts'])
buenos = [t for t in buenos if not quieto_y_solo(t)]
# quedarse con el mejor tramo en cada cuadro
pel = [None] * N; dueno = [0] * N
for t in sorted(buenos, key=lambda t: -t['s']):
    for k, b in t['pts']:
        if pel[k] is None: pel[k] = (b['x'], b['y'], 'det'); dueno[k] = t['s']
if PELOTA_F:
    pel = [tuple(p) if p else None for p in json.load(open(PELOTA_F))['pel']]
# rellenar huecos cortos (hasta 1 segundo)
conocidos = [k for k in range(N) if pel[k]]
for a, b in zip(conocidos, conocidos[1:]):
    if 1 < b - a <= int(1 / dt) + 1:
        for k in range(a + 1, b):
            f = (k - a) / (b - a); pel[k] = (pel[a][0] + f * (pel[b][0] - pel[a][0]), pel[a][1] + f * (pel[b][1] - pel[a][1]), 'int')

# ---------- poseedora ----------
def eq_de(j):
    if j['eqf'] != 'otro' and j['fr'] >= .15: return j['eqf']
    return pistas[j['id']]['eq']
pos = [None] * N; tenedora = [None] * N
for k, c in enumerate(C):
    if not pel[k]: continue
    bx, by, _ = pel[k]; mej = None
    for j in c['jug']:
        e = eq_de(j)
        if e not in ('propio', 'rival'): continue
        d = np.hypot(bx - j['x'], by - (j['y'] - j['h'] * .1)) / j['h']
        if d < .6 and (mej is None or d < mej[0]): mej = (d, j, e)
    if mej:
        d, j, e = mej; pos[k] = j['id']; tenedora[k] = {'eq': e, 'x': j['x'], 'y': j['y'], 'h': j['h'], 'd': d, 'id': j['id']}

# tramos de tenencia: misma jugadora (por lugar, no por identidad), cuadros casi seguidos
tram = []
for k in range(N):
    t = tenedora[k]
    if not t: continue
    u = tram[-1] if tram else None
    if u and k - u['fin'] <= 3 and np.hypot(t['x'] - u['x2'], t['y'] - u['y2']) < t['h'] * (1.0 + .5 * (k - u['fin'])):
        u['fin'] = k; u['x2'], u['y2'] = t['x'], t['y']; u['votos'][t['eq']] += 1; u['n'] += 1; u['dmin'] = min(u['dmin'], t['d'])
    else:
        tram.append({'ini': k, 'fin': k, 'x1': t['x'], 'y1': t['y'], 'x2': t['x'], 'y2': t['y'], 'h': t['h'], 'n': 1, 'dmin': t['d'],
                     'votos': {'propio': int(t['eq'] == 'propio'), 'rival': int(t['eq'] == 'rival')}})
for u in tram: u['eq'] = max(u['votos'], key=u['votos'].get)
# tenencia confirmada: al menos 2 cuadros, o 1 cuadro con la pelota pegada al pie
tram = [u for u in tram if u['n'] >= 2 or u['dmin'] < .35]
pos = [None] * N
for u in tram:
    for k in range(u['ini'], u['fin'] + 1): pos[k] = 'p' if u['eq'] == 'propio' else 'r'

# ---------- eventos ----------
ev = []
for a, b in zip(tram, tram[1:]):
    if (b['ini'] - a['fin']) * dt > 4: continue
    lejos = np.hypot(b['x1'] - a['x2'], b['y1'] - a['y2']) > max(a['h'], b['h']) * 1.8
    if a['eq'] == b['eq']:
        if lejos: ev.append({'tipo': 'pase', 'eq': a['eq'], 't': C[a['fin']]['t'], 't2': C[b['ini']]['t']})
    else:
        ev.append({'tipo': 'perdida', 'eq': a['eq'], 't': C[a['fin']]['t'], 't2': C[b['ini']]['t']})

con_pel = sum(1 for p in pel if p); det = sum(1 for p in pel if p and p[2] == 'det')
res = {'cuadros': N, 'pelota_vista': det, 'pelota_total': con_pel, 'posesion': {'propio': sum(1 for p in pos if p == 'p'), 'rival': sum(1 for p in pos if p == 'r')},
       'pases': {e: sum(1 for x in ev if x['tipo'] == 'pase' and x['eq'] == e) for e in ('propio', 'rival')},
       'perdidas': {e: sum(1 for x in ev if x['tipo'] == 'perdida' and x['eq'] == e) for e in ('propio', 'rival')}}
print(json.dumps(res)); [print(e['tipo'], e['eq'], e['t'], '->', e['t2']) for e in ev]
json.dump({'pel': pel, 'pos': pos, 'ten': tenedora, 'eq': {k: v['eq'] for k, v in pistas.items()}, 'jug': [c['jug'] for c in C], 'ev': ev, 'res': res}, open(salida, 'w'))
