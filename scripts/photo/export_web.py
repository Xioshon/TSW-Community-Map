"""Export the graded night-walk photos for the story cards.

Reads scripts/photo/web_photos.json, and for each photo writes
  site/photos/<place>/<name>.jpg      long edge 1600 px (full view)
  site/photos/<place>/<name>_s.jpg    long edge 520 px (card thumbnail)
with soft, feathered blurs over any listed faces (looks like lens blur, not mosaic).
Then it writes the photo list into site/data/places.json (key "photos").
Needs ffmpeg. Usage: python3 scripts/photo/export_web.py
"""
import json
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
cfg = json.load(open(os.path.join(HERE, "web_photos.json"), encoding="utf-8"))


def size_of(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                          "-of", "csv=p=0", path], capture_output=True, text=True, check=True).stdout
    w, h = (int(v) for v in out.strip().split(",")[:2])
    return w, h


def export(src, dst, long_edge, blurs, quality):
    w, h = size_of(src)
    s = long_edge / max(w, h)
    W, H = round(w * s / 2) * 2, round(h * s / 2) * 2
    chain = f"[0]scale={W}:{H}:flags=lanczos"
    if not blurs:
        vf = chain
    else:
        # mask = 1 inside each circle, feathering out over 60% of the radius
        terms = []
        for x, y, r in blurs:
            R = r * W
            terms.append(f"clip(({R * 1.25:.1f}-hypot(X-{x * W:.1f},Y-{y * H:.1f}))/{R * .6:.1f},0,1)")
        m = terms[0]
        for t in terms[1:]:
            m = f"max({m},{t})"
        sigma = max(6, W / 90)
        vf = (f"{chain},split[a][b];[b]gblur=sigma={sigma:.1f},format=rgba,"
              f"geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*{m}'[bl];[a][bl]overlay=format=auto,format=yuvj420p")
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-filter_complex", vf, "-frames:v", "1",
                    "-q:v", str(quality), "-map_metadata", "-1", dst], check=True)
    return W, H


photos = {}
for pid, items in cfg["places"].items():
    out = []
    for it in items:
        src = os.path.join(cfg["root"], it["src"])
        name = os.path.splitext(os.path.basename(it["src"]))[0].lower()
        big = os.path.join(ROOT, "site", "photos", pid, name + ".jpg")
        small = os.path.join(ROOT, "site", "photos", pid, name + "_s.jpg")
        W, H = export(src, big, 1600, it.get("blur"), 4)
        export(src, small, 520, it.get("blur"), 5)
        out.append({"src": f"photos/{pid}/{name}.jpg", "thumb": f"photos/{pid}/{name}_s.jpg",
                    "w": W, "h": H, "alt": it.get("alt", "")})
        print(pid, name, W, H, os.path.getsize(big) // 1024, "KB")
    photos[pid] = out

pj = os.path.join(ROOT, "site", "data", "places.json")
data = json.load(open(pj, encoding="utf-8"))
for p in data["places"]:
    if p["id"] in photos:
        p["photos"] = photos[p["id"]]
with open(pj, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
    f.write("\n")
