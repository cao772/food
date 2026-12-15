#!/bin/bash
# Mac/Linux, Android SDK 35, JDK 17+. Build into a temporary directory and sign locally.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
export ANDROID_HOME="${ANDROID_HOME:-$HOME/.local/share/food-android}"
if [[ -z "${JAVA_HOME:-}" && -x /Applications/PyCharm.app/Contents/jbr/Contents/Home/bin/javac ]]; then
  export JAVA_HOME=/Applications/PyCharm.app/Contents/jbr/Contents/Home
fi
export PATH="${JAVA_HOME:+$JAVA_HOME/bin:}$ANDROID_HOME/build-tools/35.0.0:$PATH"
jar="$ANDROID_HOME/platforms/android-35/android.jar"
[[ -r "$jar" ]] || { echo '请安装 Android SDK Platform 35 和 Build Tools 35.0.0 并设置 ANDROID_HOME'; exit 1; }
build="$(mktemp -d)"
trap 'rm -rf "$build"' EXIT
mkdir -p "$build"/{classes,assets,res/drawable-nodpi} dist
cp -R android/res/. "$build/res/"
node automation/audit.js
node preview/build.js "$build/assets/index.html" --android
javac -encoding UTF-8 --release 8 -classpath "$jar" -d "$build/classes" android/src/*.java
d8 --lib "$jar" --min-api 28 --output "$build" "$build"/classes/com/cao772/onebite/*.class
aapt2 compile --no-crunch --dir "$build/res" -o "$build/resources.zip"
aapt2 link -I "$jar" --manifest android/AndroidManifest.xml -A "$build/assets" -o "$build/base.apk" "$build/resources.zip"
(cd "$build" && zip -q base.apk classes.dex)
zipalign -f 4 "$build/base.apk" "$build/aligned.apk"
keys="${ONEBITE_KEYS:-$HOME/.local/share/onebite-signing}"
mkdir -p "$keys"
if [[ ! -f "$keys/debug.p12" ]]; then
  openssl rand -hex 32 > "$keys/debug.password"
  keytool -genkeypair -keystore "$keys/debug.p12" -storetype PKCS12 -storepass:file "$keys/debug.password" \
    -keyalg RSA -keysize 3072 -validity 10000 -alias onebite -dname 'CN=One Bite Local Test'
fi
apksigner sign --ks "$keys/debug.p12" --ks-pass "file:$keys/debug.password" --v4-signing-enabled false \
  --out "$build/onebite.apk" "$build/aligned.apk"
apksigner verify --verbose "$build/onebite.apk"
node android/verify.js "$build/onebite.apk"
mv "$build/onebite.apk" dist/onebite.apk
echo 'APK 已生成 dist/onebite.apk'
