# Jot's microphone

Jot's own microphone in the phone apps: speak a line, the phone's dictation writes it with the group's names as hints, Jot reads it as typed; in Spanish the words are saved as one plain note. Flags `jotMic` (iPhone) and `jotMicAndroid` (off in production until a phone try passes). The box and parser are [assistant](assistant.md); the app is [native](native.md).

## The listener (`lib/native/dictation.ts`; the iPhone's `ios/App/App/Dictation.swift`)

**The one rule:** with no take in hand, the microphone is off and the session given back. Every take has the page's id: each event carries it, a stop or cancel names it, and both sides drop what isn't the present take's; a page that loads anew ends whatever take the phone held (`test/standInCapture.ts` keeps the same rule for the box's tests).

- **Where:** iOS 26 or later with dictation in the app's language (`canListen(language)`: the plugin's answer; false on the web and an older app). The region is the phone's own when it speaks that language, else the first of `regions` offered (en-US; es-US, es-MX, es-ES). The plugin is registered beside `TextCapture`; everything from Apple's newer speech classes sits behind `@available(iOS 26.0, *)`.
- **A take:** `listen({ names, onPreview, onEnded })` gives a `Take`: `stop` answers `{ text, floor }`, `cancel` drops it. `onEnded`: the phone ended it, at 60 s or (iPhone) as a call took the microphone with the words, or `left` (in the background) with none. It stays awake.
- **Records, then hears:** the sound is buffers in memory, from the first one. While speaking they feed a preview (the progressive short preset); after Stop the microphone stays on 0.6 s (`tail`), then the whole take is heard once by `longDictation` with the names as `contextualStrings`, and dropped. The answer is never the preview's. Hearing has 20 s.
- **No sound is kept or sent:** no file, recorder, network or log in the Swift (`scripts/scan-check/dictationScope.test.mjs` holds it to that); the wrapper logs nothing heard. [data-copies](../../ops/data-copies.md) has the promise.
- **Permissions:** it asks for the microphone only (`NSMicrophoneUsageDescription`, English and Spanish). `NSSpeechRecognitionUsageDescription` is in the plist unasked: the older recognizer's permission, whose alert says speech goes to Apple, isn't needed by the newer classes by Apple's pages. **Unproven on a phone:** a fresh install's first take is the proof; if it fails there, ask for speech before a take.
- **Failures are kinds:** `denied` (the box offers the phone's Settings, `openPhoneSettings`), `unready` (Apple's speech files aren't on the phone: the box says to try again in a minute), `failed`, `unsupported`.
- **A start has an end:** the phone waits 15 s (`readyPatience`) for Apple's speech files, then answers `unready` and leaves the fetch running for the next tap (unproven on a phone: that a second tap joins it). The page gives a start up through `listen`'s `signal` (the box closed, the scan opened): it answers at once and the phone is told, so no microphone opens for a take nobody holds.
- **`floor`:** the level a tenth of the microphone's buffers were under, dBFS, on the raw input, the tail and any wait before speaking included.
- **Checked:** the hearing on made-up clips in a simulator; the microphone only on a phone.
- **Spanish, measured** (1 Jan 2027, iOS 26.3 simulator, made-up lines, two Mac voices, es-US, names as hints): 34 of 46 medicine names right, near a Mac voice's English (16 of 21). es-ES did worse over all (20 of 40 to 30): it is last. No person's voice yet. Apple's files took 34 to 62 s: a first take is `unready`, a later tap works.

## Android's listener (`DictationPlugin.kt`)

The iPhone's calls, events, failure kinds, tail, limits and one rule, but:

- **Where:** Android 13 or later, where the on-phone listener says it has the app's language or can fetch it (`Speech`: the phone's own region, else the iPhone's list, one already there first). Else no button.
- **Only `createOnDeviceSpeechRecognizer`:** the plain one may send sound to Google, and `EXTRA_PREFER_OFFLINE` promises nothing. **Google means to retire it** after Android 17 for a way that may leave the phone: then the user decides (B-5112).
- **The app opens the microphone** and pipes the sound in memory: a pause doesn't end a take (`EXTRA_SEGMENTED_SESSION`), `floor` is measured. One hearing gives preview and answer.
- **A language to be fetched:** the phone asks, over the app (English 62 MB, Spanish 46 MB). After 15 s the take is `unready`; a later tap finds it. Android 13 never says when: asked every 1.5 s (unproven).
- **The phone's own questions pause the app** as leaving does: a take not yet listening waits, else it ends.
- **A call** answered, or ringing as the app is left, ends a take with its words; ringing alone doesn't. It stays awake.
- **A listener made just as the last is let go fails:** the next waits 0.3 s (`Listeners`), the sound kept.

## Android: what the emulator showed

2026-12-31, Android 17's Google Play image, 12 made-up lines in English, the Mac's voice.

1. **Is it there? Seen:** Android System Intelligence, English fetched in 35 s after the phone's own question. A phone using Google's speech app gets no button.
2. **Does it hear? Seen,** through the pipe. Without the tail the last word was cut.
3. **Do the names help? Not seen:** the same with and without, 3 of 12 names right. The box asked about 8 of the other 9.
4. **Who holds the microphone? Only the app,** closed at every end of a take.
5. **What may be said of it?** It hears with the network off: seen.

**Chosen: the app opens the microphone.** Steps 1 to 4 and 6 below are right with a clip for it; 5 wasn't tried.

**Spanish** (1 Jan 2027, 15 made-up lines, two Mac voices, es-US, names as hints): 26 of 30 medicine names right; 3 lines lost their first words, 2 of them not with a second more silence first. Fetched in 26 s: the first tap was `unready`.

## The box (`components/quick-entry/`)

- **The button** (`QuickEntryMicButton`, `useQuickEntryMic`): a third icon inside the box's border, left of the scan and suggestions buttons, where the phone can listen, the flag is on and the person may log (an Easy helper too). It turns into Stop while listening ("Listening…" under the box until the first word) and waits at start and end. Opening the scan, which covers the box, cancels a take. Where it shows, the keyboard-microphone hint doesn't.
- **Hints** (`lib/assistant/dictationHints.ts`): current medicines, then providers, as written, two words each, no doubles, 100 at most. No change to them helped in the trial.
- **The words:** the preview shows under the box (`QuickEntryHeard`), never in it. After Stop the take's words go after what the box holds, on a new line, through `q.setText`: read as typed, saved only by Save.
- **Heard doubts** (`domain/assistant/heardDoubts.ts`, pure, English: none in the plain box; only while the box's text came from a take, until it empties): questions, never changes, and none blocks Save or uses the phone's confidence.
  - `otherMedicine`: a run of one to three words that is no group medicine or provider and is within a third of a medicine's letters (five letters or more); or has its consonant sounds (one sound off for a name of five sounds or more; exact for a shorter one, or when the line names a medicine; never small words alone; only on a line read as doses and notes); or is one of `LOOK_ALIKES` (theirs within half its letters offered). A known medicine said right gets no near name. Shown as "Did you say …?" with the group's names (`ChipGroup`): a pick replaces the run, "Keep" drops the question until the text changes. **One named that isn't the group's** (`LOOK_ALIKES`, or the app's lists', by its generic: `whoseMedicine`) is said to be none of theirs, none offered, beside a dose of theirs too; not as an aside, nor where a name of theirs is on no list.
  - `noMedicine`: a dose's shape, no dose read and nothing named (`namesWhat`: any word not a dose's own, nor the recipient's or a member's name): the group's medicines (six at most, the strength said first), a pick joins the dose's own line (`at`). Each heard line is doubted by itself, lines typed before the first take never.
  - `half`: a whole number with a half after it ("172 and a half", "172 1/2"), where the line with .5 written in gives a reading it doesn't give as heard: "Did you say 172.5?", no Keep (the reader would drop the half). Never a dose's half; typed lines aren't asked.
  - `cutOff`: the line ends on a word that can't end it (at, of, the, in, on, point…).
- **Loud** (`lib/assistant/heardLoud.ts`): a floor above `LOUD_FLOOR_DB` (-30, a first guess: quiet rooms measured -45 to -43, a TV or tap -43 to -31 at no cost in names) adds "check the words".
- **Set at the phone try, each a judgment**: `LOUD_FLOOR_DB`, the tail, the flag.

## What the phone try must show

Not yet run on a phone. With the phone's flag on (the orange dot, Android's green, is the phone's):

1. **Start:** tap the microphone. The phone asks for it (first time); Stop in the main colour, "Listening…", the dot on; the words so far show under the box, never in it.
2. **Stop:** the line lands in the box with its card, nothing saved until Save; the dot goes.
3. **Cancel, then start at once:** close the box mid-take, open it, tap again. Only the second take's line lands.
4. **Another app over it:** the dot goes at once; back, the box is as before, no error.
5. **Scan while listening** (flag `listScan`): the dot goes, nothing said is in the box after.
6. **Reload mid-take** (or force-quit and reopen): the dot goes (B-3765).

A fail: the dot on with no Stop, or another take's words. Also to read off the try:

- **Permission:** if a fresh install's first take fails as "couldn't listen", the listener must ask for speech too (B-3756).
- **9 in 10** medicine names right in a quiet room, the goal (Android's own list: B-4980); then `LOUD_FLOOR_DB` and the tail.
- **Watch, no rule yet:** the cut-off mark (11 of 672 right made-up lines ended on "in"/"on"); a wrong medicine first among the six when a heard number isn't a strength; English outside the US; a headset or car microphone; first words lost (Android).
