#!/usr/bin/env python3
# Manual Native build fallback (used when the Gradle daemon is unavailable
# in the build environment): aapt2 + javac + d8/R8 + apksigner, same
# sources/resources/signing as the Gradle build. Deps dir: /tmp/manuda-deps4
# (populate with android/resolve-deps.py /tmp/manuda-deps4).
"""Manual Android build (aapt2 + javac + R8/d8 + apksigner) for ManuDa native.

Used because the Gradle daemon channel is broken in this environment
(client receives a corrupted daemon message). The Gradle project remains
the canonical build; this produces the same signed release APK.
"""
import os, re, shutil, subprocess, sys, zipfile
import xml.etree.ElementTree as ET

ROOT = os.path.expanduser("~/workspace/manu-da-game")
ANDROID = os.path.join(ROOT, "android")
SDK = os.path.expanduser("~/workspace/apk-tools/android-sdk")
BT = os.path.join(SDK, "build-tools/35.0.0")
JAVA_HOME = os.path.expanduser("~/workspace/apk-tools/jdk-21.0.13.1+2")
DEPS = "/tmp/manuda-deps4"
BUILD = "/tmp/manuda-build"
RELEASE = len(sys.argv) > 1 and sys.argv[1] == "release"
VERSION_NAME = "3.0.3"
VERSION_CODE = "8"
NS = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", NS)

def run(cmd, **kw):
    print("+", " ".join(cmd[:6]), "..." if len(cmd) > 6 else "")
    env = dict(os.environ, JAVA_HOME=JAVA_HOME,
               PATH=JAVA_HOME + "/bin:" + os.environ["PATH"])
    env.update(kw.pop("env", {}))
    subprocess.run(cmd, check=True, env=env, **kw)

def selected_deps():
    deps = []
    for line in open(os.path.join(DEPS, "selected.txt")):
        g, a, v = line.strip().split(":")
        for ext in ("aar", "jar"):
            path = os.path.join(DEPS, f"{a}-{v}.{ext}")
            if os.path.exists(path):
                deps.append((g, a, v, path))
                break
        else:
            raise SystemExit(f"missing dep {g}:{a}:{v}")
    return deps

def main():
    run([sys.executable, os.path.join(ANDROID, "generate-icons.py")])
    if os.path.isdir(BUILD):
        shutil.rmtree(BUILD)
    os.makedirs(BUILD)
    deps = selected_deps()

    # 1) Extract AARs
    aar_dirs = []
    jars = []
    for g, a, v, path in deps:
        if path.endswith(".jar"):
            jars.append(path)
            continue
        dest = os.path.join(BUILD, "aars", f"{a}-{v}")
        os.makedirs(dest)
        with zipfile.ZipFile(path) as z:
            z.extractall(dest)
        aar_dirs.append((g, a, dest))
        classes = os.path.join(dest, "classes.jar")
        if os.path.exists(classes):
            jars.append(classes)
        libs = os.path.join(dest, "libs")
        if os.path.isdir(libs):
            for f in os.listdir(libs):
                if f.endswith(".jar"):
                    jars.append(os.path.join(libs, f))

    # 2) Merge manifests (library components/permissions into app manifest)
    app_manifest = ET.parse(os.path.join(ANDROID, "app/src/main/AndroidManifest.xml"))
    manifest_root = app_manifest.getroot()
    application = manifest_root.find("application")
    existing_perms = {el.get(f"{{{NS}}}name") for el in manifest_root.findall("uses-permission")}
    existing_perm_decls = {el.get(f"{{{NS}}}name") for el in manifest_root.findall("permission")}
    existing_components = set()
    removed_components = set()
    TOOLS = "http://schemas.android.com/tools"
    for tag in ("activity", "service", "provider", "receiver", "meta-data"):
        for el in list(application.findall(tag)):
            key = (tag, el.get(f"{{{NS}}}name"))
            if el.get(f"{{{TOOLS}}}node") == "remove":
                # AGP manifest-merger directive (e.g. Start.io code init):
                # drop the declaration and never merge the library copy.
                removed_components.add(key)
                application.remove(el)
            else:
                existing_components.add(key)
    for g, a, dest in aar_dirs:
        lib_manifest = os.path.join(dest, "AndroidManifest.xml")
        if not os.path.exists(lib_manifest):
            continue
        try:
            lib_root = ET.parse(lib_manifest).getroot()
        except ET.ParseError:
            continue
        for perm in lib_root.findall("uses-permission"):
            name = perm.get(f"{{{NS}}}name")
            if name and name not in existing_perms:
                manifest_root.insert(0, perm)
                existing_perms.add(name)
        for decl in lib_root.findall("permission"):
            name = decl.get(f"{{{NS}}}name")
            if name and name not in existing_perm_decls:
                manifest_root.insert(0, decl)
                existing_perm_decls.add(name)
        for queries in lib_root.findall("queries"):
            manifest_root.append(queries)
        lib_app = lib_root.find("application")
        if lib_app is None:
            continue
        # Library <application> attributes AGP would merge (e.g.
        # appComponentFactory from AndroidX core) — app values win.
        for attr, value in lib_app.attrib.items():
            if attr not in application.attrib:
                application.set(attr, value)
        for child in list(lib_app):
            key = (child.tag, child.get(f"{{{NS}}}name"))
            if key in existing_components or key in removed_components:
                continue
            existing_components.add(key)
            application.append(child)
    merged = os.path.join(BUILD, "AndroidManifest.xml")
    text = ET.tostring(manifest_root, encoding="unicode", xml_declaration=True)
    text = text.replace("${applicationId}", "com.hayyan.manuda")
    text = re.sub(r"\$\{[^}]+\}", "com.hayyan.manuda", text)
    open(merged, "w").write(text)

    # 3) Compile resources (app first for overlay priority at link time)
    compiled = []
    res_dirs = [os.path.join(ANDROID, "app/src/main/res")]
    for g, a, dest in aar_dirs:
        res = os.path.join(dest, "res")
        if os.path.isdir(res) and os.listdir(res):
            res_dirs.append(res)
    for i, res in enumerate(res_dirs):
        out = os.path.join(BUILD, f"res-{i}.zip")
        run([os.path.join(BT, "aapt2"), "compile", "--dir", res, "-o", out])
        compiled.append(out)

    # 4) Merge assets (app + libraries)
    assets_dir = os.path.join(BUILD, "assets")
    shutil.copytree(os.path.join(ANDROID, "app/src/main/assets"), assets_dir)
    for g, a, dest in aar_dirs:
        lib_assets = os.path.join(dest, "assets")
        if os.path.isdir(lib_assets):
            for dirpath, _, files in os.walk(lib_assets):
                for f in files:
                    src = os.path.join(dirpath, f)
                    rel = os.path.relpath(src, lib_assets)
                    dst = os.path.join(assets_dir, rel)
                    os.makedirs(os.path.dirname(dst), exist_ok=True)
                    if not os.path.exists(dst):
                        shutil.copy(src, dst)

    # 5) Link resources + manifest, generate R.java
    gen_dir = os.path.join(BUILD, "gen")
    os.makedirs(gen_dir)
    base_apk = os.path.join(BUILD, "base.apk")
    run([os.path.join(BT, "aapt2"), "link",
         "-I", os.path.join(SDK, "platforms/android-35/android.jar"),
         "--manifest", merged,
         "--java", gen_dir,
         "-A", assets_dir,
         "--min-sdk-version", "23",
         "--target-sdk-version", "35",
         "--version-code", VERSION_CODE,
         "--version-name", VERSION_NAME,
         "--auto-add-overlay",
         "--output-text-symbols", os.path.join(BUILD, "symbols.txt"),
         "-o", base_apk, compiled[0]]
        + [arg for zip_path in compiled[1:] for arg in ("-R", zip_path)])

    # 5b) Library R classes from final symbol ids (what AGP generates).
    # CRITICAL (v3.0.2 launch crash, second cause): styleable int[]
    # arrays must be generated too. Omitting them left every library
    # R$styleable without its arrays, so AppCompat/Material inflation
    # died with NoSuchFieldError on the first screen.
    symbols = {}
    array_symbols = {}
    for line in open(os.path.join(BUILD, "symbols.txt")):
        parts = line.split()
        if len(parts) == 4 and parts[0] == "int":
            symbols[(parts[1], parts[2])] = parts[3]
        elif len(parts) >= 4 and parts[0] == "int[]":
            array_symbols[(parts[1], parts[2])] = " ".join(parts[3:])
    styleable_arrays_emitted = 0
    styleable_arrays_missing = []
    for g, a, dest in aar_dirs:
        rtxt = os.path.join(dest, "R.txt")
        manifest = os.path.join(dest, "AndroidManifest.xml")
        if not os.path.exists(rtxt) or not os.path.exists(manifest):
            continue
        try:
            package = ET.parse(manifest).getroot().get("package")
        except ET.ParseError:
            continue
        if not package or package == "com.hayyan.manuda":
            continue
        by_type = {}
        for line in open(rtxt):
            parts = line.split()
            if len(parts) >= 4 and parts[0] == "int":
                value = symbols.get((parts[1], parts[2]))
                if value:
                    by_type.setdefault(parts[1], []).append((parts[2], value, False))
            elif len(parts) >= 4 and parts[0] == "int[]":
                value = array_symbols.get((parts[1], parts[2]))
                if value:
                    by_type.setdefault(parts[1], []).append((parts[2], value, True))
                    styleable_arrays_emitted += 1
                else:
                    styleable_arrays_missing.append(f"{package}.R.{parts[1]}.{parts[2]}")
        if not by_type:
            continue
        out_dir = os.path.join(gen_dir, *package.split("."))
        os.makedirs(out_dir, exist_ok=True)
        lines = [f"package {package};", "public final class R {"]
        for rtype, entries in sorted(by_type.items()):
            lines.append(f"  public static final class {rtype} {{")
            for name, value, is_array in entries:
                if is_array:
                    lines.append(f"    public static final int[] {name} = {value};")
                else:
                    lines.append(f"    public static final int {name} = {value};")
            lines.append("  }")
        lines.append("}")
        open(os.path.join(out_dir, "R.java"), "w").write("\n".join(lines))

    if styleable_arrays_missing:
        raise SystemExit(f"styleable arrays missing from symbols: {styleable_arrays_missing[:10]}")
    print(f"styleable guard ok: {styleable_arrays_emitted} library int[] arrays generated")

    # 6) BuildConfig.java (same fields as Gradle build)
    bc_dir = os.path.join(gen_dir, "com/hayyan/manuda")
    os.makedirs(bc_dir, exist_ok=True)
    open(os.path.join(bc_dir, "BuildConfig.java"), "w").write(f'''package com.hayyan.manuda;
public final class BuildConfig {{
    public static final boolean DEBUG = {str(not RELEASE).lower()};
    public static final String APPLICATION_ID = "com.hayyan.manuda";
    public static final String BUILD_TYPE = "{'release' if RELEASE else 'debug'}";
    public static final int VERSION_CODE = {VERSION_CODE};
    public static final String VERSION_NAME = "{VERSION_NAME}";
    public static final String API_BASE_URL = "https://manu-da-game.onrender.com";
}}
''')

    # 7) Compile Java sources
    sources = []
    for base in (os.path.join(ANDROID, "app/src/main/java"), gen_dir):
        for dirpath, _, files in os.walk(base):
            for f in files:
                if f.endswith(".java"):
                    sources.append(os.path.join(dirpath, f))
    classes_dir = os.path.join(BUILD, "classes")
    os.makedirs(classes_dir)
    classpath = ":".join([os.path.join(SDK, "platforms/android-35/android.jar")] + jars)
    run([os.path.join(JAVA_HOME, "bin/javac"),
         "-encoding", "UTF-8", "-source", "17", "-target", "17",
         "-cp", classpath, "-d", classes_dir] + sources)

    # 7b) Every class Android instantiates BY NAME must keep its name:
    # manifest components, <application> attribute classes
    # (appComponentFactory!), custom views in layouts, and the widget
    # classes AppCompat/Material inflaters substitute by hardcoded
    # name. v3.0.2 kept only manifest components: R8 renamed
    # androidx.core.app.CoreComponentFactory and every layout view
    # (RecyclerView, MaterialButton, AppCompatTextView...), so the
    # app exited instantly after the splash screen on a real phone
    # while every name-based guard we had still passed.
    layout_views = set()
    for res in res_dirs:
        for dirpath, _, files in os.walk(res):
            if not os.path.basename(dirpath).startswith("layout"):
                continue
            for f in files:
                if not f.endswith(".xml"):
                    continue
                text = open(os.path.join(dirpath, f), errors="ignore").read()
                for name in re.findall(r"<([a-z][\w]*(?:\.[\w]+)+)[\s>/]", text):
                    if not name.startswith("android."):
                        layout_views.add(name)
                for name in re.findall(r'class="([\w.]+)"', text):
                    if "." in name:
                        layout_views.add(name)
    app_attr_classes = set()
    for attr, value in application.attrib.items():
        value = value.strip()
        if value.startswith("."):
            value = "com.hayyan.manuda" + value
        if re.fullmatch(r"[a-z][\w]*(\.[\w]+)+", value):
            app_attr_classes.add(value)
    inflater_widgets = {
        "androidx.appcompat.widget.AppCompatButton",
        "androidx.appcompat.widget.AppCompatTextView",
        "androidx.appcompat.widget.AppCompatEditText",
        "androidx.appcompat.widget.AppCompatImageView",
        "androidx.appcompat.widget.AppCompatCheckBox",
        "androidx.appcompat.widget.AppCompatRadioButton",
        "androidx.appcompat.widget.AppCompatSpinner",
        "androidx.appcompat.widget.AppCompatSeekBar",
        "androidx.appcompat.widget.AppCompatRatingBar",
        "androidx.appcompat.widget.AppCompatToggleButton",
        "androidx.appcompat.widget.AppCompatAutoCompleteTextView",
        "androidx.appcompat.widget.AppCompatMultiAutoCompleteTextView",
        "androidx.appcompat.widget.AppCompatCheckedTextView",
        "com.google.android.material.button.MaterialButton",
        "com.google.android.material.textview.MaterialTextView",
        "com.google.android.material.checkbox.MaterialCheckBox",
        "com.google.android.material.radiobutton.MaterialRadioButton",
        "com.google.android.material.materialswitch.MaterialSwitch",
    }
    reflective_names = layout_views | app_attr_classes | inflater_widgets
    print(f"reflective-name guard set: {len(layout_views)} layout views, "
          f"{len(app_attr_classes)} application classes")

    # 8) Dex: R8 shrink+obfuscate for release, d8 for debug
    dex_dir = os.path.join(BUILD, "dex")
    os.makedirs(dex_dir)
    class_jar = os.path.join(BUILD, "app-classes.jar")
    with zipfile.ZipFile(class_jar, "w", zipfile.ZIP_DEFLATED) as z:
        for dirpath, _, files in os.walk(classes_dir):
            for f in files:
                full = os.path.join(dirpath, f)
                z.write(full, os.path.relpath(full, classes_dir))
    if RELEASE:
        keep = os.path.join(BUILD, "keep-rules.pro")
        rules = [open(os.path.join(ANDROID, "proguard-rules.pro")).read()]
        # Consumer rules shipped inside AARs
        for g, a, dest in aar_dirs:
            for name in ("proguard.txt", "consumer-rules.pro"):
                path = os.path.join(dest, name)
                if os.path.exists(path):
                    rules.append(open(path, errors="ignore").read())
        # CRITICAL: AGP generates keep rules for every manifest component;
        # this manual build must do the same. v3.0.0 kept only the three
        # activities, so R8 obfuscated/removed the library providers
        # (androidx.startup.InitializationProvider, StartAppInitProvider)
        # and Android crashed instantiating them before the first screen.
        component_keeps = []
        for tag in ("activity", "service", "provider", "receiver"):
            for el in application.findall(tag):
                name = el.get(f"{{{NS}}}name") or ""
                if name.startswith("."):
                    name = "com.hayyan.manuda" + name
                if "." in name:
                    component_keeps.append(f"-keep class {name} {{ *; }}")
                for meta in el.findall("meta-data"):
                    mname = meta.get(f"{{{NS}}}name") or ""
                    if mname.count(".") >= 2 and " " not in mname:
                        component_keeps.append(f"-keep class {mname} {{ *; }}")
        for name in sorted(reflective_names):
            component_keeps.append(f"-keep class {name} {{ *; }}")
        rules.append("\n".join(sorted(set(component_keeps))))
        rules.append("""
-keep class com.hayyan.manuda.ui.MainActivity { *; }
-keep class com.hayyan.manuda.ui.AdminActivity { *; }
-keep class com.hayyan.manuda.ui.AboutActivity { *; }
-keep class com.hayyan.manuda.ui.CrashActivity { *; }
-keep class com.hayyan.manuda.ManuDaApplication { *; }
-keep class androidx.core.app.CoreComponentFactory { *; }
-keep class * extends android.view.View {
    <init>(android.content.Context, android.util.AttributeSet);
    <init>(android.content.Context, android.util.AttributeSet, int);
}
-keep class * extends androidx.lifecycle.ViewModel { <init>(); }
-keep class androidx.startup.InitializationProvider { *; }
-keep class androidx.emoji2.text.EmojiCompatInitializer { *; }
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn javax.annotation.**
-dontwarn org.checkerframework.**
-dontwarn com.google.errorprone.annotations.**
-dontwarn org.codehaus.mojo.animal_sniffer.**
-dontwarn java.lang.invoke.StringConcatFactory
""")
        open(keep, "w").write("\n".join(rules))
        cmd = [os.path.join(JAVA_HOME, "bin/java"), "-Xmx2g", "-cp",
               os.path.join(SDK, "cmdline-tools/latest/lib/r8.jar"),
               "com.android.tools.r8.R8",
               "--release", "--min-api", "23",
               "--lib", os.path.join(SDK, "platforms/android-35/android.jar"),
               "--pg-conf", keep,
               "--output", dex_dir, class_jar] + jars
        run(cmd)
    else:
        run([os.path.join(BT, "d8"), "--min-api", "23",
             "--lib", os.path.join(SDK, "platforms/android-35/android.jar"),
             "--output", dex_dir, class_jar] + jars)

    # 9) Package: base.apk + dex + native libs from AARs
    unsigned = os.path.join(BUILD, "unsigned.apk")
    shutil.copy(base_apk, unsigned)
    with zipfile.ZipFile(unsigned, "a", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(os.listdir(dex_dir)):
            if f.endswith(".dex"):
                z.write(os.path.join(dex_dir, f), f)
        for g, a, dest in aar_dirs:
            jni = os.path.join(dest, "jni")
            if os.path.isdir(jni):
                for dirpath, _, files in os.walk(jni):
                    for f in files:
                        full = os.path.join(dirpath, f)
                        rel = "lib/" + os.path.relpath(full, jni)
                        if rel not in z.namelist():
                            z.write(full, rel)
    # 9b) Launch-crash guard: every manifest component class must exist
    # in the dex under its manifest name (providers instantiate before
    # the first screen; a missing one is an instant exit on open).
    dex_bytes = b""
    for f in sorted(os.listdir(dex_dir)):
        if f.endswith(".dex"):
            dex_bytes += open(os.path.join(dex_dir, f), "rb").read()
    missing = []
    for tag in ("activity", "service", "provider", "receiver"):
        for el in application.findall(tag):
            name = el.get(f"{{{NS}}}name") or ""
            if name.startswith("."):
                name = "com.hayyan.manuda" + name
            if "." in name:
                descriptor = ("L" + name.replace(".", "/") + ";").encode()
                if descriptor not in dex_bytes:
                    missing.append(name)
    for name in sorted(reflective_names):
        descriptor = ("L" + name.replace(".", "/") + ";").encode()
        if descriptor not in dex_bytes:
            missing.append(name)
    if missing:
        raise SystemExit(f"manifest components missing from dex: {missing}")
    print("launch guard ok: all manifest components present in dex")
    print(f"reflective-name guard ok: {len(reflective_names)} name-instantiated "
          "classes present in dex under their real names")

    aligned = os.path.join(BUILD, "aligned.apk")
    run([os.path.join(BT, "zipalign"), "-f", "-p", "4", unsigned, aligned])

    # 10) Sign with the fixed keystore (env from signing.env, never printed)
    signing = {}
    for line in open(os.path.expanduser("~/workspace/manu-da-game-signing/signing.env")):
        line = line.strip()
        if line and "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            signing[k.strip()] = v.strip().strip('"').strip("'")
    out_name = f"manu-da-v{VERSION_NAME}.apk" if RELEASE else f"manu-da-v{VERSION_NAME}-debug.apk"
    out_apk = os.path.join(ROOT, out_name)
    run([os.path.join(BT, "apksigner"), "sign",
         "--ks", signing["MANUDA_KEYSTORE"],
         "--ks-pass", "env:MANUDA_KS_PASS",
         "--key-pass", "env:MANUDA_KEY_PASS",
         "--ks-key-alias", signing.get("MANUDA_KEY_ALIAS", "manuda"),
         "--out", out_apk, aligned],
        env=dict(os.environ,
                 MANUDA_KS_PASS=signing["MANUDA_KEYSTORE_PASSWORD"],
                 MANUDA_KEY_PASS=signing["MANUDA_KEY_PASSWORD"],
                 JAVA_HOME=JAVA_HOME, PATH=JAVA_HOME + "/bin:" + os.environ["PATH"]))
    run([os.path.join(BT, "apksigner"), "verify", "--verbose", "--print-certs", out_apk])
    import hashlib
    digest = hashlib.sha256(open(out_apk, "rb").read()).hexdigest()
    open(out_apk + ".sha256", "w").write(f"{digest}  {out_name}\n")
    print("APK", out_apk, os.path.getsize(out_apk), "sha256", digest)

if __name__ == "__main__":
    main()
