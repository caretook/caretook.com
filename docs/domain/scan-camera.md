# The live scan's camera

The iPhone's scanner, its light and its picture, for every live scan (`ScanScreen`, `useScan`, `TextCapture.swift`). Android's camera has no light of ours.

## The light and the scanner

- **A rest doesn't stop the scanner:** `hold` only stops what is sent and puts the light out, and the page dims the picture; `resume` sends what is in view. Starting it again cost seconds of silence.
- **A word, the light, then the scan** (the user, 2026-12-29): each scan (the camera's start, Start over, "Done, scan another") waits for `settleLight`, and reads and times nothing before it answers. `settle` waits for a first word, 1.5 s at most (in full dark none comes), then turns the light on only where the scanner's camera finds it dark (`weigh`; one that can't say gets the light), and answers once the camera has exposed for it. No light to be had: the scan starts without it. Android and `DisplayCamera` have none.
- **The light goes out as the scan ends** (`useScan`'s `over`: its stop, or Done), its button with it. Keep scanning brings it back and clears nothing.
- **Tapped on in mid-scan it starts the scan over,** keeping only a kind picked by hand; tapped off it clears nothing. The same light back by itself (`relight`: after a photo, on a fresh scanner) is no tap and clears nothing. Another camera's light stops the picture.
- **A tap holds until the scanner closes; nothing of it is saved** (the user, 2026-12-29). No tip about glare stands anywhere.
- **A scanner can die without a word,** so one is watched (`watch`): silent for 4 s with things in view, 8 s with none, or with no camera running, it is replaced once; words must come before the next time. Still no camera: the page says it stopped. Never while a photo is taken or the scan rests.
- **A photo by our own camera changes cameras twice;** the scanner's last picture lies still over it (`holdFrame`) and always goes by itself (`PictureHold`, whose check, `scripts/scan-check/checkPictureHold.swift`, is run by hand).
