from pathlib import Path
import subprocess
import sys
import tempfile

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[1]
font = TTFont(root / 'src/lib/styles/fonts/inter-latin-900-normal.woff2')
glyphs = font.getGlyphSet()
cmap = font.getBestCmap()
em = font['head'].unitsPerEm
cap = font['OS/2'].sCapHeight

mark = '’26'
ink = '#f4efe8'
paper = '#11100f'
tracking = -0.055 * em
side = 1024
scale = 0.5 * side / em
sizes = {'favicon.png': 32, 'apple-touch-icon.png': 180, 'icon-192.png': 192, 'icon-512.png': 512}


def advance(char):
    return glyphs[cmap[ord(char)]].width + tracking


def outlines():
    x = (side - (sum(map(advance, mark)) - tracking) * scale) / 2
    baseline = (side + cap * scale) / 2
    for char in mark:
        pen = SVGPathPen(glyphs)
        glyphs[cmap[ord(char)]].draw(TransformPen(pen, (scale, 0, 0, -scale, x, baseline)))
        yield f'<path d="{pen.getCommands()}"/>'
        x += advance(char) * scale


svg = (
    f'<svg xmlns="http://www.w3.org/2000/svg" width="{side}" height="{side}" viewBox="0 0 {side} {side}">'
    f'<rect width="{side}" height="{side}" fill="{paper}"/><g fill="{ink}">{"".join(outlines())}</g></svg>'
)
output = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'public'
with tempfile.NamedTemporaryFile('w', suffix='.svg') as source:
    source.write(svg)
    source.flush()
    for name, pixels in sizes.items():
        subprocess.run(['magick', source.name, '-resize', f'{pixels}x{pixels}', '-strip', f'PNG32:{output / name}'], check=True)
print(f'Rendered {len(sizes)} icons to {output}')
