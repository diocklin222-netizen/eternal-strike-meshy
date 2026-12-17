#!/usr/bin/env bash
# Gera android/nao-seguidores.apk a partir de ../public/nao-seguidores.html
# Requisitos (Ubuntu/Debian): apt install aapt apksigner zipalign libandroid-23-java dalvik-exchange default-jdk-headless
set -euo pipefail
cd "$(dirname "$0")"
ANDROID_JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
B=build; rm -rf "$B"; mkdir -p "$B/classes" "$B/assets" "$B/gen"

cp ../public/nao-seguidores.html "$B/assets/index.html"

# 1) recursos + manifest (min Android 5.0, target 14)
aapt package -f -M AndroidManifest.xml -S res -A "$B/assets" -I "$ANDROID_JAR" \
     --min-sdk-version 21 --target-sdk-version 34 --version-code 5 --version-name 1.4 \
     -J "$B/gen" -F "$B/unsigned.apk"

# 2) Java -> .class -> classes.dex
javac -nowarn --release 8 -cp "$ANDROID_JAR" -d "$B/classes" $(find src "$B/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version=21 --output="$B/classes.dex" "$B/classes" 2>&1 | grep -v '^$' || true
( cd "$B" && aapt add -f unsigned.apk classes.dex >/dev/null )

# 3) alinhar + assinar (v1+v2+v3). Chave de debug: serve para instalar/atualizar fora da Play Store.
[ -f debug.keystore ] || keytool -genkeypair -keystore debug.keystore -storepass android -keypass android \
     -alias app -keyalg RSA -keysize 2048 -validity 36500 -dname "CN=Nao Seguidores" >/dev/null 2>&1
zipalign -f -p 4 "$B/unsigned.apk" "$B/aligned.apk"
apksigner sign --ks debug.keystore --ks-pass pass:android --key-pass pass:android --ks-key-alias app \
     --out nao-seguidores.apk "$B/aligned.apk"
apksigner verify --verbose nao-seguidores.apk | head -6
ls -l nao-seguidores.apk
