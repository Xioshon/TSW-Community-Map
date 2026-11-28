"""Key a Gemini sticker capture (solid #FF00FF background) to a transparent PNG.

Usage: python3 scripts/key_sticker.py art/stickers/simple/<name>_raw.jpg site/stickers/simple/<name>.png
Then:  node scripts/to_webp.mjs 0.86 site/stickers/simple/<name>.png

Magenta distance → alpha, flood-filled from the border so magenta-ish pixels inside the
sticker survive; 2px alpha erosion removes the pink fringe; despill pulls leftover pink
out of edge pixels; trimmed and fitted into a 512px square.
"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

src, dst = sys.argv[1], sys.argv[2]
src_im = Image.open(src).convert("RGB")
src_im = src_im.crop((12, 12, src_im.width - 12, src_im.height - 12))  # drop the capture's rounded corners
im = np.asarray(src_im).astype(np.float32)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
# "magenta-ness": high R and B, low G
mag = np.minimum(r, b) - g
bg_like = mag > 90
# only background connected to the image border
m = Image.fromarray(np.where(bg_like, 255, 0).astype(np.uint8)).copy()
H, W = bg_like.shape
for x in range(0, W, 8):
    for y in (0, H - 1):
        if m.getpixel((x, y)) == 255:
            ImageDraw.floodfill(m, (x, y), 128)
for y in range(0, H, 8):
    for x in (0, W - 1):
        if m.getpixel((x, y)) == 255:
            ImageDraw.floodfill(m, (x, y), 128)
bg = np.asarray(m) == 128
alpha = np.where(bg, 0, 255).astype(np.uint8)
a = Image.fromarray(alpha).filter(ImageFilter.MinFilter(5))  # 2px erosion
a = a.filter(ImageFilter.GaussianBlur(0.7))
alpha = np.asarray(a)
# despill: where pixel is pink-tinted near the edge, clamp R/B down toward G
spill = np.clip(np.minimum(r, b) - g, 0, None)
edge = alpha < 250
k = np.where(edge, 1.0, 0.0)[..., None]
fix = im.copy()
fix[..., 0] -= spill * 0.5
fix[..., 2] -= spill * 0.5
out = im * (1 - k) + fix * k
rgba = np.dstack([np.clip(out, 0, 255).astype(np.uint8), alpha])
img = Image.fromarray(rgba, "RGBA")
img = img.crop(img.getbbox())
w, h = img.size
s = 500 / max(w, h)
img = img.resize((round(w * s), round(h * s)), Image.LANCZOS)
canvas = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
canvas.paste(img, ((512 - img.width) // 2, (512 - img.height) // 2), img)
canvas.save(dst)
print(dst, canvas.size)
