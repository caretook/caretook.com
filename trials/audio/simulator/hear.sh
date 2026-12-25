#!/bin/bash
# Hears sound files in an iOS 26 simulator: hear.sh <simulator id> <spec.json> <out.json>. See Hear.swift.
# With "made" for the spec, the trial's machine-spoken English clips are heard, untaught and with the names as hints.
# Boots the simulator and shuts it after. Out holds the heard text: keep a real voice's out of the repository.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
app="$here/../AudioTrial"
device="$1" spec="$2" out="$3"
work="$(mktemp -d)"
trap 'xcrun simctl shutdown "$device" 2>/dev/null || true; rm -r "$work"' EXIT
if [ "$spec" = made ]; then
  spec="$work/made.json"
  cat > "$spec" <<JSON
{"script": "$app/script.json",
 "clips": [{"id": "english-1", "path": "$app/clips/english-1.aiff"}, {"id": "english-2", "path": "$app/clips/english-2.aiff"}],
 "tries": [{"id": "plain", "route": "longBuffers", "plain": true}, {"id": "hints", "route": "longBuffers"}]}
JSON
fi
sed 's/^@main//' "$app/AudioTrialApp.swift" > "$work/App.swift"
others=()
for file in "$app"/*.swift; do [ "$(basename "$file")" = AudioTrialApp.swift ] || others+=("$file"); done
xcrun --sdk iphonesimulator swiftc -suppress-warnings -parse-as-library -swift-version 5 \
  -target arm64-apple-ios26.0-simulator "$here/Hear.swift" "$work/App.swift" "${others[@]}" -o "$work/hear"
xcrun simctl boot "$device" 2>/dev/null || true
xcrun simctl bootstatus "$device" -b > /dev/null
xcrun simctl spawn "$device" "$work/hear" "$spec" "$out"
