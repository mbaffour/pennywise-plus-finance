"""Turns the renders into the WebP files the apps use:  python pack.py <renders> <app art folder> coins|crests"""
import sys
from pathlib import Path
from PIL import Image
src, out, kind = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]; out.mkdir(parents=True, exist_ok=True)
one = 'coin' if kind == 'coins' else 'crest'
for folder, prefix in ((one, one), ('medal', 'medal')):
    for f in sorted((src / folder).glob('*.png')): Image.open(f).save(out / f'{prefix}-{f.stem}.webp', quality=86, method=6)
for first in sorted((src / f'{one}-spin').glob('*-00.png')):
    name = first.stem[:-3]; frames = [Image.open(f) for f in sorted(first.parent.glob(f'{name}-[0-9][0-9].png'))]
    w, h = frames[0].size; strip = Image.new('RGBA', (w * len(frames), h))
    for i, f in enumerate(frames): strip.paste(f, (i * w, 0))
    strip.save(out / f'spin-{name}.webp', quality=78, method=6); print(name, len(frames), (out / f'spin-{name}.webp').stat().st_size // 1024, 'KB')
