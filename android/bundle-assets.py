#!/usr/bin/env python3
"""Bundle real game assets into android/app/src/main/assets/www for the full APK.
Downloads verified character photos (src/photos.json), Cairo Arabic font, copies
public/ UI, extracts high-res genie PNGs. Photos/font are build artifacts and
are gitignored; rerun this script to reproduce the full APK."""
import base64, concurrent.futures, hashlib, io, json, os, re, shutil, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "android/app/src/main/assets/www")
UA = {"User-Agent": "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 ManuDaBundler/2.0"}

def fetch(url, timeout=30):
    url = urllib.parse.quote(url, safe=":/?&=%#@!$'()*+,;~-._")
    last = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:
            last = e
            time.sleep(1.5 * (attempt + 1))
    raise last

def main():
    from PIL import Image
    if os.path.isdir(WWW):
        shutil.rmtree(WWW)
    os.makedirs(os.path.join(WWW, "assets"))
    os.makedirs(os.path.join(WWW, "photos"))
    os.makedirs(os.path.join(WWW, "fonts"))

    # 1) UI files
    for f in ["index.html", "admin.html", "app.js", "network.js", "session-client.js", "styles.css", "default-avatar.svg"]:
        shutil.copy(os.path.join(ROOT, "public", f), os.path.join(WWW, f))
    for f in os.listdir(os.path.join(ROOT, "public/assets")):
        shutil.copy(os.path.join(ROOT, "public/assets", f), os.path.join(WWW, "assets", f))

    # 2) Genie expressions as high-res PNG (extract embedded webp, upscale 2x lanczos)
    for name in ["welcome", "thinking", "happy", "puzzled", "angry"]:
        svg = open(os.path.join(WWW, f"assets/char-{name}.svg")).read()
        m = re.search(r"data:image/\w+;base64,([A-Za-z0-9+/=]+)", svg)
        img = Image.open(io.BytesIO(base64.b64decode(m.group(1)))).convert("RGBA")
        img = img.resize((img.width * 2, img.height * 2), Image.LANCZOS)
        img.save(os.path.join(WWW, f"assets/char-{name}.png"), optimize=True)
    # logo png
    svg = open(os.path.join(WWW, "assets/logo.svg")).read()
    m = re.search(r"data:image/\w+;base64,([A-Za-z0-9+/=]+)", svg)
    Image.open(io.BytesIO(base64.b64decode(m.group(1)))).convert("RGBA").save(
        os.path.join(WWW, "assets/logo.png"), optimize=True)

    # 3) Cairo Arabic font (woff2 subsets) + local @font-face
    css = fetch("https://fonts.googleapis.com/css2?family=Cairo:wght@500;700;800;900&display=swap").decode()
    blocks = re.findall(r"/\* (\S+) \*/\s*@font-face \{([^}]+)\}", css)
    faces, seen = [], {}
    for subset, body in blocks:
        if subset not in ("arabic", "latin"):
            continue
        weight = re.search(r"font-weight: (\d+)", body).group(1)
        url = re.search(r"url\((https://[^)]+)\)", body).group(1)
        rng = re.search(r"unicode-range: ([^;]+);", body).group(1)
        if url not in seen:
            fn = f"cairo-{weight}-{subset}.woff2"
            open(os.path.join(WWW, "fonts", fn), "wb").write(fetch(url))
            seen[url] = fn
        faces.append(f"@font-face{{font-family:'Cairo';font-style:normal;font-weight:{weight};"
                     f"font-display:swap;src:url(fonts/{seen[url]}) format('woff2');unicode-range:{rng};}}")
    open(os.path.join(WWW, "fonts.css"), "w").write("\n".join(faces))

    # rewrite html: local font, png genie/logo, drop version query reliance
    for page in ["index.html", "admin.html"]:
        p = os.path.join(WWW, page)
        h = open(p).read()
        h = re.sub(r'<link rel="preconnect"[^>]*>\n?', "", h)
        h = re.sub(r'<link href="https://fonts\.googleapis[^>]*>',
                   '<link rel="stylesheet" href="fonts.css">', h)
        h = h.replace("assets/logo.svg", "assets/logo.png")
        for name in ["welcome", "thinking", "happy", "puzzled", "angry"]:
            h = h.replace(f"assets/char-{name}.svg", f"assets/char-{name}.png")
        open(p, "w").write(h)

    # 4) Character photos: download, resize <=640, jpeg q85, map stripped URL -> file
    photos = json.load(open(os.path.join(ROOT, "src/photos.json")))
    def grab(item):
        name, url = item
        clean = url.split("?")[0]
        fn = hashlib.sha1(clean.encode()).hexdigest()[:16] + ".jpg"
        path = os.path.join(WWW, "photos", fn)
        try:
            data = fetch(url)
            img = Image.open(io.BytesIO(data)).convert("RGB")
            img.thumbnail((640, 640), Image.LANCZOS)
            img.save(path, "JPEG", quality=85, optimize=True)
            return clean, "photos/" + fn
        except Exception as e:
            print("FAIL", name, e)
            return clean, None
    mapping = {}
    with concurrent.futures.ThreadPoolExecutor(12) as ex:
        for clean, fn in ex.map(grab, photos.items()):
            if fn:
                mapping[clean] = fn
    json.dump(mapping, open(os.path.join(WWW, "photos-map.json"), "w"))
    total = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(WWW) for f in fs)
    print(f"bundled photos {len(mapping)}/{len(photos)}, www total {total/1048576:.2f} MB")

if __name__ == "__main__":
    main()
