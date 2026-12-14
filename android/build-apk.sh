#!/usr/bin/env bash
# Build «منو ده؟» release APK without Gradle:
# aapt2 -> javac -> R8 (shrink/obfuscate) -> zipalign -> apksigner (fixed keystore).
#
# Required env:
#   JAVA_HOME, ANDROID_HOME (with build-tools/35.0.0 and platforms/android-35)
#   MANUDA_KEYSTORE, MANUDA_KEYSTORE_PASSWORD, MANUDA_KEY_PASSWORD
#   MANUDA_KEY_ALIAS (default: manuda)
# Output: ../manu-da-v2.0.0.apk (full bundled-assets build; run bundle-assets.py first)
set -euo pipefail
cd "$(dirname "$0")"

JAVA_HOME="${JAVA_HOME:-$HOME/workspace/apk-tools/jdk-21.0.13.1+2}"
ANDROID_HOME="${ANDROID_HOME:-$HOME/workspace/apk-tools/android-sdk}"
export PATH="$JAVA_HOME/bin:$PATH"
BT="$ANDROID_HOME/build-tools/35.0.0"
ANDROID_JAR="$ANDROID_HOME/platforms/android-35/android.jar"
VERSION_CODE=2
VERSION_NAME="2.0.0"
MIN_SDK=21
TARGET_SDK=35
OUT="../manu-da-v${VERSION_NAME}.apk"
BUILD="build/manual"
rm -rf "$BUILD"
mkdir -p "$BUILD/compiled" "$BUILD/classes" "$BUILD/dex"

python3 generate-icons.py

"$BT/aapt2" compile --dir app/src/main/res -o "$BUILD/compiled/res.zip"
"$BT/aapt2" link \
  -o "$BUILD/unsigned.apk" \
  -I "$ANDROID_JAR" \
  --manifest app/src/main/AndroidManifest.xml \
  -A app/src/main/assets \
  --java "$BUILD/gen" \
  --min-sdk-version "$MIN_SDK" \
  --target-sdk-version "$TARGET_SDK" \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  "$BUILD/compiled/res.zip"

find app/src/main/java "$BUILD/gen" -name '*.java' > "$BUILD/sources.txt"
"$JAVA_HOME/bin/javac" -encoding UTF-8 -source 8 -target 8 \
  -bootclasspath "$ANDROID_JAR" \
  -d "$BUILD/classes" @"$BUILD/sources.txt"

# R8 release: shrink + obfuscate, keep the launcher activity
(cd "$BUILD/classes" && "$JAVA_HOME/bin/jar" cf ../classes.jar .)
"$JAVA_HOME/bin/java" -cp "$BT/lib/d8.jar" com.android.tools.r8.R8 \
  --release \
  --lib "$ANDROID_JAR" \
  --pg-conf proguard-rules.pro \
  --min-api "$MIN_SDK" \
  --output "$BUILD/dex" \
  "$BUILD/classes.jar"

cd "$BUILD/dex" && zip -q ../unsigned.apk classes.dex && cd - >/dev/null

"$BT/zipalign" -f -p 4 "$BUILD/unsigned.apk" "$BUILD/aligned.apk"

: "${MANUDA_KEYSTORE:?set MANUDA_KEYSTORE}"
: "${MANUDA_KEYSTORE_PASSWORD:?set MANUDA_KEYSTORE_PASSWORD}"
: "${MANUDA_KEY_PASSWORD:?set MANUDA_KEY_PASSWORD}"
"$BT/apksigner" sign \
  --ks "$MANUDA_KEYSTORE" \
  --ks-pass "pass:$MANUDA_KEYSTORE_PASSWORD" \
  --ks-key-alias "${MANUDA_KEY_ALIAS:-manuda}" \
  --key-pass "pass:$MANUDA_KEY_PASSWORD" \
  --out "$OUT" \
  "$BUILD/aligned.apk"

"$BT/apksigner" verify --verbose --print-certs "$OUT"
"$BT/aapt2" dump badging "$OUT" | head -8
ls -lh "$OUT"
sha256sum "$OUT"
