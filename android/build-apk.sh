#!/usr/bin/env bash
# Build «منو ده؟» release APK with Gradle (AppBrain SDK needs
# resource/manifest merging).
#
# Required env:
#   JAVA_HOME, ANDROID_HOME (platforms/android-35, build-tools/35.0.0)
#   MANUDA_KEYSTORE, MANUDA_KEYSTORE_PASSWORD, MANUDA_KEY_PASSWORD
#   MANUDA_KEY_ALIAS (default: manuda)
#   GRADLE_BIN (default: gradle on PATH, else ~/workspace/apk-tools/gradle-8.9)
# AppBrain has no ad IDs in the app: link the published Google Play
# app to the AppBrain account from the AppBrain dashboard.
# Run bundle-assets.py first for the full bundled-assets build.
# Output: ../manu-da-v3.0.1.apk + .sha256
set -euo pipefail
cd "$(dirname "$0")"

JAVA_HOME="${JAVA_HOME:-$HOME/workspace/apk-tools/jdk-21.0.13.1+2}"
ANDROID_HOME="${ANDROID_HOME:-$HOME/workspace/apk-tools/android-sdk}"
export JAVA_HOME ANDROID_HOME
export PATH="$JAVA_HOME/bin:$PATH"
BT="$ANDROID_HOME/build-tools/35.0.0"
VERSION_NAME="3.0.1"
OUT="../manu-da-v${VERSION_NAME}.apk"

GRADLE_BIN="${GRADLE_BIN:-}"
if [ -z "$GRADLE_BIN" ]; then
  if command -v gradle >/dev/null 2>&1; then
    GRADLE_BIN="gradle"
  else
    GRADLE_BIN="$HOME/workspace/apk-tools/gradle-8.9/bin/gradle"
  fi
fi

: "${MANUDA_KEYSTORE:?set MANUDA_KEYSTORE}"
: "${MANUDA_KEYSTORE_PASSWORD:?set MANUDA_KEYSTORE_PASSWORD}"
: "${MANUDA_KEY_PASSWORD:?set MANUDA_KEY_PASSWORD}"

python3 generate-icons.py
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > local.properties

"$GRADLE_BIN" --no-daemon assembleRelease

cp app/build/outputs/apk/release/app-release.apk "$OUT"
"$BT/apksigner" verify --verbose --print-certs "$OUT"
"$BT/aapt2" dump badging "$OUT" | head -8
"$BT/aapt2" dump permissions "$OUT"
ls -lh "$OUT"
sha256sum "$OUT" | tee "$OUT.sha256"
