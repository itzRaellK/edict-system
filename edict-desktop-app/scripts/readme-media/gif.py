"""Builds the README GIFs from the frames saved by capture.spec.ts (Pillow; keeps the real pace of each frame)."""
import sys
from pathlib import Path
from PIL import Image

app = Path(__file__).resolve().parents[2]
frames, assets = app / '.cache' / 'readme-frames', app.parent / 'docs' / 'assets' / 'readme'
WIDTH = 880
STEP = 100  # ms between kept frames (10 fps)
HOLD = 1800  # ms on the last frame

for folder in sorted(p for p in frames.iterdir() if p.is_dir()):
    files = sorted(folder.glob('*.[jp][pn]g'))
    if not files:
        continue
    kept = []
    for file in files:
        if not kept or int(file.stem) - int(kept[-1].stem) >= STEP:
            kept.append(file)
    times = [int(f.stem) for f in kept] + [int(kept[-1].stem) + HOLD]
    images, durations = [], []
    for index, file in enumerate(kept):
        image = Image.open(file).convert('RGB')
        image = image.resize((WIDTH, round(image.height * WIDTH / image.width)), Image.LANCZOS)
        images.append(image.quantize(colors=96, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE))
        durations.append(times[index + 1] - times[index])
    out = assets / f'{folder.name}.gif'
    images[0].save(out, save_all=True, append_images=images[1:], duration=durations, loop=0, optimize=True, disposal=1)
    print(out.name, len(images), 'frames', round(sum(durations) / 1000, 1), 's', round(out.stat().st_size / 1024), 'KB')
