#!/usr/bin/env python3
"""Regenerates the app icons and syncs the manifest / browser colours with the Material 3 theme.

Reads the light-theme tokens from web/src/theme.css (written by `npm run gen:theme`), then:
  - draws web/public/icons/*.png (primary colour background, white document, primary-container fold)
  - updates theme_color / background_color in web/public/manifest.webmanifest
  - updates <meta name="theme-color"> in web/phone.html and web/pc.html

Run from the project root:  npm run gen:brand   (needs Python 3 and Pillow)
"""
import json
import re
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
CSS = (ROOT / "web/src/theme.css").read_text(encoding="utf-8")
LIGHT = CSS[CSS.index(":root {"):CSS.index("@media")]


def token(name: str) -> str:
    match = re.search(rf"--md-sys-color-{name}: (#[0-9a-fA-F]{{6}});", LIGHT)
    if not match:
        raise SystemExit(f"token {name} not found in theme.css")
    return match.group(1).lower()


def rgb(hex_color: str):
    return tuple(int(hex_color[i:i + 2], 16) for i in (1, 3, 5))


PRIMARY, FOLD, SURFACE = token("primary"), token("primary-container"), token("surface")


def icon(size: int, maskable: bool = False, rounded: bool = True) -> Image.Image:
    big = size * 4  # draw large, then downsample for smooth edges
    image = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    if maskable or not rounded:
        draw.rectangle((0, 0, big, big), fill=rgb(PRIMARY))  # full bleed: the OS applies its own mask
    else:
        draw.rounded_rectangle((0, 0, big - 1, big - 1), radius=int(big * 0.22), fill=rgb(PRIMARY))
    # Document glyph, kept inside the maskable safe zone (central 60%).
    w, h = big * 0.34, big * 0.44
    x, y = (big - w) / 2, (big - h) / 2
    fold = w * 0.34
    draw.polygon([(x, y), (x + w - fold, y), (x + w, y + fold), (x + w, y + h), (x, y + h)], fill=(255, 255, 255))
    draw.polygon([(x + w - fold, y), (x + w - fold, y + fold), (x + w, y + fold)], fill=rgb(FOLD))
    for i in range(3):
        line_y = y + h * 0.45 + i * h * 0.15
        draw.rounded_rectangle((x + w * 0.18, line_y, x + w * 0.82, line_y + h * 0.06), radius=int(h * 0.03), fill=rgb(PRIMARY))
    return image.resize((size, size), Image.LANCZOS)


out = ROOT / "web/public/icons"
out.mkdir(parents=True, exist_ok=True)
icon(192).save(out / "icon-192.png")
icon(512).save(out / "icon-512.png")
icon(512, maskable=True).save(out / "icon-maskable-512.png")
icon(180, rounded=False).convert("RGB").save(out / "apple-touch-icon.png")  # iOS rounds the corners itself

manifest_path = ROOT / "web/public/manifest.webmanifest"
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
manifest["theme_color"] = PRIMARY
manifest["background_color"] = SURFACE
manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

for name in ("phone.html", "pc.html"):
    path = ROOT / "web" / name
    html = path.read_text(encoding="utf-8")
    html = re.sub(r'(<meta name="theme-color" content=")#[0-9a-fA-F]{6}(")', rf"\g<1>{PRIMARY}\2", html)
    path.write_text(html, encoding="utf-8")

print(f"icons and colours updated: primary {PRIMARY}, surface {SURFACE}")
