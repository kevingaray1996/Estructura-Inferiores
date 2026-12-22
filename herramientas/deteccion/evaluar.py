# Mide la calidad: pelota contra las marcas hechas a mano y pases contra el Excel de acciones de la app.
# Uso: python evaluar.py pasada.json analisis.json respuestas.json [acciones.xlsx inicio_seg]
import sys, json, numpy as np
pasada, analisis, respuestas = sys.argv[1:4]
P = json.load(open(pasada)); C = P['cuadros']; A = json.load(open(analisis)); R = json.load(open(respuestas))['marcas']
T = np.array([c['t'] for c in C])
ok = err = falta = fantasma = neg = pos = 0
detalle = []
for t, gt in R:
    if gt == 'X': continue
    k = int(np.argmin(np.abs(T - t))); p = A['pel'][k]
    if gt is None:
        neg += 1; fantasma += bool(p); detalle.append((t, 'sin pelota', 'inventó una' if p else 'bien')); continue
    pos += 1
    if not p: falta += 1; detalle.append((t, 'pelota', 'no la encontró'))
    elif np.hypot(p[0] - gt[0], p[1] - gt[1]) <= 30: ok += 1; detalle.append((t, 'pelota', 'bien'))
    else: err += 1; detalle.append((t, 'pelota', f'marcó otra cosa ({int(p[0])},{int(p[1])})'))
print(f'PELOTA: bien {ok}/{pos} ({100 * ok / max(pos, 1):.0f}%) | marcó otra cosa {err} | no la encontró {falta} | '
      f'inventó pelota cuando no se veía {fantasma}/{neg}')
for d in detalle: print('  ', *d)

if len(sys.argv) > 5:
    import openpyxl
    xlsx, inicio = sys.argv[4], float(sys.argv[5]); fin = inicio + T[-1]
    filas = list(openpyxl.load_workbook(xlsx, read_only=True).active.iter_rows(values_only=True))[1:]
    def seg(v):
        p = [int(x) for x in str(v).split(':')]; return p[-2] * 60 + p[-1] + (p[0] * 3600 if len(p) == 3 else 0)
    pases = [(seg(r[1]) - inicio, r[3], r[4]) for r in filas if r[3] in ('Pase correcto', 'Pase incorrecto') and inicio <= seg(r[1]) <= fin]
    ev = A['ev']; enc = 0
    print(f'\nPASES ANOTADOS EN LA APP EN ESTE TRAMO: {len(pases)}')
    for t, tipo, quien in pases:
        # pase correcto -> evento "pase" propio; pase incorrecto -> "perdida" propio (la pelota pasa al rival)
        buscado = 'pase' if tipo == 'Pase correcto' else 'perdida'
        cerca = [e for e in ev if e['eq'] == 'propio' and e['tipo'] == buscado and e['t'] - 2.5 <= t <= e['t2'] + 1.5]
        enc += bool(cerca)
        print(f'   {int(t // 60)}:{int(t % 60):02d} {tipo:16s} {quien or "":22s} -> {"ENCONTRADO" if cerca else "no"}')
    print(f'Encontrados {enc}/{len(pases)}')
    tot = {q: {x: sum(1 for e in ev if e["eq"] == q and e["tipo"] == x) for x in ("pase", "perdida")} for q in ("propio", "rival")}
    print('Total detectado por el programa:', tot)
