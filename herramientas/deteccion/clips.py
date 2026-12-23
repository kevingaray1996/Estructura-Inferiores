# Clips automáticos: busca jugadas para revisar a partir del análisis en metros y arma un video resumen.
# Jugadas que busca:
#   - Llegada al área: la pelota entra al área rival después de estar afuera un rato.
#   - Pelota en zona de córner: la pelota queda quieta cerca de un banderín (córner o lateral corto).
#   - Disputa: varias jugadoras de los dos equipos alrededor de la pelota.
#   - Pérdida peligrosa: el equipo pierde la pelota en su propio tercio defensivo.
#   - Ataque rápido: después de recuperar, la pelota avanza mucho hacia el arco rival en pocos segundos.
# Son propuestas para que el analista las revise, no un etiquetado final.
# Uso: clips.py analisis.json video.mp4 clips.json resumen.mp4 [antes_s=5] [despues_s=4]
import sys, json
import numpy as np, cv2

NOMBRES = {'llegada': 'Llegada al area', 'corner': 'Pelota en zona de corner', 'disputa': 'Disputa',
           'perdida_peligrosa': 'Perdida peligrosa', 'ataque_rapido': 'Ataque rapido'}


def detectar(A):
    L, W = A['largo'], A['ancho']; t = A['t']; n = len(t); fa = A['fps_analisis']; eqs = A['equipos']
    pel = [np.array(p['m']) if p else None for p in A['pel']]
    signo = {e: (1 if eqs[e].get('ataca', 'der') == 'der' else -1) for e in ('A', 'B')}
    ev = []
    # llegada al área (el área a la que ataca cada equipo)
    for e in ('A', 'B'):
        s = signo[e]; afuera = 0; dentro = 0
        for k in range(n):
            p = pel[k]
            if p is None: continue
            en = p[0] * s > L / 2 - 16.5 and abs(p[1]) < 20.16
            if en:
                dentro += 1
                if dentro == 2 and afuera >= 3 * fa: ev.append({'k': k, 'tipo': 'llegada', 'eq': e})
                if dentro >= 2: afuera = 0
            else:
                dentro = 0; afuera += 1
    # pelota quieta cerca de un banderín
    quieta = 0
    for k in range(1, n):
        p, q = pel[k], pel[k - 1]
        cerca = p is not None and abs(p[0]) > L / 2 - 4 and abs(p[1]) > W / 2 - 4
        if cerca and q is not None and np.hypot(*(p - q)) < .6: quieta += 1
        else: quieta = 0
        if quieta == fa:
            # el córner es del equipo que ataca ese arco
            e = 'A' if np.sign(p[0]) == signo['A'] else 'B'
            ev.append({'k': k, 'tipo': 'corner', 'eq': e})
    # disputas: al menos 2 de cada equipo a menos de 5 m de la pelota, durante 0,6 s
    racha = 0
    for k in range(n):
        p = A['pel'][k]
        ok = False
        if p:
            b = np.array(p['m']); c = {'A': 0, 'B': 0}
            for j in A['jug'][k]:
                if j['dentro'] and j['eq'] in c and np.hypot(j['m'][0] - b[0], j['m'][1] - b[1]) < 5: c[j['eq']] += 1
            ok = c['A'] >= 2 and c['B'] >= 2
        racha = racha + 1 if ok else 0
        if racha == max(2, int(.6 * fa)): ev.append({'k': k, 'tipo': 'disputa', 'eq': None})
    # pérdidas en el propio tercio, y ataques rápidos después de recuperar
    for e_ in A['ev']:
        if e_['tipo'] != 'perdida': continue
        pierde = e_['eq']; gana = 'B' if pierde == 'A' else 'A'; k = e_['k']
        if e_['desde'][0] * -signo[pierde] > L / 6:
            ev.append({'k': k, 'tipo': 'perdida_peligrosa', 'eq': pierde})
        x0 = e_['hasta'][0] * signo[gana]; mejor = x0
        for q in range(k, min(n, k + 8 * fa)):
            if pel[q] is not None: mejor = max(mejor, pel[q][0] * signo[gana])
        if mejor - x0 >= 25: ev.append({'k': k, 'tipo': 'ataque_rapido', 'eq': gana})
    for e_ in ev: e_['t'] = t[e_['k']]
    return sorted(ev, key=lambda e_: e_['t'])


def agrupar(ev, antes, despues, dur):
    clips = []
    for e_ in ev:
        a, b = max(0, e_['t'] - antes), min(dur, e_['t'] + despues)
        if clips and a <= clips[-1]['fin'] + 1.5:
            clips[-1]['fin'] = max(clips[-1]['fin'], b); clips[-1]['jugadas'].append(e_)
        else:
            clips.append({'inicio': a, 'fin': b, 'jugadas': [e_]})
    return clips


def texto(c, eqs):
    vistos, partes = set(), []
    for j in c['jugadas']:
        key = (j['tipo'], j['eq'])
        if key in vistos: continue
        vistos.add(key); partes.append(NOMBRES[j['tipo']] + (f" ({eqs[j['eq']]['nombre']})" if j['eq'] else ''))
    return ' + '.join(partes)


def main():
    anp, video, salida, resumen = sys.argv[1:5]
    antes = float(sys.argv[5]) if len(sys.argv) > 5 else 5; despues = float(sys.argv[6]) if len(sys.argv) > 6 else 4
    A = json.load(open(anp)); eqs = A['equipos']
    cap = cv2.VideoCapture(video); fps = cap.get(5); W, H = int(cap.get(3)), int(cap.get(4)); dur = cap.get(7) / fps
    ev = detectar(A); clips = agrupar(ev, antes, despues, dur)
    for c in clips:
        c['inicio'], c['fin'] = round(c['inicio'], 1), round(c['fin'], 1); c['texto'] = texto(c, eqs)
    json.dump({'clips': clips}, open(salida, 'w'), indent=1, ensure_ascii=False)
    vw = cv2.VideoWriter(resumen, cv2.VideoWriter_fourcc(*'mp4v'), fps, (W, H))
    for num, c in enumerate(clips, 1):
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(c['inicio'] * fps))
        for fr in range(int((c['fin'] - c['inicio']) * fps)):
            ok, f = cap.read()
            if not ok: break
            s = int(c['inicio'] + fr / fps)
            cv2.rectangle(f, (0, 0), (W, 46), (15, 15, 15), -1)
            cv2.putText(f, f"Clip {num}/{len(clips)}  {s // 60}:{s % 60:02d}   {c['texto']}", (14, 32), 0, .8, (0, 215, 255), 2)
            vw.write(f)
    vw.release()
    cnt = {}
    for e_ in ev: cnt[e_['tipo']] = cnt.get(e_['tipo'], 0) + 1
    print('jugadas encontradas', cnt, '->', len(clips), 'clips,', round(sum(c['fin'] - c['inicio'] for c in clips)), 's de video')
    for c in clips: print(f"  {int(c['inicio']) // 60}:{int(c['inicio']) % 60:02d}-{int(c['fin']) // 60}:{int(c['fin']) % 60:02d}  {c['texto']}")


if __name__ == '__main__':
    main()
