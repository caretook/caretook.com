# The native apps: building, running and the console steps

How the iPhone and Android apps are built, run on simulators and a phone, and set up in Apple's and Google's consoles. The apps are Capacitor 9 wrapped around the native build (`BUILD_TARGET=native`, a static SPA in `apps/web/build/native/client`); the projects live in `apps/web/ios/` and `apps/web/android/`, the config in `apps/web/capacitor.config.ts`.

- **Bundle id:** `com.caretook.app` on both (permanent once an app record exists).
- **No secret goes in this folder or the repo**: signing keys, the APNs key and Firebase's service account stay in the owner's keychain, password manager or the deploy's secrets. Values here are placeholders: `<…>`.

## What this Mac needs

| Tool           | Version                                                                                                         | Why                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Xcode          | 26 or later, signed in to the team (Settings → Accounts); 27 or later for a build that scans a device's display | the iOS project, simulators, a phone by cable                               |
| CocoaPods      | not needed                                                                                                      | the iOS project uses Swift Package Manager                                  |
| Android Studio | current (2026.2 bundles JDK 25, which runs Gradle)                                                              | Android SDK 37, AGP 9, the emulator                                         |
| JDK 21         | Temurin 21: `brew install --cask temurin@21` (password)                                                         | Capacitor 9's plugins compile with a Java 21 toolchain (`jvmToolchain(21)`) |
| Android SDK    | platform 37, build-tools, an emulator image (API 30+)                                                           | installed from Android Studio's SDK Manager                                 |

Gradle runs on `JAVA_HOME` (Android Studio's bundled one: `export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`) and finds the installed JDK 21 for the plugins' toolchain by itself.

`android/gradle.properties` sets `android.r8.proguardAndroidTxt.disallowed=false`: `@powersync/capacitor` 0.10.3's own Gradle file names `proguard-android.txt`, which AGP 9 refuses; its release build doesn't minify, so nothing changes. Drop it once the plugin is fixed.

The iPhone app installs on iOS 16.4 or later (`IPHONEOS_DEPLOYMENT_TARGET`, four places in `project.pbxproj`): its scripts need Safari 16.4. `Package.swift` says `.v16`, as `cap sync` writes only the major version there.

## Building

`pnpm native:ios` and `pnpm native:android` (root `package.json`, `scripts/build/native.mjs`) build the native SPA and copy it into the project (`cap sync`):

- `--server dev` (the default for a local run): the API is a dev server on this Mac. iOS simulators reach it at `http://localhost:<port>`, the Android emulator at `http://10.0.2.2:<port>`; `APP_ENV` is unset, which a native build's feature flags read as production (`lib/app-shell/flags.ts`), so unfinished features stay hidden, as in a store build. The dev server needs `NATIVE_APP_ORIGINS=1` (in `apps/web/.env`) to accept the app's origins.
- `--server staging`: the API is `https://staging.caretook.com`, `APP_ENV=staging` (test tracks; testers use fictional groups only).
- `--server production`: `https://caretook.com`, `APP_ENV=production`, so unfinished features stay hidden (store builds).

Staging and production also need that instance's PowerSync URL, which isn't in the repo: `VITE_POWERSYNC_URL=https://….powersync.journeyapps.com pnpm native:ios --server staging`. Copy it from the PowerSync dashboard (the instance's URL) or from the Vercel project's environment variables (`VITE_POWERSYNC_URL`, plain). The build refuses without it.

**Build before you open the project**, every time you start in a checkout (a fresh one, or after a pull): the build writes what Xcode and Gradle read (the SPA, `cap sync`'s package list). Opened first, Xcode says "Missing package product 'CapApp-SPM'" and Android Studio misses the plugins; build, then reopen. Then open it: `pnpm --filter @caretook/web exec cap open ios` (Xcode) or `cap open android` (Android Studio), pick a simulator or the phone, and run.

### Android from the command line

Against a dev server started with `NATIVE_APP_ORIGINS=1 pnpm dev` (a worktree's own port: `--port` names it):

```sh
node scripts/build/native.mjs android --server dev --port <port>
cd apps/web/android
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ANDROID_HOME=~/Library/Android/sdk ./gradlew assembleDebug
~/Library/Android/sdk/emulator/emulator -avd <avd> -no-window -no-audio &   # or start it from Device Manager
~/Library/Android/sdk/platform-tools/adb install -r -g app/build/outputs/apk/debug/app-debug.apk
```

- **`-g` matters:** Android 17 (API 37) blocks an app from private addresses (the emulator's `10.0.2.2`) unless it holds `ACCESS_LOCAL_NETWORK`. The debug manifest (`app/src/debug/AndroidManifest.xml`) declares it with the cleartext config for `10.0.2.2`; `-g` grants it at install. Release builds have neither.
- **The first scan takes 6 s** on an emulator with no front camera (CameraX looks for the one it claims), and a scan can't be pictured (`FLAG_SECURE`): `adb shell dumpsys media.camera` says whether the camera is open.
- **Mixed content:** the app's page is `https://localhost` and the dev server is plain http, so `--server dev` sets `android.allowMixedContent` (only then).
- **Inspecting the WebView:** debug builds expose it to `chrome://inspect`, or by hand: `adb forward tcp:9333 localabstract:webview_devtools_remote_$(adb shell pidof com.caretook.app)`, then `http://localhost:9333/json` lists the page's DevTools socket.
- **Offline:** `adb shell svc wifi disable` and `svc data disable` (then `enable`).
- **Backup:** `adb shell bmgr backupnow com.caretook.app` answers "Backup is not allowed" (the device copy isn't encrypted yet, B-145).

## Sign-in in the app

Email code, link and password work as on the web, against whichever server the build names. A passkey opens Apple's sign-in window (iOS 17.4 or later) or Android's browser on that server and comes back to the app; it works on a simulator against the dev server (its passkeys are `localhost`'s). There an iPhone comes back by the app's scheme; the https way back needs a deployed site serving the association file (`APPLE_TEAM_ID`) and a real iPhone.

After a staging release that changes it, with a new test build on each phone: sign in with a passkey in the iPhone app and in the Android app; cancel once and try again. Universal links and App Links need a deployed site (hand-off b): tap the button in a sign-in email and in a password reset email, and each opens the app (a phone may take a day to learn new paths; reinstalling the app fetches them). A build older than the paths the site lists opens on such a link and does nothing, so a new test build goes out with the first staging release that adds one. How it works: [native](../docs/domain/native.md).

## Running on a phone by cable

- **iPhone:** in Xcode, the App target → Signing & Capabilities → Team: the Caretook team (hand-off a). Plug in the phone, trust the Mac, turn on Developer Mode (Settings → Privacy & Security), pick it in Xcode's device menu and run. A development build signs with the team's development certificate; Associated Domains (universal links) need the team's App ID, not a free personal team.
- **Android:** turn on Developer options and USB debugging, plug in, accept the Mac's key, pick the phone in Android Studio and run. A debug build signs with `~/.android/debug.keystore`.

## The label check

How well a phone reads a medicine label ([scan](../docs/domain/scan.md)): an app of its own beside Caretook, never in a store. It scores itself on made-up labels and keeps only numbers. Run it for a new iOS or Android version, or a new kind of phone.

1. `node scripts/scan-check/makeLabels.mjs` writes a page of labels that take turns, four flat, two sliding sideways and two swapping front for back, as a turned bottle does; open it full screen (add `?print` to print them once at a real label's size).
2. `node scripts/build/native.mjs ios --label-check` (or `android`), then install it: `xcrun devicectl device install app --device <id> apps/web/build/label-check/Build/Products/Debug-iphoneos/App.app`, or `adb install apps/web/android/app/build/outputs/apk/debug/app-debug.apk` (or send a tester that file).
3. On the phone: **Label check**, Start, point it so a label fills the top half, and hold it there about a minute, until it says Done.
4. The numbers: **Share the numbers**, or by cable from an iPhone, `xcrun devicectl device copy from --device <id> --domain-type appDataContainer --domain-identifier com.caretook.app.scancheck --source Library/Caches/scan-check.json --destination <file>`.

Read `wordsFoundPercent` and `fields` (right, wrong, empty). A wrong field matters most. Below 95% of the words, try once with the printed page before blaming the reader.

### Recording real scans

The check app's **Record** keeps what the iPhone's reader gives while a bottle is scanned, text only, to run again through the reading at any commit ([scan](../docs/domain/scan-recordings.md)). iPhone only.

1. `pnpm scan:install` builds the label check and puts it on the iPhone in reach (on its cable, or paired and on the same network; `--phone "<name>"` says which when more than one is, here and in every command below that asks the phone). The first screen says its build.
2. On the phone: **Label check**, **Record a scan**, for a medicine, a supplement or a food. **Start** opens the scanner as Jot has it: scan as you would there, its photos too, Done, and on through its check (nothing is added). **Free record**, a switch set before a scan, keeps the target but never ends: no Done, no "All we can read"; Cancel ends it. Then, with the package put down, tap each value that is wrong and each empty field it does have (what you corrected in the check is marked already), and **Save**.
3. `pnpm scan:pull` moves the recordings and their photos to `~/.caretook/scan-recordings` (yours only, outside every checkout; `CARETOOK_SCAN_RECORDINGS` names another place). Then open Label check once: that clears the phone's copies, which a cable can't delete.
4. `pnpm scan:replay` prints each field of each recording: right, empty, WRONG, changed, missed or filled, and the share filled, scans as the app has them and free records counted apart. A food, or a scan with photos, is played to its check: found, missed or wrong a fact. `--show` adds the values; `--save <name>` at one commit and `--against <name>` at another compare the two.
5. `pnpm scan:pull --forget` deletes every recording there; `--forget <file>` one.

**Filled sheets.** In Label check on the iPhone, **Read a filled sheet**: say the pen and the surface, **Take Photo** of one whole side, answer what it asks, tap what is wrong in the rows, **Save**, then **Take the other side**. A photo with no sheet found can be kept too. `pnpm scan:pull` brings them to `~/.caretook/scan-recordings/sheets` (then open Label check once, which clears the phone's); `pnpm scan:sheets` reads them all again and counts what was right. `--show` names each box read wrong, `--flip long` is for sheets turned over their long edge, `--photo <file>` reads one picture, `--forget [<id>]` deletes all or one. [More](../docs/domain/scan-recordings.md).

### Trying a device's display

A measure in the check app, not a feature: **Try a device's display** opens the phone's camera for one photo of a thermometer's, cuff's, oximeter's or scale's screen (move and scale it to the screen, then Use Photo), reads it several ways and shows each; a tap says All right, Some missing or A wrong number. What was read is never written. A photo you count is kept on the phone, whole and as cut, until `pnpm scan:display-try` copies it to `~/.caretook/scan-recordings/display-photos` (never committed); the same command prints the counts by device and way (it marks a way that meets the bar: a real device, 6 photos or more, all right on 8 in 10, a wrong number on at most 1 in 10).

The phone keeps a counted photo only once it has confirmed, by reading it back, that the photos' folder stays out of its backups; `pnpm scan:display-try` prints what the phone said (yes or NO). `pnpm scan:read-displays` reads every photo kept there again on this Mac, each of the phone's ways and each way only the Mac has yet (more contrast, two tones), and counts each way against the numbers the photo shows: `--show` prints what each way read, `--truth <id> 120 80 72` says a photo's numbers (`--ignore 10:42` what on it doesn't count), `--original` reads the whole photos. The numbers are kept beside the photos, said in the device's order (a cuff: upper, lower, pulse; an oximeter: oxygen, pulse). A way may mark a row it isn't sure of, which counts as not sure and never as a wrong number; and a rule says which number is which from the device's layout and the printed marks, counted on its own line with the two to watch (two numbers no printed mark tells apart; a clock or date read as a reading). A new way goes in `scripts/scan-check/displayReader/main.swift` and `WAYS`, and is tried at once, with no new sitting. Tried and not kept (2026-12-24): a reader of segment digits by their shape. On the first 7 real photos no way read one photo all right, ours included, and finding the glass first made it no better; it is at commit `64875dedc` with its drawn displays. The number pad stands for every kind.

**The app's own display reader, and Xcode 27.** The app's photo scan of a device's display ([a device's display](../docs/domain/scan-displays.md)) asks the iPhone's own model, a call only Xcode 27 or later compiles: `scripts/build/native.mjs` sets `IMAGE_MODEL` for the label check and a release when `xcodebuild -version` says 27 or more, and an older Xcode builds the same app without the scan, a try or a release only when told to ([the Caretook try](#the-caretook-try)). So the release that switches a kind on must be built with Xcode 27. Until this Mac has it, the label check with the model is built on GitHub: the workflow `label-check-build.yml` (by hand, or a push to `prd/scan-displays`; the free `xcode-27` runner; no secret) makes an unsigned `App.app`, the artifact `label-check-unsigned`. Signing it on this Mac and installing it over `com.caretook.app.scancheck` (never an uninstall: the kept photos are in it) take the user's own fresh yes each time, through the coordinator; no agent does either unasked. On the phone, the display try's "Read … set" buttons read a set with the app's own reader, and `pnpm scan:display-sets` sends, fetches and scores it ([recordings](../docs/domain/scan-recordings.md)). The set `glucose` holds meters, a kind the app doesn't read yet, to measure the question that names the device; **Run today's reads: glucose, then the papers** reads it and then summarizes the made-up papers on one tap. Two more sets there are tests only, with no score: `sheets` (photos of our printed sheets filled in by hand, each with a note of its columns or its question; the phone's model reads each whole and in three strips, the text reader the same photos; `--send sheets`, `--fetch sheets`) and `live` (stills the label check takes from its own live camera view, to see their size; `--fetch live`). The label check makes every set's folder when it opens. A push to the branch cancels a queued or running build, and a run that finds no runner in 15 minutes fails with no step run: rerun that run, and push nothing meanwhile.

**Can the phone's own model summarize a paper (B-3474)?** A measure in the check app, no feature. `pnpm scan:paper-summaries --send <folder> [id …]` copies made-up papers (text files `<id>.txt`, never a real paper) and the questions to the phone; in Label check, **Try a device's display**, **Summarize the made-up papers** asks the phone's own model each question of each paper (a summary, the medicines, the conditions, what to attend or do), a paper too long for the model in parts, and says so (where the model is off, not ready or not supported, it says which before it starts); `--fetch` brings every answer back whole, with its seconds and any refusal by kind, to `~/.caretook/scan-recordings/paper-summaries` for someone to judge, and `--report` prints counts only. The questions travel with the papers (`PAPER_ASKS` in `scripts/scan-check/paperSummaries.mjs`), so their wording changes with no new build: change `mark` with it and the phone asks every paper again. `--send <folder> --asks <file>` sends that file's questions instead, once each, as they stand, refused when the phone wouldn't take them. **Keep reading**, the switch beside the button, reads each new round by itself: it looks every 30 seconds, keeps the screen on, and stops when it is off, its screen is left or the phone's model can't be asked. The questions go last, so a round is finished only when every answer carries their mark (`--report` prints it). Nothing leaves the phone but by that fetch; neither papers nor answers are committed.

**The camera guide's photos.** Label check's **Try the camera guide** keeps every photo it takes on the phone, in the check's own guarded folder: the whole still, a wide cut (the device's body in view, asked which device it is) and the outline's own cut (asked the numbers), with every answer, its seconds, the still's size, the tap's milliseconds and a sharpness score. `pnpm scan:display-sets --fetch camera-guide` brings them to `~/.caretook/scan-recordings/camera-guide`, so a rule (two cuts, a blur check, a "?" only for a reason) is proved on kept photos before the app gets it. They are the user's own photos: on this Mac only, never committed, sent or quoted.

### Start it first

**No build goes on a phone before it has started on this Mac**: one that only compiled can open to a blank page. So an iOS `--label-check` or `--try` builds the same code for a simulator and starts it there first, and builds nothing for the phone when the app ends, logs an error, or never gets past its start-up screen; else it says where the first screen's picture is. Look at it before installing. The simulator is the check's own ("Caretook start check"), made once for each new iOS and kept shut down between runs, since a new one's first start loads the whole Mac more and for longer (on a 10-core Mac a kept one still takes the load past 100 for most of a minute, a new one past 250); the app is taken off it after each run. Never sign in there: it holds no account, so nothing of anyone's is in it or in what the check prints. One that doesn't start leaves its log and last picture there too (`first-screen-failed.log`, `.png`). GitHub's unsigned builds do the same before they are uploaded, with longer limits for its slow machine, so a shell that never started is no artifact to sign; its log and picture are the artifact `did-not-start`.

One checkout makes one native build at a time: a second (`native.mjs`, `tryShell.mjs`, `testflight.mjs`) is refused until the first ends, and every step a killed one left running. `pnpm build:native`, the web part alone, isn't kept out: don't run it beside one.

A simulator starting up can hold the whole Mac for minutes. So one started by hand waits its turn in the check queue, as the builds do: `risa job start --label "simulator" -- xcrun simctl bootstatus <its id> -b`, which starts it and ends once it is up. Never `simctl boot` or `open -a Simulator` for that: they return at once and give the turn back while it still starts. Shut it down when done.

### The Caretook try

The whole app under its own id (`com.caretook.app.scantry`, "Caretook try"), beside Caretook, talking to staging: a branch's work tried on a phone before it lands. `node scripts/build/native.mjs ios --try --server staging` starts it in the simulator and builds it (never a release). Xcode 26 can't make the device reader, so there a try or a release is refused unless it is given `--without-device-reader`, and any phone build without the reader ends with a line that says so (`NO DEVICE READER`): pass that on to whoever tries it. Where it needs the phone's own model it must be compiled by Xcode 27, so GitHub's `label-check-build.yml` builds its shell too, unsigned, as the artifact `caretook-try-unsigned` (`try-app.zip` and `try-commit.txt`, the commit it is). Staging's sync address is not public and is in no workflow: GitHub's shell holds a placeholder (`https://placeholder.invalid`), and in a clean checkout of the same commit on the Mac that signs, `VITE_POWERSYNC_URL=<staging's> node scripts/build/tryShell.mjs <artifact folder>` builds the web part with the real address, starts it in the simulator, and lays the very folder that started into the shell; it refuses when the commits differ or a placeholder is left, and prints the unsigned app's path. The script that signs is kept outside the repo, since it reads the address: it calls this one and lays in nothing itself. A try carries no migration staging lacks. Signing and installing are the coordinator's, on the user's own fresh yes.

## Hand-off a: before wave 1's sign-in checks

1. **Android Studio:** update to the current release (Settings → Check for updates, or a fresh download from developer.android.com). Then SDK Manager: Android SDK Platform 37, and in SDK Tools the Command-line Tools (latest) and Emulator. Device Manager: create a Pixel with a current system image.
2. **Apple Developer** (developer.apple.com → Certificates, Identifiers & Profiles → Identifiers → +):
   - an **App ID** `com.caretook.app`, description "Caretook", with **Associated Domains**, **Push Notifications** and **Declared Age Range** ticked. One ticked later (Declared Age Range was, for the age question) means making the App Store profile again: the old one doesn't carry it, and no TestFlight or store build can be signed until then;
   - the **Team ID** (Membership details, ten characters): it goes into `APPLE_TEAM_ID` and the Xcode project;
   - Xcode → Settings → Accounts: signed in with the Apple ID on that team.
3. **Android signing fingerprints** for App Links: the debug key's SHA-256 (`keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`, the `SHA256:` line). The upload key (Play) comes in wave 2.

## Hand-off b: once wave 1 lands

A staging cut and deploy carrying the sign-in server changes, with these set on staging:

| Variable              | Value                                                                      |
| --------------------- | -------------------------------------------------------------------------- |
| `NATIVE_APP_ORIGINS`  | `1`                                                                        |
| `APPLE_TEAM_ID`       | the Team ID from hand-off a                                                |
| `ANDROID_CERT_SHA256` | the SHA-256 fingerprints (colon-separated hex), comma-separated if several |

Universal links and App Links need a real https domain serving `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` (each a 404 until its variable is set; `APPLE_TEAM_ID` may stand alone), so the phone build is tried against staging, not the dev server.

## Hand-off c: at wave 2's start (push and the store records)

Each key is shown or downloaded once: keep it in the password manager, never in the repo.

1. **The APNs key** (developer.apple.com → Certificates, Identifiers & Profiles → Keys → +): name "Caretook push", tick **Apple Push Notifications service (APNs)**, environment **Sandbox & Production**, scope the team. Download the `.p8` and note its **Key ID**. One key serves cable builds (sandbox) and TestFlight and store builds (production); each device tells the server which it is.
2. **Firebase** (console.firebase.google.com → Add project): name "Caretook", **Google Analytics off** (no analytics tool sees health data). Then:
   - Add app → Android, package `com.caretook.app`, no nickname or SHA needed. Download `google-services.json` to `apps/web/android/app/google-services.json` on this Mac (git ignores it; the Android build applies Google's plugin only when it's there).
   - Project settings → Service accounts → **Generate new private key**: a JSON file, for the server's FCM sends.
3. **The store records:**
   - App Store Connect → Apps → + New App: iOS, name **Caretook**, language English (U.S.), bundle id `com.caretook.app`, SKU `caretook-ios`, full access.
   - Play Console → Create app: **Caretook**, package name `com.caretook.app` (permanent), English (United States), App, Free, contact email `support@caretook.com`; accept the declarations. Nothing more until the first upload (part 5).
4. **The push secrets on staging** (the Vercel staging project only, marked sensitive: no workflow reads them), all of a group or none: with some of Apple's three missing, or any value not its shape, the server answers 503 and logs the variable's name (`checkDeployEnv`):

| Variable              | Value                                                                   |
| --------------------- | ----------------------------------------------------------------------- |
| `APNS_KEY_P8`         | the `.p8` file, base64: `base64 -i AuthKey_<KEYID>.p8 \| tr -d '\n'`    |
| `APNS_KEY_ID`         | the key's ten-character Key ID                                          |
| `APNS_TEAM_ID`        | the Team ID (hand-off a)                                                |
| `FCM_SERVICE_ACCOUNT` | the service account JSON, base64: `base64 -i <file>.json \| tr -d '\n'` |

Push reaches staging once wave 2 lands and staging deploys with these set; until then they're unused.

## The scan in the stores' forms

The scan ([scan](../docs/domain/scan.md)) is in both apps, so before the first upload with it:

- **No Android release with the scan, a test track's included, before the privacy page that names Google's reader is live** (`/privacy`, dated 2026-12-25 or later).
- **Play Console → Monitor and improve → Policy and programs → App content → Data safety** (every answer: [`play-store.md`](play-store.md#data-safety)), for Google's text reader ([its list](https://developers.google.com/ml-kit/android-data-disclosure), read again before answering): _Device or other IDs_ and _App info and performance_ (diagnostics, other performance data), collected, sent to Google, encrypted in transit, not optional, for analytics. Pictures and health data: nothing more than the app's own answers, since the reader sends neither.
- **Play Console → the camera permission:** if asked, it reads a medicine label, a list or another page to fill in the form; the picture isn't kept or sent. The camera isn't required (`uses-feature`, `required="false"`), so phones without one can install.
- **Play Console → the microphone permission:** a production release doesn't ask for it while Jot's button is off there (`src/noMicrophone/` in `apps/web/android/app`; CI checks it); staging's and debug builds do. Once it is back (B-5110), if asked: it writes down what a person says to Jot, and no sound is kept or sent to us. It isn't required (`required="false"`).
- **Play Console → Data safety, for Jot's microphone:** our app collects nothing by it: the sound and the heard words stay on the phone. What the phone's own listener (Google's or the maker's) reports of its use isn't known ([what was looked at](../docs/domain/jot-microphone.md#android-what-the-emulator-showed)): read Play's rule on that before answering, once the button is to go on.
- **App Store Connect → App Privacy** (every answer and its reason: [`app-store.md`](app-store.md#app-privacy)): the scan adds nothing: nothing it reads leaves the phone but what the person saves. The camera's reason is `NSCameraUsageDescription`, English and Spanish. Jot's microphone adds nothing either: the sound and the heard words stay on the phone; its reason is `NSMicrophoneUsageDescription` (`NSSpeechRecognitionUsageDescription` is there too, though the app doesn't ask for it), English and Spanish.

## The age group

At its first start the app asks the phone for the person's age group ([how](../docs/domain/age-group.md)). An iPhone simulator is never asked, nor are the label check and the Caretook try (they have no right to ask), and an Android app that Play didn't install always gets an error, so our own Android builds show the page at every start and let you in.

- **iPhone, each age:** a real iPhone on iOS 26.2 or later in Developer Mode, with a sandbox Apple Account: Settings → Developer → Sandbox Apple Account → Manage → Age Assurance, pick under 13, 13 to 15, 16 to 17 or 18 and older, then open a freshly installed app (it asks once per install).
- **Android:** only a build from Play's internal test track gets a real answer: the age of the Google account on the phone. Google has no setting that pretends another.
- **Play Console → Data safety:** no change. The answer stays on the phone, and Google says its library collects nothing.
- **App Store Connect:** _Age Assurance_ is Yes ([`app-store.md`](app-store.md#age-rating)); App Privacy doesn't change.
- **Google calls its library a beta** (`com.google.android.play:age-signals`) and ends old versions: an ended one answers with an error, so everyone is let in. Look for a newer one before each Android release.

## Test tracks: TestFlight and Play internal testing

Release builds go against staging (`--server staging`): testers use fictional groups only, never real care data. `--release` refuses a missing `--server`, and each release's build number is higher than the last (minutes since 2026). It needs hand-off c's store records.

- **iPhone:** `VITE_POWERSYNC_URL=<staging's> pnpm native:ios --release --server staging` (with Xcode 27; an older one takes it only with [`--without-device-reader`](#the-caretook-try)) archives and uploads to App Store Connect (`ios/ExportOptions.plist`; Xcode's signed-in account, automatic signing; the token's push host is production). After processing (about 15 minutes) the build is in App Store Connect → TestFlight: add an **Internal Testing** group, add testers by Apple ID, tick the build. Testers install TestFlight and accept the email. Encryption is declared exempt (HTTPS only, `ITSAppUsesNonExemptEncryption`), so there's no question per build.
- **Android:** once, make an upload key and keep it (and its passwords) in the password manager: `keytool -genkeypair -v -keystore ~/caretook-upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000`. Then, with `ANDROID_UPLOAD_KEYSTORE` (its path), `ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS` (`upload`) and `ANDROID_UPLOAD_KEY_PASSWORD` in the shell: `VITE_POWERSYNC_URL=<staging's> pnpm native:android --release --server staging` makes `apps/web/android/app/build/outputs/bundle/release/app-release.aab` (it refuses without the key or `google-services.json`). Play Console → Test and release → Testing → **Internal testing** → Create release: accept **Play App Signing**, upload the bundle, save and roll out; under Testers make a list of tester emails and send them the opt-in link. Then add the SHA-256 of **all three** of [Play's signing keys](https://support.google.com/googleplay/android-developer/answer/9842756) (Protected with Play → Play Store protection → Manage Play app signing) to staging's `ANDROID_CERT_SHA256`, comma-separated beside the debug one: an install signed with a key that is missing there doesn't open our links. On the first real phone with such a build: a first start with a tester's account (the age question), then turn on a reminder and see it arrive, then scan a label. It is the only check of push being held back until then, and of the Play services version Google's age library brings.

### A TestFlight or App Store file with the device reader

The reader of a device's display needs Xcode 27 (_The app's own display reader, and Xcode 27_, above). Until this Mac has it, GitHub makes the app and this Mac signs it. Nothing below but the last step sends anything to Apple.

1. **Archive on GitHub:** push the commit to build to a branch of its own, `git push origin <commit>:refs/heads/testflight/<server>/<name>`, whose `<server>` is `staging` (for testers) or `production` (for the store); no other branch archives. `testflight-archive.yml` makes the artifact `caretook-archive-unsigned` (free runner, no secret, a placeholder for the sync address). Delete the branch once it is built.
2. **Fetch it:** `gh run download <run> -n caretook-archive-unsigned -D <new empty folder>`.
3. **Make the file,** in a clean checkout of that commit: `VITE_POWERSYNC_URL=<that server's> node scripts/build/testflight.mjs <folder> --server <staging|production> --profile "<the App Store profile's name, or its UUID where two share a name>"`. The server is the archive's, or it is refused. The sync address is that server's too: its own is in its `Content-Security-Policy` header (`curl -sI https://caretook.com/app`, `connect-src`), and another is refused before anything is built. It builds the web part with the real address and Apple's production push host, lays it in, signs, exports an `.ipa` in `apps/web/build/testflight/` and opens it again to check: Xcode 27, the reader, the push right, the age question's right and web links, no placeholder left, the server's address; for production also that its web part holds neither staging's address nor anything the store apps leave out (`scripts/build/leftOut.mjs`). `--debugging` runs the same steps with the development certificate, for a trial; that file is never for TestFlight.
4. **Upload, the user's own step:** Apple's **Transporter** app (free, Mac App Store): sign in, drop the `.ipa` in, Deliver. Then TestFlight as below.

Step 3 needs, once, made by the user (agents make nothing in the Apple account, and the script never lets Xcode):

- **The certificate:** Xcode → Settings → Accounts (sign in again if it asks) → the team → Manage Certificates → + → **Apple Distribution**.
- **The profile:** developer.apple.com → Certificates, Identifiers & Profiles → Profiles → + → Distribution, **App Store Connect** → `com.caretook.app` → that certificate → a name → Download, then double-click the file. Made again whenever the App ID gains a capability. Xcode's own managed profiles won't do: the export refuses them.
- **The app's record** in App Store Connect (hand-off c, part 3), before the upload.

**Tried 2026-12-26 (B-4051):** Xcode 27.2's archive, signed and exported here by Xcode 26.3 with `--debugging`, passed every check. Unproven until the first real one: the App Store signature with the production push right, Apple taking the upload, and the reader working on a tester's phone from it.
