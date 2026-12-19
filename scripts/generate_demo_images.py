"""Generate the bundled demo placeholder images into assets/demo (run once, commit the PNGs).

    D:/webdev/SandipMobile/backend/.venv/Scripts/python scripts/generate_demo_images.py

Needs Pillow only. Names must stay in sync with src/mock/seed.ts / src/mock/images.ts.
"""
import re
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "assets" / "demo"

PRODUCTS = [
    ("Samsung Galaxy M35 5G", "mobiles"), ("Redmi Note 13 Pro", "mobiles"),
    ("Realme Narzo 70 Pro", "mobiles"), ("Vivo T3 5G", "mobiles"), ("Apple iPhone 15", "mobiles"),
    ("boAt Airdopes 141 Earbuds", "accessories"), ("Mi 20W Fast Charger", "accessories"),
    ("Shockproof Back Cover", "accessories"), ("Ambrane 10000 mAh Power Bank", "accessories"),
    ("LG 242 L Double Door Refrigerator", "home-appliances"),
    ("Samsung 7 kg Front Load Washing Machine", "home-appliances"),
    ("Mi 43 inch 4K LED Smart TV", "home-appliances"),
]
TINTS = {"mobiles": (22, 163, 74), "accessories": (37, 99, 235), "home-appliances": (217, 119, 6)}
OFFERS = [
    ("offer-1", "Festive sale: up to 30% off mobiles", (22, 163, 74)),
    ("offer-2", "Free cover with every phone", (126, 34, 206)),
    ("offer-3", "Home appliance exchange offer", (225, 29, 72)),
]


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def gradient(size, c1, c2, accent):
    w, h = size
    img = Image.new("RGB", size)
    px = img.load()
    for y in range(h):
        for x in range(w):
            t = (x / w + y / h) / 2
            px[x, y] = tuple(int(a + (b - a) * t) for a, b in zip(c1, c2))
    d = ImageDraw.Draw(img, "RGBA")
    d.ellipse((w * 0.55, -h * 0.25, w * 1.2, h * 0.5), fill=accent + (60,))
    d.ellipse((-w * 0.2, h * 0.65, w * 0.35, h * 1.2), fill=(255, 255, 255, 40))
    return img


def darker(c, f=0.55):
    return tuple(int(v * f) for v in c)


def text(img, label, size, width):
    d = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=size)
    w, h = img.size
    d.multiline_text((w / 2, h / 2), "\n".join(textwrap.wrap(label, width=width)), fill="white",
                     font=font, anchor="mm", align="center", spacing=size // 4,
                     stroke_width=2, stroke_fill=(0, 0, 0))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, cat in PRODUCTS:
        base = TINTS[cat]
        img = gradient((480, 480), base, darker(base), (255, 255, 255))
        text(img, name, 38, 16)
        img.save(OUT / f"{slugify(name)}.png", optimize=True)
    for fname, title, base in OFFERS:
        img = gradient((800, 350), base, darker(base, 0.45), (255, 255, 255))
        text(img, title, 44, 26)
        img.save(OUT / f"{fname}.png", optimize=True)
    img = gradient((400, 400), (71, 85, 105), (15, 23, 42), (255, 255, 255))
    d = ImageDraw.Draw(img)
    d.ellipse((140, 70, 260, 190), fill=(226, 232, 240))
    d.ellipse((70, 210, 330, 470), fill=(226, 232, 240))
    img.save(OUT / "owner.png", optimize=True)


if __name__ == "__main__":
    main()
