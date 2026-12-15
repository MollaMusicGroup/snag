"""Cover art for the demo items shown in the website screenshots (simple graphic artwork, no real media)."""
import os, pathlib
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
DEMO = HERE / 'demo'
import math, random
import cairocffi as cairo

def save(surface, name): surface.write_to_png(str(HERE / 'demo' / name))

# 1. "Rooftop session": dusk sky, city line, stage lights
W, H = 1280, 720
s = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H); c = cairo.Context(s)
g = cairo.LinearGradient(0, 0, 0, H); g.add_color_stop_rgb(0, .06, .07, .22); g.add_color_stop_rgb(.55, .25, .2, .45); g.add_color_stop_rgb(1, .95, .55, .35)
c.set_source(g); c.paint()
random.seed(4)
for i in range(5):                                  # light beams
    x = 260 + i * 190
    beam = cairo.LinearGradient(x, 0, x, H); beam.add_color_stop_rgba(0, 1, 1, 1, .0); beam.add_color_stop_rgba(1, .75, .8, 1, .22)
    c.move_to(x, 470); c.line_to(x - 160 + i * 40, 0); c.line_to(x + 40 + i * 40, 0); c.close_path(); c.set_source(beam); c.fill()
c.set_source_rgb(.04, .04, .08)                     # skyline
x = 0
while x < W:
    w = random.randint(40, 110); h = random.randint(80, 260)
    c.rectangle(x, H - 160 - h, w, h + 160); x += w + random.randint(0, 6)
c.fill()
c.rectangle(0, H - 170, W, 170); c.fill()
for i in range(60):                                 # crowd silhouettes
    cx = random.uniform(0, W); r = random.uniform(14, 22)
    c.arc(cx, H - 120 + random.uniform(-6, 6), r, 0, 2 * math.pi); c.fill()
save(s, 'thumb-session.png')

# 2. "Night Drive": square cover, blue rings and a road line
S = 800
s = cairo.ImageSurface(cairo.FORMAT_RGB24, S, S); c = cairo.Context(s)
c.set_source_rgb(.02, .02, .05); c.paint()
for i in range(14):
    c.arc(S / 2, S * .62, 60 + i * 34, math.pi, 2 * math.pi)
    c.set_source_rgba(.25, .34, .97, max(.08, .9 - i * .06)); c.set_line_width(5); c.stroke()
c.set_source_rgb(1, 1, 1); c.set_line_width(4)
c.move_to(S / 2, S * .64); c.line_to(S / 2, S); c.set_dash([30, 26]); c.stroke(); c.set_dash([])
save(s, 'thumb-night.png')

# 3. "Studio interview": warm desk lamp light on dark
s = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H); c = cairo.Context(s)
c.set_source_rgb(.09, .08, .08); c.paint()
lamp = cairo.RadialGradient(880, 220, 20, 880, 260, 620); lamp.add_color_stop_rgba(0, 1, .82, .55, .9); lamp.add_color_stop_rgba(1, 1, .8, .5, 0)
c.set_source(lamp); c.paint()
c.set_source_rgb(.03, .03, .03)
c.arc(420, 330, 110, 0, 2 * math.pi); c.fill()                       # head
c.move_to(220, H); c.curve_to(240, 470, 600, 470, 620, H); c.fill()  # shoulders
c.rectangle(700, 520, 420, 22); c.fill()                             # desk
c.rectangle(760, 380, 18, 150); c.fill()                             # mic stand
c.arc(769, 360, 34, 0, 2 * math.pi); c.fill()
save(s, 'thumb-interview.png')
print('ok')
