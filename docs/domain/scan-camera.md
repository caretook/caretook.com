# The live scan's camera

The iPhone's scanner, its light and its picture, for every live scan (`ScanScreen`, `useScan`, `TextCapture.swift`), and Android's light (`TextCapturePlugin.kt`).

## The light and the scanner

- **A rest doesn't stop the scanner:** `hold` only stops what is sent and puts the light out, and the page dims the picture; `resume` sends what is in view. Starting it again cost seconds of silence.
- **A word, the light, then the scan** (the user, 2026-12-29): each scan (the camera's start, Start over, "Done, scan another") waits for `settleLight`, and reads and times nothing before it answers. `settle` waits for a first word, 1.5 s at most (in full dark none comes), then turns the light on only where the scanner's camera finds it dark for half a second on end, by `LightGauge` and the limit the page gives (one that can't say gets the light; its check, `scripts/scan-check/checkLightGauge.swift`, is run by hand), and answers once the camera has exposed for it; then the phone says what is in view, but no reading from before the light (`LitWords`; after a second of light all count, for a label held still), and only that is read. One that is on stays on into the next scan: with it on nobody can tell how dark it is. No light to be had: the scan starts without it. `DisplayCamera` has none.
- **Android's light is the same to the page** (`light`, `settle`, `resume`), weighed on the same scale (`LightGauge.kt`, from what the camera says of each frame once its exposure has settled). A phone whose back camera has no flash shows no button and no setting (`useHasLight`). A rest and a photo of its own let the camera go there, so the light goes out and comes back with it. **Unproven:** the limit on a real phone (B-4980).
- **Android's camera is watched too** (`watch` in the plugin), by its frames, words or none: 8 s without one from the start, 4 s later on, and it is bound afresh, once; still none, the page says it stopped.
- **The light goes out as the scan ends** (`useScan`'s `over`: its stop, or Done), its button with it. Keep scanning brings it back and clears nothing; on the iPhone nothing is sent until it is back (`lightAgain`), and the page reads and times nothing until `resume` answers, so no word read in the dark counts.
- **Tapped on in mid-scan it starts the scan over,** keeping only a kind picked by hand; tapped off it clears nothing. The same light back by itself (`relight`: after a photo, on a fresh scanner) is no tap and clears nothing. Another camera's light stops the picture.
- **How dark it must be is the person's to set** (the user, 2026-12-30): Settings, Display, the last card, on a phone with a light (`ScanLightCard`, `scanLight.ts`): a slider from Never to Always, 3.5 unless set (the user's own, from trying it), kept on the phone, asked at each scan. A try says beside it what the last scan measured (`lastLook`).
- **A tap holds until the scanner closes; nothing of it is saved** (the user, 2026-12-29). No tip about glare stands anywhere.
- **A scanner can die without a word,** so one is watched (`watch`): silent for 4 s with things in view, 8 s with none, or with no camera running, it is replaced once; words must come before the next time. Still no camera: the page says it stopped. Never while a photo is taken or the scan rests.
- **A photo by our own camera changes cameras twice;** the scanner's last picture lies still over it (`holdFrame`) and always goes by itself (`PictureHold`, whose check, `scripts/scan-check/checkPictureHold.swift`, is run by hand).

## The picture

- **Big for the whole scan, small once it is over** (`BIG`, `SMALL`; the user, 2026-12-29), by the light's own `over`: one height from the opening to the end, whatever is found, with fields that don't fit scrolling under it; one slide as it ends, and back on Keep scanning, Start over and "Done, scan another". At once where less motion is asked for; no change in landscape. A short phone keeps the outline's 17rem while it scans, and gives them up once it is over.
- **The phone's camera never moves:** its place (`data-scan-window`) is always the big one, and the lower part, which nothing shows through, slides over it. A camera view that resized would stretch or blink.
- **The outline stands in the middle of what is seen,** under the notch, 43% of the width: larger, a label would stand nearer than an iPhone focuses.
