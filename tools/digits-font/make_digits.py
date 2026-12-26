"""Make src/app/fonts/digits.woff2 from DSEG7 Classic Bold (SIL Open Font License 1.1).

The timer's digits are DSEG's, narrowed and set as tall as the font they replaced, so no layout changed.
The licence allows this if the result keeps the licence and does not use the name DSEG.

Run by hand: python make_digits.py dseg7-classic-latin-700-normal.woff2 digits.woff2
(needs fonttools and brotli; the input is in the npm package @fontsource/dseg7-classic 6.0.0)
"""

import sys

from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.subset import Subsetter
from fontTools.ttLib import TTFont

NAME = "CubeMetrics Digits"
HEIGHT = 0.72
BASELINE = -0.01
NARROW = 0.9
DIGIT_ADVANCE = 0.51
MARK_ADVANCE = {".": 0.06, ":": 0.15}
ASCENT, DESCENT = 0.7939453125, 0.11376953125

source, target = sys.argv[1:]
font = TTFont(source)
subsetter = Subsetter()
subsetter.populate(text="0123456789.:")
subsetter.subset(font)

upm = font["head"].unitsPerEm
glyphs = font.getGlyphSet()
drawn = {}
for code, name in font.getBestCmap().items():
    char = chr(code)
    old = glyphs[name].width
    new = round((DIGIT_ADVANCE if char.isdigit() else MARK_ADVANCE[char]) * upm)
    pen = TTGlyphPen(None)
    x = new / 2 - old / 2 * HEIGHT * NARROW
    glyphs[name].draw(TransformPen(pen, (HEIGHT * NARROW, 0, 0, HEIGHT, x, BASELINE * upm)))
    drawn[name] = (pen.glyph(), new)
for name, (glyph, width) in drawn.items():
    font["glyf"][name] = glyph
    glyph.recalcBounds(font["glyf"])
    font["hmtx"][name] = (width, glyph.xMin)

for table in ("cvt ", "fpgm", "prep", "gasp"):
    if table in font:
        del font[table]
head, line = font["OS/2"], font["hhea"]
line.ascent = head.sTypoAscender = head.usWinAscent = round(ASCENT * upm)
line.descent = head.sTypoDescender = -round(DESCENT * upm)
head.usWinDescent = round(DESCENT * upm)
line.lineGap = head.sTypoLineGap = 0

names = font["name"]
kept = {i: names.getDebugName(i) for i in (0, 13, 14)}
names.names = []
values = {
    0: kept[0],
    1: NAME,
    2: "Regular",
    3: f"{NAME} 1.0",
    4: NAME,
    5: "Version 1.0",
    6: NAME.replace(" ", ""),
    10: "Digits of DSEG7 Classic Bold by keshikan, narrowed for CubeMetrics.",
    13: "Licensed under the SIL Open Font License, Version 1.1.",
    14: "https://openfontlicense.org",
}
for name_id, value in values.items():
    if value:
        names.setName(value, name_id, 3, 1, 0x409)
font.flavor = "woff2"
font.save(target)
