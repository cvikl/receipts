"""Draws public/ground.svg: guilloche line work of the kind printed on receipts and certificates.
Deterministic; rerun with `python3 scripts/ground.py`."""
import math

W, H = 1440, 700
out = []


def path(points, cls):
    d = "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in points)
    out.append(f'<path class="{cls}" d="{d}"/>')


def ribbon(y0, amp, wavelength, lines, cls, drift=0.0, second=0.0):
    for i in range(lines):
        phase = 2 * math.pi * i / lines
        pts = []
        for x in range(-20, W + 21, 10):
            t = 2 * math.pi * x / wavelength
            y = y0 + drift * x + amp * math.sin(t + phase) * (0.62 + 0.38 * math.sin(t * 0.21 + 1.3)) + second * math.sin(t * 2.0 - phase)
            pts.append((x, y))
        path(pts, cls)


def rosette(cx, cy, radius, wobble, petals, lines, cls):
    for i in range(lines):
        phase = 2 * math.pi * i / lines
        pts = []
        for s in range(0, 361, 3):
            a = math.radians(s)
            r = radius + wobble * math.sin(petals * a + phase)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        path(pts, cls)


ribbon(150, 46, 520, 14, "a", drift=0.015, second=7)
ribbon(560, 58, 640, 16, "b", drift=-0.02, second=9)
rosette(96, 372, 150, 30, 12, 16, "c")
rosette(1344, 330, 168, 34, 14, 16, "c")
rosette(1344, 330, 84, 14, 9, 10, "a")
rosette(96, 372, 70, 12, 8, 10, "b")

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice" fill="none">
<style>path{{stroke-width:.7;vector-effect:non-scaling-stroke}}.a{{stroke:#7a5cf0;opacity:.34}}.b{{stroke:#12a877;opacity:.34}}.c{{stroke:#4f6fd8;opacity:.26}}</style>
{chr(10).join(out)}
</svg>
'''
open("public/ground.svg", "w").write(svg)
print(len(svg), "bytes,", len(out), "paths")
