# Age group

At its first start the app asks the phone for the person's age group (some states' laws), and an answer under 13 stops it. The answer never leaves the phone.

- **Where:** `entry.client.tsx`, before `start()`: `HydratedRouter` runs the loaders (session, sync, an invitation) and `AppLinks` runs links and push, so a gate in `root.tsx` is too late. `openAgeGate` (`components/age/`) draws in an element of its own, as hydration needs the page as it was sent, and takes it away again; there is no router above it. Off the native build it isn't there. A link or push tap that opened the app waits for it.
- **The answers** (`lib/native/ageSignal.ts`, over `AgeSignal.swift` and `AgeSignalPlugin.kt`, which only pass on bounds or a word and never log): `oldEnough`, `under13`, `declined` (a no, or no age set) and `noAnswer` (an error, bounds across 13, Google's "verification required"). **Apple's `notAvailable` error is a no**, by Apple's page. Before iOS 26 and in the simulator the phone can't be asked: no page.
- **The mark** (`ageMark.ts`): `open` or `stopped`, never the age or the group; the install's, so a sign-out leaves it. `oldEnough` and `declined` keep `open`, never asked again; `under13` keeps `stopped`; `noAnswer` changes nothing, so it lets people in and asks at the next start. From `stopped` only `oldEnough` opens: a no, an error or airplane mode doesn't.
- No time limit on the question itself: people read. After 10 seconds Not now lets them in; an answer under 13 that comes later reloads the app into the stop.
- **Push waits too** ([push](native.md#push)): Android's push library would register with Google at first start, so the manifest turns that off (`firebase_messaging_auto_init_enabled`); the push plugin's `register` turns it on.
- Trying it: [native-apps](../../ops/native-apps.md#the-age-group).
