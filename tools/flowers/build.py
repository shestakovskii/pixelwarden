"""Paints the flowers behind the page.

python tools/flowers/build.py   (needs numpy and Pillow)

web/ui/backdrop/backdrop.js turns the picture into letters.
"""
from pathlib import Path

from petals import Painting

OUT = Path(__file__).resolve().parents[2] / "web" / "ui" / "backdrop" / "flowers.webp"

painting = Painting(640, 360, seed=28)
for spot, angle, size, tone in [
    ((300, 150), 2.7, 90, 0.5), ((330, 230), 1.9, 95, 0.55), ((420, 130), -0.9, 80, 0.5), ((480, 300), 0.4, 90, 0.5),
    ((560, 180), 0.2, 85, 0.45), ((120, 250), 2.4, 95, 0.5), ((160, 320), 0.3, 90, 0.5), ((60, 90), -0.8, 80, 0.4),
    ((210, 60), -2.4, 80, 0.45), ((520, 60), -1.2, 70, 0.4), ((400, 300), 2.2, 90, 0.5), ((620, 330), -2.2, 80, 0.45),
    ((20, 200), 1.3, 80, 0.4), ((250, 330), -0.4, 80, 0.45),
]:
    painting.leaf(spot, angle, size, tone, -400)

painting.peony((228, 122), 112, 1.0, roll=0.3)
painting.chrysanthemum((470, 232), 108, 0.95, roll=-0.4, level=30)
painting.rose((566, 78), 76, 0.8, tilt=0.5, roll=0.8, level=-60)
painting.rose((92, 276), 88, 0.8, tilt=0.55, roll=-0.6, level=-60)
painting.peony((318, 318), 58, 0.7, tilt=0.8, roll=1.6, level=-90)
painting.chrysanthemum((40, 60), 62, 0.6, tilt=0.6, level=-120)
painting.rose((404, 62), 44, 0.6, tilt=0.8, roll=2.0, level=-120)
painting.peony((612, 318), 60, 0.65, tilt=0.7, roll=2.5, level=-120)

painting.save(OUT)
