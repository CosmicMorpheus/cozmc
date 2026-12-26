# python3 scripts/arcade-3d/prebake-encode.py <moonshot|moon-bounce|brick-by-brick> <raw folder> <premade folder> [report.json]
# Step 2 of prebake.mjs: the numbers read back from the graphics card become WebP files and maps.json (what src/arcade/gfx/premade.ts reads).
# Needs numpy and Pillow (pip install numpy pillow). The pictures in the repository were written with numpy 2.5 and Pillow 13.
# A file is a grid: one column a layer (the six sides of a cube, the layers of an array). Kind 'g' keeps each channel as a grey row of its own,
# so the codec's halved colour detail never touches slopes or roughness; 'c' is ordinary colour (plus the fourth channel as a grey file);
# 'm' is light far brighter than white: colour, and the square root of how bright, both without loss.
# PREBAKE_ONLY=<pattern>: only the maps whose name@size matches (for a smaller set, into another folder).
# Quality: QUALITY below, by game and name; first match wins. "lossless" where a wrong number would show (light, tiny maps).
import io, json, os, re, sys
import numpy as np
from PIL import Image

game, raw, out = sys.argv[1], sys.argv[2], sys.argv[3]
report_file = sys.argv[4] if len(sys.argv) > 4 else os.path.join(raw, 'report.json')
index = json.load(open(os.path.join(raw, 'index.json')))

# which maps are colour pictures; (pattern, quality of the main file, quality of a colour map's fourth channel), 0 = without loss
MOONSHOT = (r'^(hero/[^/]+/(suit0|shell0)|surface/tint|detail/[^/]+/tint|backdrop/(sky|earth)|hazard/sat/sheet0)@', [
    (r'^env/[0-2]@', 94, 0),                           # the sharpest three of the light all round: colour nearly exact, brightness exact
    (r'^env/', 0, 0),
    (r'^hero/[^/]+/(suit1|shell1)@', 88, 88),          # the suit's and the helmet's relief: seen closest of all, and the helmet is a smooth mirror
    (r'^hero/', 86, 86),
    (r'^backdrop/(far|near)@', 86, 86),
    (r'^hazard/[^/]+/form@', 86, 86),                  # true surface directions of a solid: these are its whole shape under light
    (r'^terrain/shape@1600x', 70, 70),                 # Medium's ground: at 84 the landing line's contrast against it fell just under the 30 the game's rule asks for
    (r'', 84, 84),
])
GAMES = {
    'moonshot': MOONSHOT,
    'brick-by-brick': MOONSHOT,                        # its maps are Moonshot's kinds (and its own ground)
    'moon-bounce': (r'^(hero/[^/]+/(suit0|shell0)|surface/tint|detail/[^/]+/tint|backdrop/(sky|planet))@', [
        (r'^env/[0-2]@', 94, 0),
        (r'^env/', 0, 0),
        (r'^hero/[^/]+/(suit1|shell1)@', 88, 88),      # the suit's and the helmet's relief
        (r'^hero/', 86, 86),
        (r'^backdrop/(hills|planet)@', 90, 90),        # small pictures seen whole in every frame
        (r'', 84, 84),
    ]),
}
if game not in GAMES: sys.exit('Which game? One of: ' + ', '.join(GAMES))
COLOUR, QUALITY = re.compile(GAMES[game][0]), GAMES[game][1]
if os.environ.get('PREBAKE_Q'):                        # PREBAKE_Q=80 : everything lossy at this quality, to see what it costs
    q = int(os.environ['PREBAKE_Q']); QUALITY = [(r'^env/', 0, 0), (r'', q, q)]

def quality(key, pixels):
    for pattern, main, fourth in QUALITY:
        if re.search(pattern, key):
            return (0, 0) if pixels <= 32 * 32 else (main, fourth)

def webp(image, q):
    b = io.BytesIO()
    if q == 0: image.save(b, 'WEBP', lossless=True, quality=100, method=6, exact=True)
    else: image.save(b, 'WEBP', quality=q, method=6)
    return b.getvalue()

def back(data, mode):
    return np.asarray(Image.open(io.BytesIO(data)).convert(mode))

os.makedirs(out, exist_ok=True)
for f in os.listdir(out):
    if f.endswith('.webp'): os.remove(os.path.join(out, f))
maps, report, total = {}, {}, 0
for key in sorted(index):
    if os.environ.get('PREBAKE_ONLY') and not re.search(os.environ['PREBAKE_ONLY'], key): continue
    e = index[key]; w, h, n = e['w'], e['h'], len(e['layers'])
    if sorted(map(int, e['layers'])) != list(range(n)): print('skipped (layers missing):', key); continue
    kind = np.float32 if e['float'] else np.uint8
    layers = [np.fromfile(os.path.join(raw, e['layers'][str(i)]), dtype=kind).reshape(h, w, 4) for i in range(n)]
    a = np.concatenate(layers, axis=1).astype(np.float64)                 # h, n*w, 4 : row 0 is the graphics card's row 0
    if not e['float']: a /= 255.0
    name = re.sub(r'[^\w.-]', '-', key.replace('@', '-'))
    main, fourth = quality(key, w * h)
    files, rows, lo, hi, err, sq = [], [-1, -1, -1, -1], [0.0] * 4, [1.0] * 4, [], [0] * 4
    def keep(suffix, image, q, mode):
        global total
        data = webp(image, q); f = f'{name}{suffix}.webp'; open(os.path.join(out, f), 'wb').write(data); files.append(f); total += len(data)
        d = np.abs(back(data, mode).astype(np.int32) - np.asarray(image).astype(np.int32)); err.append((int(d.max()), float(d.mean())))
    if key.startswith('env/'):
        rgb = np.clip(a[:, :, :3], 0, None); m = rgb.max(axis=2); top = float(m.max()) or 1.0
        mq = np.ceil(np.sqrt(m / top) * 255 - 1e-9).clip(0, 255); scale = (mq / 255) ** 2 * top
        c = np.where(scale[:, :, None] > 0, rgb / np.where(scale > 0, scale, 1)[:, :, None], 0)
        keep('', Image.fromarray(np.round(c * 255).clip(0, 255).astype(np.uint8), 'RGB'), main, 'RGB')
        keep('-m', Image.fromarray(mq.astype(np.uint8), 'L'), 0, 'L')
        k, lo, hi = 'm', [0, 0, 0, 1], [top, top, top, 1]
    else:
        q8 = np.zeros(a.shape, np.uint8); same = [False] * 4
        for c in range(4):
            x = a[:, :, c]; lo[c], hi[c] = float(x.min()), float(x.max())
            if hi[c] == lo[c]: same[c] = True; continue
            if not e['float']: lo[c], hi[c] = 0.0, 1.0                    # eight bits already: kept as they are
            elif lo[c] < 0:                                               # a signed slope: its square root, so that the many small ones keep fine steps
                top = max(-lo[c], hi[c]); s = np.sign(x) * np.sqrt(np.abs(x) / top); sq[c] = 1; lo[c], hi[c] = 0.0, top
                q8[:, :, c] = np.round((s + 1) / 2 * 255).astype(np.uint8); continue
            q8[:, :, c] = np.round((x - lo[c]) / (hi[c] - lo[c]) * 255).astype(np.uint8)
        if COLOUR.search(key):
            k = 'c'
            for c in range(3):
                if same[c]: q8[:, :, c] = np.round(lo[c] * 255); lo[c], hi[c] = 0.0, 1.0
            keep('', Image.fromarray(q8[:, :, :3], 'RGB'), main, 'RGB')
            if not same[3]: keep('-a', Image.fromarray(q8[:, :, 3], 'L'), fourth, 'L'); rows[3] = 0
        else:
            k = 'g'; kept = [c for c in range(4) if not same[c]]
            for r, c in enumerate(kept): rows[c] = r
            keep('', Image.fromarray(np.concatenate([q8[:, :, c] for c in kept], axis=0) if kept else np.zeros((h, w * n), np.uint8), 'L'), main, 'L')
    maps[key] = { 'for': e['for'], 'w': w, 'h': h, 'n': n, 'kind': k, 'files': files, 'rows': rows, 'lo': [round(v, 7) for v in lo], 'hi': [round(v, 7) for v in hi] }
    if any(sq): maps[key]['sq'] = sq
    report[key] = { 'bytes': sum(os.path.getsize(os.path.join(out, f)) for f in files), 'quality': [main, fourth], 'worst': max(x[0] for x in err), 'mean': round(max(x[1] for x in err), 3), 'float': e['float'] }
json.dump(maps, open(os.path.join(out, 'maps.json'), 'w'), separators=(',', ':'))
json.dump(report, open(report_file, 'w'), indent=1)
groups = {}
for key, r in report.items():
    g = key.split('/')[0] + ' ' + key.split('@')[1] if key.split('/')[0] in ('hero',) else key.split('/')[0]
    groups[g] = groups.get(g, 0) + r['bytes']
print(len(maps), 'maps,', round(total / 1024), 'KB in', out)
for g in sorted(groups): print(f'  {g:24s} {round(groups[g] / 1024):6d} KB')
worst = sorted(report.items(), key=lambda kv: -kv[1]['mean'])[:6]
print('  largest mean error of a file against what was read back (of 255):', ', '.join(f"{k} {r['mean']} (worst {r['worst']})" for k, r in worst))
