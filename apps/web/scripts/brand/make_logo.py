"""Build Lumio Finance logo SVGs (wordmark from Sora outlines + gradient ring mark)."""
import sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

FILES = sys.argv[1]
OUT = sys.argv[2]

def text_path(font_file, text, size, x0, baseline, tracking=0.0, sx=1.0):
    f = TTFont(font_file)
    gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm
    s = size / upm
    pen = SVGPathPen(gs)
    x = x0
    for ch in text:
        g = cmap[ord(ch)]
        tp = TransformPen(pen, (s * sx, 0, 0, -s, x, baseline))
        gs[g].draw(tp)
        x += gs[g].width * s * sx + tracking * size
    return pen.getCommands(), x - tracking * size

def ink_bounds(font_file, text, size, tracking=0.0, sx=1.0):
    f = TTFont(font_file); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm
    s = size / upm; x = 0; xmin = None; xmax = 0
    for i, ch in enumerate(text):
        g = cmap[ord(ch)]; bp = BoundsPen(gs); gs[g].draw(bp)
        if bp.bounds:
            a, _, b, _ = bp.bounds
            if xmin is None: xmin = x + a * s * sx
            xmax = x + b * s * sx
        x += gs[g].width * s * sx + tracking * size
    return xmin, xmax

EB = f"{FILES}/sora-latin-800-normal.woff2"
SB = f"{FILES}/sora-latin-600-normal.woff2"

def ring_defs(uid):
    return f'''
    <linearGradient id="{uid}-ring" x1="0.85" y1="0.08" x2="0.15" y2="0.95">
      <stop offset="0" stop-color="#E9D5FF"/>
      <stop offset="0.22" stop-color="#A855F7"/>
      <stop offset="0.55" stop-color="#7C3AED"/>
      <stop offset="0.85" stop-color="#2563FF"/>
      <stop offset="1" stop-color="#3B82F6"/>
    </linearGradient>
    <linearGradient id="{uid}-fold" x1="0.1" y1="0.2" x2="0.7" y2="0.9">
      <stop offset="0" stop-color="#2563FF"/>
      <stop offset="0.5" stop-color="#6D28D9"/>
      <stop offset="1" stop-color="#C084FC"/>
    </linearGradient>
    <radialGradient id="{uid}-shine" cx="0.74" cy="0.26" r="0.42">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.9"/>
      <stop offset="0.35" stop-color="#F5D0FE" stop-opacity="0.45"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="{uid}-pink" cx="0.3" cy="0.82" r="0.35">
      <stop offset="0" stop-color="#EC4899" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#EC4899" stop-opacity="0"/>
    </radialGradient>'''

def ring(cx, cy, r, uid):
    """Eccentric ring with an inner fold, in a box centred at cx, cy with outer radius r."""
    hr = r * 0.52; hx = cx - r * 0.03; hy = cy + r * 0.04          # hole
    fr = r * 0.72; fx = cx - r * 0.2; fy = cy - r * 0.06           # fold edge (offset up-left)
    def circ(x, y, rr):  # circle as path (clockwise)
        return f"M{x-rr:.2f},{y:.2f}a{rr:.2f},{rr:.2f} 0 1,0 {2*rr:.2f},0a{rr:.2f},{rr:.2f} 0 1,0 {-2*rr:.2f},0Z"
    ring_d = circ(cx, cy, r) + circ(hx, hy, hr)
    clip = f'<clipPath id="{uid}-clip"><path d="{ring_d}" clip-rule="evenodd"/></clipPath>'
    fold_d = circ(fx, fy, fr) + circ(hx, hy, hr)
    return f'''
    <g>{clip}
      <path d="{ring_d}" fill-rule="evenodd" fill="url(#{uid}-ring)"/>
      <path d="{fold_d}" fill-rule="evenodd" fill="url(#{uid}-fold)" opacity="0.8"/>
      <path d="{circ(fx, fy, fr)}" fill="none" stroke="#C4B5FD" stroke-opacity="0.55" stroke-width="{r*0.025:.2f}" clip-path="url(#{uid}-clip)"/>
      <path d="{ring_d}" fill-rule="evenodd" fill="url(#{uid}-pink)"/>
      <path d="{ring_d}" fill-rule="evenodd" fill="url(#{uid}-shine)"/>
    </g>'''

def wordmark(variant):
    ink = "#0A0F2C" if variant == "light" else "#FFFFFF"
    sub = "#0A0F2C" if variant == "light" else "#FFFFFF"
    uid = f"lumio-{variant}"
    cap = 100  # cap height target ~ size*0.72
    size = 140
    word, x_end = text_path(EB, "LUMI", size, 0, 110, tracking=0.03, sx=1.14)
    xmin, xmax = ink_bounds(EB, "LUMI", size, tracking=0.03, sx=1.14)
    r = 70
    cx = xmax + 8 + r; cy = 110 - 49
    fin_size = 26
    fxmin, fxmax = ink_bounds(SB, "FINANCE", fin_size, tracking=0.0)
    span = (cx + r * 0.2) - xmin - 30
    n = len("FINANCE")
    # tracking so FINANCE spans under the wordmark
    natural = fxmax - fxmin
    tr = (span - natural) / (n - 1) / fin_size
    fin, _ = text_path(SB, "FINANCE", fin_size, xmin + 15 - fxmin, 172, tracking=tr)
    w = cx + r + 4; h = 184
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{xmin-4:.1f} -14 {w-xmin+8:.1f} {h+18}" role="img" aria-label="Lumio Finance">
  <defs>{ring_defs(uid)}</defs>
  <path d="{word}" fill="{ink}"/>
  {ring(cx, cy, r, uid)}
  <path d="{fin}" fill="{sub}"/>
</svg>
'''

def mark():
    uid = "lumio-mark"
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="Lumio">
  <defs>{ring_defs(uid)}</defs>
  {ring(64, 64, 60, uid)}
</svg>
'''

def app_icon():
    uid = "lumio-icon"
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="Lumio">
  <defs>{ring_defs(uid)}
    <linearGradient id="{uid}-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1E1B4B"/><stop offset="0.5" stop-color="#0A0F2C"/><stop offset="1" stop-color="#05081C"/>
    </linearGradient>
    <radialGradient id="{uid}-glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0.55" stop-color="#7C3AED" stop-opacity="0.35"/><stop offset="1" stop-color="#7C3AED" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#{uid}-bg)"/>
  <circle cx="64" cy="64" r="52" fill="url(#{uid}-glow)"/>
  {ring(64, 64, 38, uid)}
</svg>
'''

import os
os.makedirs(OUT, exist_ok=True)
open(f"{OUT}/lumio-logo.svg", "w").write(wordmark("light"))
open(f"{OUT}/lumio-logo-dark.svg", "w").write(wordmark("dark"))
open(f"{OUT}/lumio-mark.svg", "w").write(mark())
open(f"{OUT}/lumio-app-icon.svg", "w").write(app_icon())
print("written")
