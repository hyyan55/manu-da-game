#!/usr/bin/env python3
import os, re, sys, urllib.request, xml.etree.ElementTree as ET
from collections import deque

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
REPOS = ["https://dl.google.com/dl/android/maven2/", "https://repo.maven.apache.org/maven2/"]
ROOTS = [
    ("com.startapp", "inapp-sdk", "5.5.2"),
    ("androidx.appcompat", "appcompat", "1.7.1"),
    ("com.google.android.material", "material", "1.13.0"),
    ("androidx.recyclerview", "recyclerview", "1.4.0"),
    ("androidx.lifecycle", "lifecycle-viewmodel", "2.8.7"),
    ("com.squareup.okhttp3", "okhttp", "4.12.0"),
]
NS = {"m": "http://maven.apache.org/POM/4.0.0"}

def path_of(g, a, v, ext):
    return f"{g.replace('.', '/')}/{a}/{v}/{a}-{v}.{ext}"

def fetch(g, a, v, ext):
    if ext == "pom":
        cache = os.path.join(OUT, ".poms", f"{g}-{a}-{v}.pom")
        if os.path.exists(cache):
            return open(cache, "rb").read()
    rel = path_of(g, a, v, ext)
    last = None
    for repo in REPOS:
        try:
            req = urllib.request.Request(repo + rel, headers={"User-Agent": "ManuDaBuild/3.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read()
                if ext == "pom":
                    os.makedirs(os.path.dirname(cache), exist_ok=True)
                    open(cache, "wb").write(data)
                return data
        except Exception as e:
            last = e
    raise last

def text(el, tag):
    child = el.find(f"m:{tag}", NS)
    return child.text.strip() if child is not None and child.text else None

def ver_key(v):
    parts=[]
    for x in re.split(r'[.-]', v):
        parts.append((0,int(x)) if x.isdigit() else (1,x))
    return parts

seen = {}
queue = deque(ROOTS)
while queue:
    g, a, v = queue.popleft()
    v = v.strip()
    if v.startswith("[") or v.startswith("("):
        # Maven range: pick highest published version inside the range
        # (exclusive upper bounds like [1.0.2,2) must not resolve to 2).
        low_inc = v.startswith("[")
        high_inc = v.endswith("]")
        parts = [p.strip() for p in v.strip("[]()").split(",")]
        low = parts[0] if parts else ""
        high = parts[-1] if len(parts) > 1 else ""
        if low and not high:
            v = low
        else:
            chosen = None
            for repo in REPOS:
                try:
                    req = urllib.request.Request(
                        repo + f"{g.replace('.', '/')}/{a}/maven-metadata.xml",
                        headers={"User-Agent": "ManuDaBuild/3.0"})
                    with urllib.request.urlopen(req, timeout=60) as r:
                        meta = ET.fromstring(r.read())
                    for el in meta.findall(".//version"):
                        cand = el.text.strip()
                        if "-" in cand:
                            continue  # never pick a prerelease inside a range
                        if low and (ver_key(cand) < ver_key(low)
                                    or (not low_inc and ver_key(cand) == ver_key(low))):
                            continue
                        if high and (ver_key(cand) > ver_key(high)
                                     or (not high_inc and ver_key(cand) == ver_key(high))):
                            continue
                        if chosen is None or ver_key(cand) > ver_key(chosen):
                            chosen = cand
                    if chosen:
                        break
                except Exception:
                    pass
            v = chosen or low
    if v.endswith("+"):
        v = v[:-1]
    if (g, a) in seen and ver_key(seen[(g,a)]) >= ver_key(v):
        continue
    seen[(g, a)] = v
    try:
        pom = fetch(g, a, v, "pom")
    except Exception as e:
        print("POM FAIL", g, a, v, e)
        continue
    root = ET.fromstring(pom)
    props = {}
    props_el = root.find("m:properties", NS)
    if props_el is not None:
        for child in props_el:
            tag = child.tag.split("}")[-1]
            props[tag] = child.text or ""
    parent = root.find("m:parent", NS)
    if parent is not None:
        props.setdefault("project.parent.version", text(parent, "version") or "")
    props.setdefault("project.version", v)
    props.setdefault("pom.version", v)
    deps = root.find("m:dependencies", NS)
    if deps is None:
        continue
    for dep in deps.findall("m:dependency", NS):
        dg, da, dv = text(dep, "groupId"), text(dep, "artifactId"), text(dep, "version")
        scope = text(dep, "scope") or "compile"
        optional = text(dep, "optional") == "true"
        dtype = text(dep, "type") or "jar"
        if not dg or not da or not dv or optional or scope in ("test", "provided", "system"):
            continue
        if dtype == "pom":
            continue
        m = re.fullmatch(r"\$\{([^}]+)\}", dv)
        if m:
            dv = props.get(m.group(1), "")
            if not dv:
                print("UNRESOLVED", g, a, "->", dg, da, m.group(1))
                continue
        queue.append((dg, da, dv))

print(f"resolved {len(seen)} artifacts")
open(os.path.join(OUT, "selected.txt"), "w").write(
    "\n".join(f"{g}:{a}:{v}" for (g, a), v in sorted(seen.items())) + "\n")
for (g, a), v in sorted(seen.items()):
    got = None
    for ext in ("aar", "jar"):
        existing = os.path.join(OUT, f"{a}-{v}.{ext}")
        if os.path.exists(existing) and os.path.getsize(existing) > 0:
            got = existing
            break
        try:
            data = fetch(g, a, v, ext)
            fn = os.path.join(OUT, f"{a}-{v}.{ext}")
            open(fn, "wb").write(data)
            got = fn
            break
        except Exception:
            pass
    print(g, a, v, "->", os.path.basename(got) if got else "MISSING")
