#!/bin/bash
# Checks the counting and the cutting on the Mac, then writes the visit to read aloud (visit.md) and,
# for the half-hour run, the visit in the Mac's voice (visit.aiff). Both are git-ignored.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT

swiftc -o "$out/checks" "$here/checks/main.swift" \
  "$here/AudioTrial/Script.swift" "$here/AudioTrial/NameCount.swift" "$here/AudioTrial/Mend.swift" "$here/AudioTrial/Pieces.swift"
"$out/checks" "$here"
"$out/checks" "$here" --visit > "$here/visit.md"
"$out/checks" "$here" --speech > "$out/speech.txt"
say -v Samantha -f "$out/speech.txt" -o "$here/visit.aiff" 2> /dev/null || say -f "$out/speech.txt" -o "$here/visit.aiff"
echo "Loop it beside the phone: while :; do afplay $here/visit.aiff; done"
