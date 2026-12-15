#!/usr/bin/env python3
"""Bundle real native assets into android/app/src/main/assets for the APK.

Native Java app (no web UI): genie expression PNGs + logo extracted from
public/assets SVGs into assets/genie/, verified character photos downloaded
into assets/photos/ with assets/photos-map.json. These are build artifacts
(gitignored); rerun this script to reproduce the full APK. The Cairo font
lives in res/font/cairo.ttf.
"""
import base64, concurrent.futures, hashlib, io, json, os, re, shutil, time
import urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "android/app/src/main/assets")
UA = {"User-Agent": "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 ManuDaBundler/3.0"}


def fetch(url, timeout=30):
    url = urllib.parse.quote(url, safe=":/?&=%#@!$'()*+,;~-._")
    last = None
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:
            last = e
            time.sleep(2.5 * (attempt + 1))
    raise last


def extract_png(svg_path, out_path, upscale=1):
    from PIL import Image
    svg = open(svg_path).read()
    m = re.search(r"data:image/\w+;base64,([A-Za-z0-9+/=]+)", svg)
    img = Image.open(io.BytesIO(base64.b64decode(m.group(1)))).convert("RGBA")
    if upscale != 1:
        img = img.resize((img.width * upscale, img.height * upscale), Image.LANCZOS)
    img.save(out_path, optimize=True)


def main():
    from PIL import Image
    genie_dir = os.path.join(ASSETS, "genie")
    photos_dir = os.path.join(ASSETS, "photos")
    for d in (genie_dir, photos_dir):
        if os.path.isdir(d):
            shutil.rmtree(d)
        os.makedirs(d)

    for name in ["welcome", "thinking", "happy", "puzzled", "angry"]:
        extract_png(os.path.join(ROOT, f"public/assets/char-{name}.svg"),
                    os.path.join(genie_dir, f"char-{name}.png"), upscale=2)
    extract_png(os.path.join(ROOT, "public/assets/logo.svg"),
                os.path.join(genie_dir, "logo.png"))

    photos = json.load(open(os.path.join(ROOT, "src/photos.json")))

    def grab(item):
        name, url = item
        clean = url.split("?")[0]
        url = clean
        fn = hashlib.sha1(clean.encode()).hexdigest()[:16] + ".jpg"
        path = os.path.join(photos_dir, fn)
        try:
            try:
                data = fetch(url)
            except Exception:
                # بديل مصغّر من ويكيميديا: الأصل الكبير يسقط أحياناً
                # في CI (البرهان) والمصغّرة تنجح
                import re as _re
                m = _re.match(r"https://upload\.wikimedia\.org/(wikipedia/[^/]+)/([0-9a-f])/([0-9a-f]{2})/(.+)", clean)
                if not m: raise
                thumb = (f"https://thumb.wikimedia.org/{m.group(1)}/thumb/"
                         f"{m.group(2)}/{m.group(3)}/{m.group(4)}/500px-{m.group(4)}")
                data = fetch(thumb)
            img = Image.open(io.BytesIO(data)).convert("RGB")
            img.thumbnail((640, 640), Image.LANCZOS)
            img.save(path, "JPEG", quality=85, optimize=True)
            return clean, "photos/" + fn
        except Exception as e:
            print("FAIL", name, e)
            return clean, None

    mapping = {}
    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        for (name, _url), (clean, fn) in zip(photos.items(), ex.map(grab, photos.items())):
            if fn:
                mapping[clean] = fn
                # بديل بالاسم: إن تغيّر رابط الصورة في قاعدة البيانات
                # أو فرغ، تظهر الصورة الحقيقية المضمّنة لا الافتراضية
                mapping["name:" + name] = fn
    json.dump(mapping, open(os.path.join(ASSETS, "photos-map.json"), "w"))
    total = sum(os.path.getsize(os.path.join(d, f))
                for d, _, fs in os.walk(ASSETS) for f in fs)
    print(f"bundled photos {len(mapping)}/{len(photos)}, assets total {total/1048576:.2f} MB")


if __name__ == "__main__":
    main()
