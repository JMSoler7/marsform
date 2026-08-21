"""Probar plantillas candidatas: ruta, casillas legales por alcance, y el mapa dibujado."""
from marsform import siege as engine
from marsform.boards import parse_template


def report(name, rows):
    b = parse_template(rows)
    rubble = {tuple(c) for c in b['rubble']}
    b['paths'] = engine.walked_paths(b, rubble)
    route = {tuple(c) for p in b['paths'] for c in p}
    b['route'] = [list(c) for c in sorted(route)]

    bands = {}
    for reach in (2, 3, 4, 5):
        n = 0
        for x in range(b['width']):
            for y in range(b['height']):
                if not engine.placeable(b, x, y):
                    continue
                far = min(engine.chebyshev(x, y, rx, ry) for rx, ry in route)
                if 2 <= far <= reach:
                    n += 1
        bands[reach] = n

    print(f'{name}: {b["width"]}x{b["height"]}  ruta={len(route)}  '
          + '  '.join(f'alc{r}={n}' for r, n in bands.items()))
    for y in range(b['height']):
        line = ''
        for x in range(b['width']):
            if (x, y) in rubble:
                line += '#'
            elif (x, y) in route:
                line += '*'
            elif engine.placeable(b, x, y):
                far = min(engine.chebyshev(x, y, rx, ry) for rx, ry in route)
                line += 'o' if far >= 2 else '·'
            else:
                line += ' '
        print('   ' + line)
    print()

SERPIENTE_2 = [
    '#############',
    'E...........#',
    '###########.#',
    '##..........#',
    '##..........#',
    '###########.#',
    '#...........#',
    '#.###########',
    '#..........##',
    '#..........##',
    '#.###########',
    '#.....O######',
    '#############',
]

report('serpiente v2', SERPIENTE_2)

SERPIENTE_3 = [
    '#############',
    'E...........#',
    '###########.#',
    '##..........#',
    '###########.#',
    '#...........#',
    '#.###########',
    '#..........##',
    '#..........##',
    '#.###########',
    '#.....O######',
    '#############',
]
report('serpiente v3 (galeria fina + gruesa)', SERPIENTE_3)
