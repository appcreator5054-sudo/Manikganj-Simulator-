#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
DIST_DIR="$ROOT_DIR/dist"
OUT_APK="${APK_OUTPUT_PATH:-$ROOT_DIR/build/ManikganjSimulator-debug.apk}"
WORK_DIR="${ANDROID_BUILD_WORK_DIR:-/tmp/android-build}"

# Resolve JAVA_HOME dynamically (supports GitHub Actions setup-java, system JDK, or local toolchain)
if [ -z "${JAVA_HOME:-}" ]; then
  if command -v javac >/dev/null 2>&1; then
    JAVA_HOME="$(dirname "$(dirname "$(command -v javac)")")"
  elif [ -d "/tmp/android-toolchain/jdk17" ]; then
    JAVA_HOME="/tmp/android-toolchain/jdk17"
  else
    echo "ERROR: JAVA_HOME not found. Install JDK 17 or set JAVA_HOME." >&2
    exit 1
  fi
fi

# Resolve ANDROID_SDK_ROOT dynamically (supports GitHub Actions pre-installed SDK or local toolchain)
if [ -z "${ANDROID_SDK_ROOT:-}" ]; then
  if [ -n "${ANDROID_HOME:-}" ] && [ -d "$ANDROID_HOME" ]; then
    ANDROID_SDK_ROOT="$ANDROID_HOME"
  elif [ -d "/usr/local/lib/android/sdk" ]; then
    ANDROID_SDK_ROOT="/usr/local/lib/android/sdk"
  elif [ -d "/tmp/android-toolchain/sdk" ]; then
    ANDROID_SDK_ROOT="/tmp/android-toolchain/sdk"
  else
    echo "ERROR: ANDROID_SDK_ROOT not found. Install Android SDK or set ANDROID_SDK_ROOT." >&2
    exit 1
  fi
fi

# Pick build-tools 34.x if available, otherwise latest installed build-tools >= 34 (or newest available)
if [ -n "${ANDROID_BUILD_TOOLS_VERSION:-}" ] && [ -d "$ANDROID_SDK_ROOT/build-tools/$ANDROID_BUILD_TOOLS_VERSION" ]; then
  BUILD_TOOLS="$ANDROID_SDK_ROOT/build-tools/$ANDROID_BUILD_TOOLS_VERSION"
elif [ -d "$ANDROID_SDK_ROOT/build-tools/34.0.0" ]; then
  BUILD_TOOLS="$ANDROID_SDK_ROOT/build-tools/34.0.0"
else
  LATEST_BT="$(ls -1 "$ANDROID_SDK_ROOT/build-tools" 2>/dev/null | sort -V | tail -n 1 || true)"
  if [ -z "$LATEST_BT" ]; then
    echo "ERROR: No Android build-tools found under $ANDROID_SDK_ROOT/build-tools" >&2
    exit 1
  fi
  BUILD_TOOLS="$ANDROID_SDK_ROOT/build-tools/$LATEST_BT"
fi

ANDROID_JAR="$ANDROID_SDK_ROOT/platforms/android-34/android.jar"
if [ ! -f "$ANDROID_JAR" ]; then
  LATEST_PLATFORM="$(ls -1 "$ANDROID_SDK_ROOT/platforms" 2>/dev/null | sort -V | tail -n 1 || true)"
  if [ -n "$LATEST_PLATFORM" ] && [ -f "$ANDROID_SDK_ROOT/platforms/$LATEST_PLATFORM/android.jar" ]; then
    ANDROID_JAR="$ANDROID_SDK_ROOT/platforms/$LATEST_PLATFORM/android.jar"
  else
    echo "ERROR: android.jar not found under $ANDROID_SDK_ROOT/platforms (expected android-34)." >&2
    exit 1
  fi
fi

export PATH="$JAVA_HOME/bin:$BUILD_TOOLS:$PATH"

if [ ! -f "$DIST_DIR/index.html" ]; then
  echo "ERROR: dist/index.html not found. Run npm run build first." >&2
  exit 1
fi

echo "Using JAVA_HOME=$JAVA_HOME"
echo "Using ANDROID_SDK_ROOT=$ANDROID_SDK_ROOT"
echo "Using BUILD_TOOLS=$BUILD_TOOLS"
echo "Using ANDROID_JAR=$ANDROID_JAR"
echo "Output APK=$OUT_APK"

rm -rf "$WORK_DIR"
mkdir -p "$WORK_DIR/res" "$WORK_DIR/gen" "$WORK_DIR/obj" "$WORK_DIR/dex" "$WORK_DIR/assets/www" "$(dirname "$OUT_APK")"

# Copy Android resources and populate mipmap launcher icons from existing PWA icons
cp -r "$ANDROID_DIR/res/"* "$WORK_DIR/res/"
mkdir -p "$WORK_DIR/res/mipmap-xhdpi" "$WORK_DIR/res/mipmap-xxhdpi" "$WORK_DIR/res/mipmap-xxxhdpi"
cp "$ROOT_DIR/public/pwa-192x192.png" "$WORK_DIR/res/mipmap-xhdpi/ic_launcher.png"
cp "$ROOT_DIR/public/pwa-192x192.png" "$WORK_DIR/res/mipmap-xhdpi/ic_launcher_round.png"
cp "$ROOT_DIR/public/pwa-192x192.png" "$WORK_DIR/res/mipmap-xxhdpi/ic_launcher.png"
cp "$ROOT_DIR/public/pwa-192x192.png" "$WORK_DIR/res/mipmap-xxhdpi/ic_launcher_round.png"
cp "$ROOT_DIR/public/pwa-512x512.png" "$WORK_DIR/res/mipmap-xxxhdpi/ic_launcher.png"
cp "$ROOT_DIR/public/pwa-512x512.png" "$WORK_DIR/res/mipmap-xxxhdpi/ic_launcher_round.png"

# Copy built web dist assets into assets/www (keeping GLB truck, .webp trees & audio intact!)
cp -r "$DIST_DIR/"* "$WORK_DIR/assets/www/"
rm -rf "$WORK_DIR/assets/www/downloads" "$WORK_DIR/assets/www/sw.js" "$WORK_DIR/assets/www/workbox-"*.js "$WORK_DIR/assets/www/assets/aistudio"

# 1. Compile Android resources with aapt2
"$BUILD_TOOLS/aapt2" compile --dir "$WORK_DIR/res" -o "$WORK_DIR/compiled-res.zip"

# 2. Link resources + manifest + assets -> base unsigned APK and R.java
"$BUILD_TOOLS/aapt2" link \
  -o "$WORK_DIR/base-unsigned.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  --java "$WORK_DIR/gen" \
  -A "$WORK_DIR/assets" \
  "$WORK_DIR/compiled-res.zip"

# 3. Compile Java sources targeting Java 8 bytecode for D8
javac --release 8 -cp "$ANDROID_JAR" -d "$WORK_DIR/obj" \
  "$WORK_DIR/gen/com/manikganj/simulator/R.java" \
  "$ANDROID_DIR/src/com/manikganj/simulator/MainActivity.java"

# 4. Dex compiled classes with d8
find "$WORK_DIR/obj" -name '*.class' > "$WORK_DIR/classes.list"
"$BUILD_TOOLS/d8" --lib "$ANDROID_JAR" --min-api 24 --output "$WORK_DIR/dex" $(cat "$WORK_DIR/classes.list")

# 5. Add classes.dex to APK (using python3 zipfile so external zip binary is not required)
python3 - <<PY
import zipfile
with zipfile.ZipFile("$WORK_DIR/base-unsigned.apk", "a", compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write("$WORK_DIR/dex/classes.dex", "classes.dex")
PY

# 6. Align APK on 4-byte boundary (required for Android 11+)
"$BUILD_TOOLS/zipalign" -p -f 4 "$WORK_DIR/base-unsigned.apk" "$WORK_DIR/aligned.apk"

# 7. Sign with provided release keystore env vars (from GitHub Secrets) OR standard Android debug keystore
if [ -n "${KEYSTORE_PATH:-}" ] && [ -f "${KEYSTORE_PATH:-}" ] && [ -n "${KEYSTORE_PASS:-}" ] && [ -n "${KEY_ALIAS:-}" ] && [ -n "${KEY_PASS:-}" ]; then
  echo "Signing mode: RELEASE (using provided keystore secret)"
  SIGN_KS="$KEYSTORE_PATH"
  SIGN_KS_PASS="$KEYSTORE_PASS"
  SIGN_KEY_ALIAS="$KEY_ALIAS"
  SIGN_KEY_PASS="$KEY_PASS"
else
  echo "Signing mode: DEBUG (no release keystore secrets provided; using ephemeral Android debug keystore)"
  SIGN_KS="$WORK_DIR/debug.keystore"
  SIGN_KS_PASS="android"
  SIGN_KEY_ALIAS="androiddebugkey"
  SIGN_KEY_PASS="android"
  keytool -genkeypair -noprompt \
    -keystore "$SIGN_KS" \
    -storepass "$SIGN_KS_PASS" \
    -keypass "$SIGN_KEY_PASS" \
    -alias "$SIGN_KEY_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=Android Debug,O=Android,C=US"
fi

"$BUILD_TOOLS/apksigner" sign \
  --ks "$SIGN_KS" \
  --ks-pass "pass:$SIGN_KS_PASS" \
  --key-pass "pass:$SIGN_KEY_PASS" \
  --ks-key-alias "$SIGN_KEY_ALIAS" \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$OUT_APK" \
  "$WORK_DIR/aligned.apk"

# 8. Verify APK signature
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$OUT_APK"
ls -lh "$OUT_APK"
