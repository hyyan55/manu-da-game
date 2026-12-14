#!/usr/bin/env python3
"""Generate launcher icons from icon/logo.png.b64 (approved game logo).

Legacy mipmaps at every density + adaptive icon foreground with the logo
inside the central safe zone so no launcher mask clips it.
"""
import base64
import io
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(ROOT, "app", "src", "main", "res")


def load_logo():
    with open(os.path.join(ROOT, "icon", "logo.png.b64"), "rb") as fh:
        raw = base64.b64decode(fh.read())
    img = Image.open(io.BytesIO(raw)).convert("RGBA")
    # white background -> transparent (logo itself is green/red, no white parts)
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if r > 242 and g > 242 and b > 242:
                px[x, y] = (255, 255, 255, 0)
    return img.crop(img.getbbox())


def main():
    logo = load_logo()
    densities = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    for name, size in densities.items():
        folder = os.path.join(RES, f"mipmap-{name}")
        os.makedirs(folder, exist_ok=True)
        canvas = Image.new("RGBA", (size, size), (255, 255, 255, 255))
        inner = logo.copy()
        inner.thumbnail((int(size * 0.82), int(size * 0.82)), Image.LANCZOS)
        canvas.alpha_composite(inner, ((size - inner.width) // 2,
                                       (size - inner.height) // 2))
        canvas.convert("RGB").save(os.path.join(folder, "ic_launcher.png"))
        canvas.convert("RGB").save(os.path.join(folder, "ic_launcher_round.png"))

    # Adaptive icon foreground + monochrome at EVERY density (108dp canvas,
    # logo inside the central 66dp safe zone). Foreground only in xxxhdpi
    # left some launchers showing a blank icon, and a missing monochrome
    # layer breaks themed icons on Android 13+.
    fg_sizes = {"mdpi": 108, "hdpi": 162, "xhdpi": 216,
                "xxhdpi": 324, "xxxhdpi": 432}
    for name, size in fg_sizes.items():
        folder = os.path.join(RES, f"mipmap-{name}")
        os.makedirs(folder, exist_ok=True)
        fg = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        inner = logo.copy()
        inner.thumbnail((int(size * 250 / 432), int(size * 250 / 432)),
                        Image.LANCZOS)
        fg.alpha_composite(inner, ((size - inner.width) // 2,
                                   (size - inner.height) // 2))
        fg.save(os.path.join(folder, "ic_launcher_foreground.png"))
        # Monochrome: solid silhouette from the foreground alpha channel
        mono = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        mono.putalpha(fg.getchannel("A"))
        mono.save(os.path.join(folder, "ic_launcher_monochrome.png"))

    anydpi = os.path.join(RES, "mipmap-anydpi-v26")
    os.makedirs(anydpi, exist_ok=True)
    adaptive = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
"""
    for fname in ("ic_launcher.xml", "ic_launcher_round.xml"):
        with open(os.path.join(anydpi, fname), "w", encoding="utf-8") as fh:
            fh.write(adaptive)

    values = os.path.join(RES, "values")
    with open(os.path.join(values, "ic_launcher_background.xml"), "w",
              encoding="utf-8") as fh:
        fh.write("""<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FFFFFF</color>
</resources>
""")
    print("icons generated")


if __name__ == "__main__":
    sys.exit(main())
