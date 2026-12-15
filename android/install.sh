#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
adb="${ANDROID_HOME:-$HOME/.local/share/food-android}/platform-tools/adb"
[[ -x "$adb" ]] || adb=adb
"$adb" -d install -r dist/onebite.apk
"$adb" -d shell am start -W -n com.cao772.onebite/.MainActivity
