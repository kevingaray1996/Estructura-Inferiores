# Análisis en metros de cancha: equipos (según los grupos de color que nombró el analista), seguimiento,
# quién está dentro de la cancha (por los pies), pelota, posesión, pases y pérdidas, y mapa de calor.
# Uso: analizar_cancha.py pasada.json grupos.json config.json analisis.json
import sys, json
import numpy as np
from scipy.optimize import linear_sum_assignment

ADENTRO = 0.5        # metros de tolerancia fuera de la línea (el pie apoyado sobre la línea cuenta)
GATE = 3.0           # distancia máxima (m) para seguir a la misma persona entre cuadros (0,2 s)
MAX_PERDIDO = 10     # cuadros que una persona puede no verse antes de darla por perdida
DIST_POSESION = 2.0  # metros entre pies y pelota para considerar que la tiene
PASE_MIN = 4.0       # la pelota tiene que recorrer al menos esto para contar pase
INICIO_PELOTA = .30  # confianza mínima para empezar a seguir una pelota nueva


def rol_de(hu, C, roles, umbral=.55):
    if not hu: return None
    d = np.sqrt(((C - np.sqrt(np.array(hu))) ** 2).sum(1)); j = int(np.argmin(d))
    return roles[j] if d[j] < umbral else 'otro'


def seguir(cuadros, C, roles, L, W):
    tracks, vivos, sig = {}, [], 0
    for k, c in enumerate(cuadros):
        dets = c['personas']
        for p in dets: p['rol'] = rol_de(p['hu'], C, roles)
        pred = []
        for tid in vivos:
            t = tracks[tid]; (k0, x0, y0), v = t['pos'][-1], t['v']
            pred.append((x0 + v[0] * (k - k0), y0 + v[1] * (k - k0)))
        asig = {}
        if vivos and dets:
            D = np.array([[np.hypot(p['m'][0] - px, p['m'][1] - py) for p in dets] for px, py in pred])
            r, cidx = linear_sum_assignment(np.where(D < GATE, D, 1e3))
            for a, b in zip(r, cidx):
                if D[a, b] < GATE: asig[b] = vivos[a]
        nuevos = []
        for j, p in enumerate(dets):
            tid = asig.get(j)
            if tid is None:
                tid = sig; sig += 1; tracks[tid] = {'pos': [], 'v': (0, 0), 'votos': {}, 'det': {}}
            t = tracks[tid]
            if t['pos']:
                k0, x0, y0 = t['pos'][-1]; dt = k - k0
                v = ((p['m'][0] - x0) / dt, (p['m'][1] - y0) / dt)
                t['v'] = (.6 * t['v'][0] + .4 * v[0], .6 * t['v'][1] + .4 * v[1])
            t['pos'].append((k, p['m'][0], p['m'][1])); t['det'][k] = j
            if p['rol']: t['votos'][p['rol']] = t['votos'].get(p['rol'], 0) + 1
            nuevos.append(tid)
        vivos = [tid for tid in set(vivos) | set(nuevos) if k - tracks[tid]['pos'][-1][0] <= MAX_PERDIDO]
    for t in tracks.values():
        tot = sum(t['votos'].values())
        t['rol'] = max(t['votos'], key=t['votos'].get) if tot else 'otro'
    return tracks


def pelota(cuadros, L, W):
    """Elige, cuadro a cuadro, la candidata a pelota más coherente con el recorrido anterior."""
    res = [None] * len(cuadros); ult, k_ult = None, -99
    # cosas quietas pegadas a las líneas (pelotas de repuesto, marcas del área técnica): se descartan
    quietos = {}
    for c in cuadros:
        for b in c['pelotas']:
            if abs(b['m'][1]) > W / 2 - 3 or abs(b['m'][0]) > L / 2 - 3:
                key = (round(b['m'][0] / .7), round(b['m'][1] / .7)); quietos[key] = quietos.get(key, 0) + 1
    prohibido = {k for k, v in quietos.items() if v >= 15}
    def ok(b):
        key = (round(b['m'][0] / .7), round(b['m'][1] / .7))
        return not any((key[0] + dx, key[1] + dy) in prohibido for dx in (-1, 0, 1) for dy in (-1, 0, 1))
    for k, c in enumerate(cuadros):
        cands = [b for b in c['pelotas'] if abs(b['m'][0]) <= L / 2 + .5 and abs(b['m'][1]) <= W / 2 + .3 and ok(b)]
        elegido = None
        if ult is not None and k - k_ult <= 8:
            radio = 4 + 6 * (k - k_ult)
            cerca = [b for b in cands if np.hypot(b['m'][0] - ult[0], b['m'][1] - ult[1]) < radio and b['c'] >= .08]
            if cerca: elegido = max(cerca, key=lambda b: b['c'] - .01 * np.hypot(b['m'][0] - ult[0], b['m'][1] - ult[1]))
        if elegido is None:
            fuertes = [b for b in cands if b['c'] >= INICIO_PELOTA]
            if fuertes: elegido = max(fuertes, key=lambda b: b['c'])
        if elegido is not None:
            res[k] = {'m': elegido['m'], 'px': [elegido['x'], elegido['y']], 'c': elegido['c']}; ult, k_ult = elegido['m'], k
    # relleno de huecos cortos (hasta 1 s) interpolando
    ks = [k for k, r in enumerate(res) if r]
    for a, b in zip(ks, ks[1:]):
        if 1 < b - a <= 5:
            for k in range(a + 1, b):
                f = (k - a) / (b - a)
                res[k] = {'m': [res[a]['m'][i] * (1 - f) + res[b]['m'][i] * f for i in (0, 1)],
                          'px': [res[a]['px'][i] * (1 - f) + res[b]['px'][i] * f for i in (0, 1)], 'c': 0, 'relleno': True}
    return res


def main():
    pas, gru, cfgp, salida = sys.argv[1:5]
    P = json.load(open(pas)); G = json.load(open(gru)); cfg = json.load(open(cfgp))
    L, W = P['largo'], P['ancho']; cuadros = P['cuadros']; C = np.array(G['centros']); roles = cfg['roles']
    equipo_de_rol = {'A': 'A', 'B': 'B', 'arqA': 'A', 'arqB': 'B'}
    tracks = seguir(cuadros, C, roles, L, W)
    # arqueros: quien pasa casi todo el tiempo dentro del área que defiende su equipo
    # (sirve aunque el color del arquero no se haya agrupado aparte)
    lado = cfg.get('defiende', {'A': 'izq', 'B': 'der'})
    for t in tracks.values():
        if len(t['pos']) < 25: continue
        xs = np.array([q[1] for q in t['pos']]); ys = np.array([q[2] for q in t['pos']])
        for e in ('A', 'B'):
            s_ = -1 if lado[e] == 'izq' else 1
            en_area = ((xs * s_ > L / 2 - 16.5) & (np.abs(ys) < 20.16)).mean()
            # si tiene el color de su propio equipo es un/a defensor/a (o el arquero viste igual): se deja como está
            if en_area > .8 and t['rol'] != e: t['rol'] = 'arq' + e
    pel = pelota(cuadros, L, W)
    n = len(cuadros)
    # por cuadro: quién está en juego
    por_cuadro = [[] for _ in range(n)]
    for tid, t in tracks.items():
        if len(t['pos']) < 3: continue
        for k, x, y in t['pos']:
            b = cuadros[k]['personas'][t['det'][k]]['b']
            # si la persona está cortada por el borde de abajo de la imagen, no se le ven los pies: no cuenta
            dentro = abs(x) <= L / 2 + ADENTRO and abs(y) <= W / 2 + ADENTRO and b[1] + b[3] < P['alto_px'] - 3
            por_cuadro[k].append({'id': tid, 'rol': t['rol'], 'eq': equipo_de_rol.get(t['rol']), 'm': [x, y], 'dentro': dentro,
                                  'b': cuadros[k]['personas'][t['det'][k]]['b']})
    # posesión: jugador/a en juego más cercano a la pelota
    ten = [None] * n
    for k in range(n):
        if not pel[k]: continue
        bx, by = pel[k]['m']; mejor = None
        for j in por_cuadro[k]:
            if not j['dentro'] or j['eq'] is None: continue
            d = np.hypot(j['m'][0] - bx, j['m'][1] - by)
            if d < DIST_POSESION and (mejor is None or d < mejor[0]): mejor = (d, j['id'], j['eq'])
        if mejor: ten[k] = {'id': mejor[1], 'eq': mejor[2]}
    # tramos de tenencia (tolerando huecos cortos), y de ahí pases y pérdidas
    tramos = []
    for k in range(n):
        if not ten[k]: continue
        if tramos and tramos[-1]['id'] == ten[k]['id'] and k - tramos[-1]['fin'] <= 4: tramos[-1]['fin'] = k
        else: tramos.append({'id': ten[k]['id'], 'eq': ten[k]['eq'], 'ini': k, 'fin': k})
    tramos = [t for t in tramos if t['fin'] - t['ini'] >= 1]
    # unir tramos seguidos de la misma persona que quedaron separados por un tramo descartado
    limpios = []
    for t in tramos:
        if limpios and limpios[-1]['id'] == t['id']: limpios[-1]['fin'] = t['fin']
        else: limpios.append(dict(t))
    ev, cuenta = [], {e: {'pases': 0, 'perdidas': 0, 'cuadros_posesion': 0} for e in ('A', 'B')}
    for t in limpios: cuenta[t['eq']]['cuadros_posesion'] += t['fin'] - t['ini'] + 1
    for a, b in zip(limpios, limpios[1:]):
        if b['ini'] - a['fin'] > 15: continue          # más de 3 s sin dueño: no lo cuento como pase
        pa, pb = pel[a['fin']]['m'], pel[b['ini']]['m']; dist = float(np.hypot(pb[0] - pa[0], pb[1] - pa[1]))
        if a['eq'] == b['eq']:
            if dist >= PASE_MIN:
                ev.append({'k': b['ini'], 't': cuadros[b['ini']]['t'], 'tipo': 'pase', 'eq': a['eq'], 'de': a['id'], 'a': b['id'],
                           'desde': pa, 'hasta': pb, 'k0': a['fin']})
                cuenta[a['eq']]['pases'] += 1
        else:
            ev.append({'k': b['ini'], 't': cuadros[b['ini']]['t'], 'tipo': 'perdida', 'eq': a['eq'], 'de': a['id'], 'a': b['id'],
                       'desde': pa, 'hasta': pb, 'k0': a['fin']})
            cuenta[a['eq']]['perdidas'] += 1
    # mapa de calor por equipo (grilla de 1 m, solo jugadores/as en juego, sin arqueros)
    calor = {e: np.zeros((int(np.ceil(W)) + 1, int(np.ceil(L)) + 1)) for e in ('A', 'B')}
    for k in range(n):
        for j in por_cuadro[k]:
            if j['dentro'] and j['rol'] in ('A', 'B'):
                x, y = int(round(j['m'][0] + L / 2)), int(round(j['m'][1] + W / 2))
                calor[j['rol']][min(max(y, 0), calor['A'].shape[0] - 1), min(max(x, 0), calor['A'].shape[1] - 1)] += 1
    roles_cnt = {}
    for t in tracks.values():
        if len(t['pos']) >= 3: roles_cnt[t['rol']] = roles_cnt.get(t['rol'], 0) + 1
    json.dump({'largo': L, 'ancho': W, 'fps_analisis': round(1 / (cuadros[1]['t'] - cuadros[0]['t'])), 't': [c['t'] for c in cuadros],
               'i': [c['i'] for c in cuadros], 'jug': por_cuadro, 'pel': pel, 'ten': ten, 'ev': ev, 'cuenta': cuenta,
               'calor': {e: v.tolist() for e, v in calor.items()}, 'equipos': cfg['equipos']}, open(salida, 'w'))
    print('seguimientos por rol', roles_cnt)
    print('pelota vista en', round(np.mean([p is not None for p in pel]) * 100), '% de los cuadros')
    print('cuenta', cuenta)


if __name__ == '__main__':
    main()
