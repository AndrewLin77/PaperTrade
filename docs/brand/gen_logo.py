"""Generate PaperTrade logo SVGs: plane mark + 'papertrade' wordmark (Inter SemiBold, outlined)."""
import sys, os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

font_path, out_dir = sys.argv[1], sys.argv[2]
os.makedirs(out_dir, exist_ok=True)

font = instancer.instantiateVariableFont(TTFont(font_path), {"wght": 600, "opsz": 32})
gs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
UPEM, XH = font["head"].unitsPerEm, font["OS/2"].sxHeight

# Mockup coordinates (from the 1350px reference image)
X_HEIGHT_PX, TEXT_X, BASELINE = 62.0, 502.0, 360.0
S = X_HEIGHT_PX / XH
TRACK = -0.025 * UPEM

def word_paths(text, x0):
    """Return (svg path d, end x) for text set at baseline BASELINE starting at x0."""
    d, x = [], x0
    for ch in text:
        g = cmap[ord(ch)]
        pen = SVGPathPen(gs)
        gs[g].draw(TransformPen(pen, (S, 0, 0, -S, x, BASELINE)))
        d.append(pen.getCommands())
        x += (hmtx[g][0] + TRACK) * S
    return " ".join(d), x - TRACK * S

paper_d, x_mid = word_paths("paper", TEXT_X)
trade_d, x_end = word_paths("trade", x_mid)
print(f"wordmark width {x_end - TEXT_X:.1f}px (mockup ~565)")

NAVY, GREEN, GREEN_DARKBG = "#0f2a3d", "#1ea34a", "#4ade80"
LIGHT, MID, DEEP = "#22c55e", "#18803a", "#11612b"

def plane(trail):
    return f"""<g>
    <path d="M313 391 L361 345" fill="none" stroke="{trail}" stroke-width="10" stroke-linecap="round" stroke-dasharray="4 15"/>
    <path d="M347 297 L453 252 L385 315 Z" fill="{LIGHT}"/>
    <path d="M385 315 L453 252 L407 362 Z" fill="{MID}"/>
    <path d="M385 315 L398 326 L407 362 Z" fill="{DEEP}"/>
  </g>"""

def svg(view, body, label="PaperTrade"):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}" role="img" aria-label="{label}">\n'
            f'  <title>{label}</title>\n  {body}\n</svg>\n')

def words(paper_fill, trade_fill):
    return f'<path d="{paper_d}" fill="{paper_fill}"/>\n  <path d="{trade_d}" fill="{trade_fill}"/>'

pad = 12
mark_view = "300 240 165 165"                      # square, fits plane + trail
word_top, word_bot = BASELINE - 78, BASELINE + 26  # ascender .. descender, with room
word_view = f"{TEXT_X - 4:.0f} {word_top:.0f} {x_end - TEXT_X + 8:.0f} {word_bot - word_top:.0f}"
lock_view = f"{300 - pad} {240 - pad} {x_end + 8 - 300 + 2 * pad:.0f} {165 + 2 * pad}"

files = {
    "logo-mark.svg":          svg(mark_view, plane(NAVY)),
    "logo-mark-dark.svg":     svg(mark_view, plane("#ffffff")),
    "logo-wordmark.svg":      svg(word_view, words(NAVY, GREEN)),
    "logo-wordmark-dark.svg": svg(word_view, words("#ffffff", GREEN_DARKBG)),
    "logo.svg":               svg(lock_view, plane(NAVY) + "\n  " + words(NAVY, GREEN)),
    "logo-dark.svg":          svg(lock_view, plane("#ffffff") + "\n  " + words("#ffffff", GREEN_DARKBG)),
    # App icon / favicon: plane with white trail on a navy rounded square
    "app-icon.svg": svg("285 225 195 195",
        f'<rect x="285" y="225" width="195" height="195" rx="44" fill="{NAVY}"/>\n  '
        f'<g transform="translate(382.5 322.5) scale(0.82) translate(-382.5 -322.5)">{plane("#ffffff")}</g>'),
}
for name, content in files.items():
    with open(os.path.join(out_dir, name), "w", encoding="utf-8") as f:
        f.write(content)
    print("wrote", name, len(content), "bytes")
