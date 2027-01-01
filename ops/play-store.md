# The Android app's Google Play page: every word and answer

What goes into Google Play Console for Caretook on Android, ready to paste, each answer with its reason and the Google page it rests on. English (United States). Nothing here has been sent to Google; submitting is B-3168, on the owner's yes. The iPhone's is [`app-store.md`](app-store.md): **a feature or a kind of data that changes, changes both files.**

- **This file is public.** The review account's login is filled in Play Console only, never here.
- **It describes the app as shipped** (`apps/web/app/lib/app-shell/flags.ts`): the scans and Paperwork on; `listAsk`, `usageCounts` and Jot's microphone (`jotMicAndroid`) off. What is off in the submitted build is not in the description.
- **Never promised:** reading a blood pressure cuff's, oximeter's, thermometer's or scale's screen. Only the iPhone app does that.
- **Google's pages were read on 2026-12-31.** `scripts/build/playStore.test.mjs` measures each block under a heading that names a limit.
- **Not seen:** the forms themselves. Google's pages describe them but don't give every question's words. **On the day, read each question; if one asks something else, stop and decide it again.**

## The listing

Limits: [Google's page](https://support.google.com/googleplay/android-developer/answer/9859152). No emojis, ranking, price or "new" in the name, icon or short description, and no call such as "Download now" ([metadata](https://support.google.com/googleplay/android-developer/answer/9898842), [graphics](https://support.google.com/googleplay/android-developer/answer/9866151)).

### App name (30 characters)

```text
Caretook
```

### Short description (80 characters)

```text
The shared care journal for families looking after someone together.
```

### Full description (4000 characters)

The iPhone's description, without what only the iPhone does, but for its last paragraph: Google asks a health app that isn't a medical device to say so in a set sentence, and to send people to a healthcare professional ([health content](https://support.google.com/googleplay/android-developer/answer/16679511)). The test holds that sentence word for word.

```text
Caretook is a shared care journal for families looking after someone together: a parent, a partner, or anyone who needs more than one person's help. Everyone sees the same timeline, medications, appointments, and todos, so nobody has to ask what happened today.

ONE SHARED TIMELINE
Notes, symptoms, vital readings, and doses in one place, each with who added it and when. Catch up on today, or look back through weeks to see what's changed.

JOT IT DOWN THE WAY YOU'D SAY IT
Type a line and Jot sorts the reading, the symptom, and the note into the right records for you to check before you save.

SCAN IT INSTEAD OF TYPING IT
Point the camera at a medicine label to fill in the medication, or to log a dose of one you already track. Bring in a medication list, a page of contacts, or a lab report from a photo or a PDF. Your phone does the reading, and nothing is saved until you've checked it.

PAPERWORK
Keep discharge papers and other documents with the day they belong to. Caretook picks out medications and appointments for you to check.

MEDICATIONS
See what's due, what's been given, and who gave it. Mark a whole round given with one tap. Keep the reason, the prescriber, the pharmacy, and the refills left together.

APPOINTMENTS AND NOTES
See what's coming up and who's going. Write notes together during an appointment, even when you're miles apart.

TODOS
See what needs doing and who's got it. Take something off the list, and everyone knows it's covered.

EVERYONE WHO HELPS
Give each person the right access: some help keep the journal, others only follow along. Easy mode puts today's tasks and four large buttons up front for anyone who finds apps hard to use.

A CARE BOOKLET
Print the pages you need right from the app, and fill them in by hand, for anyone who'd rather use paper.

WORKS WITH NO SIGNAL
Read the journal, log doses, and take notes offline, for up to 3 days at a time. It all syncs when you're back online.

FREE FOR FAMILIES
What's free today stays free. No ads, and we never sell your information.

GETTING IN
Caretook is by invitation for now. You need an invitation from a family member or from us, or an access code. Without one, tap "Ask to join" on the app's sign-in screen. If you have a code, tap "Have an access code?" there.

Caretook helps you keep records. It is not a medical device and does not diagnose, treat, cure, or prevent any medical condition. It doesn't give medical advice: consult a healthcare professional for medical advice, diagnosis, or treatment. In an emergency, call your local emergency number.
```

### The rest of the page

| Field             | Value                                                | Why                                                                                                                                                                                                                    |
| ----------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App or game, cost | App, Free                                            | Nothing is sold in the app                                                                                                                                                                                             |
| Package name      | `com.caretook.app`                                   | Asked as the app is created, and [permanent](https://support.google.com/googleplay/android-developer/answer/9859152)                                                                                                   |
| Category          | Medical                                              | As on the iPhone. [Google's examples](https://support.google.com/googleplay/android-developer/answer/9859673) for Medical are clinical references, for Health & Fitness workouts and diet: neither names a care record |
| Tags              | Up to five, chosen from Google's own list on the day | The list is only in Play Console                                                                                                                                                                                       |
| Email             | `support@caretook.com`                               | Required, and shown to everyone                                                                                                                                                                                        |
| Website           | `https://caretook.com`                               | Optional; Google recommends one                                                                                                                                                                                        |
| Phone             | Left empty                                           | Optional here, but see the developer account, below                                                                                                                                                                    |
| Privacy policy    | `https://caretook.com/privacy`                       | Public, no PDF, and linked in the app too: Settings > Account > Data, under Legal                                                                                                                                      |
| Countries         | United States                                        | As on the iPhone                                                                                                                                                                                                       |

**What Google shows of an organization's developer account** ([its page](https://support.google.com/googleplay/android-developer/answer/13628312)): the legal name, D-U-N-S number, legal address, developer email and developer phone. The owner looks at these before the page is public.

## Pictures

[Google's rules](https://support.google.com/googleplay/android-developer/answer/9866151):

| Picture           | Rule                                                                                                                                                                             | Ours                                                                                                                                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App icon          | 512 x 512, 32-bit PNG with alpha, at most 1024 KB                                                                                                                                | `apps/web/public/icons/icon-512.png` is that size, with alpha                                                                                                                                              |
| Feature graphic   | 1024 x 500, JPEG or 24-bit PNG without alpha. Required                                                                                                                           | Made 2027-01-01: the full logo, with "Care, taken.", above the share card's ridge. One file for both languages                                                                                             |
| Phone screenshots | 2 to 8, PNG or JPEG, at most 8 MB each, sides 320 to 3840 pixels, the long one at most 2.3 times the short. For a chance at promotion: at least four, 9:16, at least 1080 x 1920 | The iPhone's five, in its order: Timeline, planner, Jot, today's medications, contacts. From the Android app, 1080 x 1920, light, the fictional sample group; the Spanish page has its own five in Spanish |
| Tablets           | Not required                                                                                                                                                                     | None                                                                                                                                                                                                       |

The files aren't in the repo: the owner's Mac has them in `~/.caretook/store-pictures-captioned-2026-12-31/`. **Upload from its `google-play/`:** `feature-graphic.png`, and the five screenshots with captions, `en/` on the English page and `es/` on the Spanish one (not `five-at-330.png`, an overview). `plain/google-play/` has the same screenshots as taken, without captions. The screenshots are taken again with one command, which needs an emulator that is up, started with `-gpu host`; the head of the script says the rest:

```sh
node scripts/browser-checks/play-store-screenshots.mjs
```

The graphic is made from `docs/brand/`. `banner.mjs`, in that same folder and not in the repo, lays the logo over the picture that already has the ground and ridge:

- **Ground and ridge:** `caretook-share.png`'s own ground colour, and its ridge (from the first row that isn't plain ground, below the words, to the bottom) scaled to 1024 wide, along the bottom.
- **Logo:** the whole of `logo.svg`, unchanged: the mark, "Caretook" and "Care, taken." under it, in the file's own font. Its mark is 184 tall. Together about 635 wide, in the middle from the mark's left edge to the name's right one, and up and down in the plain part above the ridge.
- **File:** 1024 x 500, a PNG without alpha.

The iPhone's own screenshots aren't used: they show an iPhone, and aren't 9:16.

## App content

The declarations in Play Console's App content page.

### Ads

**No.** Caretook has [none](https://support.google.com/googleplay/android-developer/answer/9859455).

### Advertising ID

**No,** the app doesn't use it. An app for Android 13 and later needs the permission `com.google.android.gms.permission.AD_ID` to read it ([its page](https://support.google.com/googleplay/android-developer/answer/6048248)), and ours doesn't ask for it. A library can add it: look in the release's merged manifest.

### Sign-in details

**Part of the app needs a sign-in.** One set of instructions, in English, that works at any time, more than once and from anywhere ([the rules](https://support.google.com/googleplay/android-developer/answer/15748846)). The account is the iPhone's [review account](app-store.md#the-review-account).

| Field                  | Value                                                                        |
| ---------------------- | ---------------------------------------------------------------------------- |
| Name                   | Demo account                                                                 |
| User name, password    | `<the review account's>`; they must not expire while the app is in the store |
| Any other instructions | The note below. Google's pages give no limit for it                          |

```text
WHAT IT IS
Caretook is a shared care journal for families looking after someone together. Members of a private care group keep a timeline of notes, symptoms, vital readings, and doses, along with medications, appointments, todos, and contacts.

SIGNING IN
Caretook is by invitation for now: we are two people, and we let families in only as fast as we can support them. Anyone may ask, with "Ask to join" on the sign-in screen; we turn no one away by employer, membership, or where they live in the United States. Someone with an access code taps "Have an access code?". You need neither: please use the demo account in the sign-in fields. Enter its email address, tap Continue, then enter the password and tap Sign in. There is no code or second step. The account has its own care group with a made-up person and made-up records. Please feel free to add, change, and delete anything in it.

WHAT TO TRY
- Timeline: the first screen. Add an entry with + or with the Jot button in the middle of the bottom bar.
- Medications: today's doses. Tap "Given all" to log a round.
- Planner: appointments and todos.
- Print care booklet: open the care group's name at the top left, then Care booklet. Tick the pages and tap Print: Android's own print screen opens.
- Offline: turn on airplane mode after signing in. Reading and adding still work, and changes sync when you are back online. Signing in, inviting people, and deleting an account need a connection.

THE CAMERA
- It takes photos to add to a record or to a problem report.
- It can scan a medicine label, a medication list, or another printed page to fill in a form. The reading happens on the phone. The scan's picture is not kept, and neither it nor the words read are sent to us, except for what the user checks and saves.
- A document is different. A file chosen in Jot or added as Paperwork is read on the phone too, and is then kept, encrypted, with its entry, unless the person turns off "Keep this document" in Jot. Our servers also store a kept file's text, readable, so those who see the file can search it.
- Google's text and barcode readers (ML Kit) do the reading. They send Google numbers about their own use, never the picture or the words. The app says so before the first scan.
- Nothing from a scan is saved until the person has checked it and saves it.

DELETING AN ACCOUNT
Account picture at the top right > Settings > Account > Data > Delete account. It takes effect at once, in the app. If you try it, the demo account is gone, so please do it last.

PRIVACY AND DATA
- The privacy policy is in the app: Settings > Account > Data, under Legal.
- No ads, and no tracking. The only analytics by another company are the text readers' own numbers, above.
- The app does not use Health Connect, location, or the phone's contacts.
- Our service providers, used only to run Caretook: Neon (database), PowerSync (sync between devices), Vercel (hosting, and encrypted photos and documents), Resend (email), Amazon Web Services (encryption keys), and Google's push service (reminders). When someone chooses a password, the first five characters of its hash are checked with Have I Been Pwned.
- The app sends nothing to an AI service. Someone may connect their own AI assistant, such as Claude or ChatGPT. That is off until the care group's owner allows it, and each person then agrees on a screen that says what is shared and with which company.

MEDICAL
Caretook keeps records that a family enters. It is not a medical device. It does not diagnose, recommend treatment, or calculate doses, and it does not connect to medical hardware. It points out a few things by comparing what was entered: a dose too soon or at its daily limit, a reading outside a typical range, a lab result outside its printed range, and a medication that matches an allergy on file. These are notes to check, and none of them stops the person or advises treatment.

AGE
At its first start the app asks Google Play for an age group, and stops if it is under 13.

PAYMENT
The app is free. Nothing is sold in it.
```

### Target audience and content

**Recommended, and the owner's choice: 18 and over alone, with "Restrict Minor Access" off** ([the page](https://support.google.com/googleplay/android-developer/answer/9867159)).

- **Why 18 and over:** the question is whom the app is made for: adults looking after someone. The Terms let people in from 13 (under 18 with a parent's or guardian's permission), which says who may use it, not whom it is made for.
- **Why not 13 to 15 and 16 to 17 too:** Google says those ages "may be considered to include children in some locales", and an app for children must follow its [Families policy](https://support.google.com/googleplay/android-developer/answer/9893335). Its pages don't say how the United States counts.
- **Why the restriction stays off:** with it, nobody under 18 can find or get the app, and the Terms allow them.
- **If asked whether the page could appeal to children:** No. It has no cartoons or young characters.

### Content rating

A questionnaire, with an email address the rating body writes to: `support@caretook.com` ([the page](https://support.google.com/googleplay/android-developer/answer/9859655)). Google's pages don't list its categories or questions, so these are answers by subject. **Take the rating it gives.**

| Subject                                                | Answer                                                      | Why                                                                                                                                                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Category                                               | The one for an app that is no game, social network or store | A private record for one family                                                                                                                                                                        |
| Violence, fear, sexual content, nudity, crude language | No                                                          | None of ours                                                                                                                                                                                           |
| Drugs, alcohol, tobacco                                | No                                                          | Only the medicines a family enters. If the question covers prescribed medicines: yes, as medical records                                                                                               |
| Gambling, simulated or real                            | No                                                          | None                                                                                                                                                                                                   |
| People interact, or share what they write              | Yes                                                         | Members of one invited care group see each other's entries and can write in the same note. Nothing is public and there is no chat. Apple's form means content spread widely, so the answer there is No |
| Shares a person's location with others                 | No                                                          | The app never asks for the phone's location. "At home" is typed in                                                                                                                                     |
| Things bought in the app                               | No                                                          | Nothing is sold                                                                                                                                                                                        |
| A browser or search engine                             | No                                                          | A link opens one chosen page                                                                                                                                                                           |

### Health apps

Every app answers [this form](https://support.google.com/googleplay/android-developer/answer/14738291). Three features are ticked:

| Feature                             | Tick | Why                                                                                                                          |
| ----------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------- |
| Medication and Treatment Management | Yes  | Medication schedules, doses and reminders                                                                                    |
| Healthcare Services and Management  | Yes  | Appointments and a family's own health records                                                                               |
| Diseases and Conditions Management  | Yes  | Conditions, symptoms, vital readings and lab results are kept for someone with an illness. The wider answer is the safer one |
| Medical Device Apps                 | No   | Google: only "if your app is regulated". [Why ours isn't](app-store.md#regulated-medical-device)                             |
| Clinical Decision Support           | No   | For healthcare professionals. Ours advises nobody and works out no dose                                                      |
| Medical Reference and Education     | No   | No articles, guidelines or symptom checker                                                                                   |
| Emergency and First Aid             | No   | The Emergency sheet shows what the family entered, no first-aid steps                                                        |
| Nutrition and Weight Management     | No   | **Yes, once nutrition (B-4631) is in the app**                                                                               |
| Every other feature in the list     | No   | Nothing is made for them. Hours slept or a weight can be entered as a vital reading                                          |

### Financial features

**"My app doesn't provide any financial features."** [Every app](https://support.google.com/googleplay/android-developer/answer/13849271) must fill this in, those with none too.

### Government apps, and news

**No** to both, if asked ([government](https://support.google.com/googleplay/android-developer/answer/9514050), [news](https://support.google.com/googleplay/android-developer/answer/16189314)).

## Data safety

What the Android app collects, in [Google's words](https://support.google.com/googleplay/android-developer/answer/10787469). The register behind these answers is [`data-copies.md`](data-copies.md).

- **Collected** is sent off the phone, by our code or a library's.
- **Shared** is passed on to another company. A provider that works only for us, and something the person starts and expects, don't count.
- **Optional** only if everyone can leave it out. What the app needs for its main purpose is required.
- Google also takes the answers as a file (CSV). Its sample to fill in is in Play Console, so the file is made on the day.

### The first questions

| Question                                      | Answer                                | Why                                                                                                                                                                             |
| --------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does the app collect or share user data?      | Yes                                   | The table below                                                                                                                                                                 |
| Is all of it encrypted in transit?            | Yes                                   | HTTPS, by Google's word in its own libraries too                                                                                                                                |
| Can people make an account in the app?        | Yes                                   | With an email address, by invitation                                                                                                                                            |
| Can people ask for their data to be deleted?  | Yes                                   | In the app: Settings > Account > Data > Delete account                                                                                                                          |
| Address for deleting an account               | `https://caretook.com/delete-account` | It names Caretook, gives the steps, a way to ask without the app, and what stays ([what Google wants](https://support.google.com/googleplay/android-developer/answer/13327111)) |
| Can some data be deleted without the account? | Yes                                   | Entries, photos and whole care groups, in the app                                                                                                                               |
| Independent security review                   | No                                    | None was done                                                                                                                                                                   |

**What stays after an account is deleted** is on that page, as Google asks: entries added to a shared care group belong to the group.

### The data table

None of it is only processed for a moment and then forgotten ("ephemeral").

| Category                 | Data type                                                              | Collected | Shared | Required or optional | Purposes                                                                            | What it is here, or why not                                                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------- | --------- | ------ | -------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Location                 | Approximate, Precise                                                   | No        | -      | -                    | -                                                                                   | The app never asks for the phone's location, and no place is worked out from an IP address                                                                                                              |
| Personal info            | Name                                                                   | Yes       | No     | Required             | App functionality, Account management, Analytics                                    | The account's name; the person cared for and the people around them. Staff's usage report lists accounts by name                                                                                        |
| Personal info            | Email address                                                          | Yes       | No     | Required             | App functionality, Account management, Analytics                                    | Signing in, invitations, contacts' addresses. Staff's usage report lists accounts by it                                                                                                                 |
| Personal info            | User IDs                                                               | Yes       | No     | Required             | App functionality, Account management, Analytics                                    | The account's id, on what it adds and changes                                                                                                                                                           |
| Personal info            | Address                                                                | Yes       | No     | Optional             | App functionality                                                                   | Home and contacts' addresses, if entered                                                                                                                                                                |
| Personal info            | Phone number                                                           | Yes       | No     | Optional             | App functionality                                                                   | Your own, the person cared for's and contacts', if entered                                                                                                                                              |
| Personal info            | Race and ethnicity; Political or religious beliefs; Sexual orientation | No        | -      | -                    | -                                                                                   | No field asks for them                                                                                                                                                                                  |
| Personal info            | Other info                                                             | Yes       | No     | Required             | App functionality, Account management, "Fraud prevention, security, and compliance" | Date of birth and pronouns if entered, language, time zone, settings, and what was agreed to and when                                                                                                   |
| Financial info           | Every type                                                             | No        | -      | -                    | -                                                                                   | Nothing is sold in the app. Health insurance is under Health info                                                                                                                                       |
| Health and fitness       | Health info                                                            | Yes       | No     | Required             | App functionality                                                                   | Medications, doses, symptoms, vital readings, lab results, conditions, allergies, blood type, care periods and health insurance                                                                         |
| Health and fitness       | Fitness info                                                           | No        | -      | -                    | -                                                                                   | No exercise or movement data                                                                                                                                                                            |
| Messages                 | Every type                                                             | No        | -      | -                    | -                                                                                   | No messages between people. A problem report is under Other user-generated content                                                                                                                      |
| Photos and videos        | Photos                                                                 | Yes       | No     | Optional             | App functionality                                                                   | Photos added to an entry, a profile or a problem report. A scan's picture isn't sent                                                                                                                    |
| Photos and videos        | Videos                                                                 | No        | -      | -                    | -                                                                                   | None can be added                                                                                                                                                                                       |
| Audio files              | Every type                                                             | No        | -      | -                    | -                                                                                   | No sound is sent or kept                                                                                                                                                                                |
| Files and docs           | Files and docs                                                         | Yes       | No     | Optional             | App functionality                                                                   | Documents a person adds, and their text, which makes them searchable                                                                                                                                    |
| Calendar                 | Calendar events                                                        | Yes       | No     | Optional             | App functionality                                                                   | Appointments typed into the planner: time, place, notes, who is going. The phone's calendar isn't read                                                                                                  |
| Contacts                 | Contacts                                                               | Yes       | No     | Optional             | App functionality                                                                   | People typed in: doctors, family, emergency contacts. The phone's address book isn't read                                                                                                               |
| App activity             | App interactions                                                       | Yes       | No     | Required             | App functionality, Analytics                                                        | When an account last signed in, and how many items each care group added. The screens opened too, in a build with `usageCounts` on                                                                      |
| App activity             | In-app search history                                                  | No        | -      | -                    | -                                                                                   | Searches run on the phone and are kept only there                                                                                                                                                       |
| App activity             | Installed apps                                                         | No        | -      | -                    | -                                                                                   | Not looked at                                                                                                                                                                                           |
| App activity             | Other user-generated content                                           | Yes       | No     | Required             | App functionality, Analytics                                                        | Notes, todos, tags, daily routine, problem reports, the care group's name. Staff's usage report lists groups by name                                                                                    |
| App activity             | Other actions                                                          | No        | -      | -                    | -                                                                                   | None beyond the rows above                                                                                                                                                                              |
| Web browsing             | Web browsing history                                                   | No        | -      | -                    | -                                                                                   | The app doesn't browse the web                                                                                                                                                                          |
| App info and performance | Crash logs                                                             | No        | -      | -                    | -                                                                                   | No crash reporter in the app                                                                                                                                                                            |
| App info and performance | Diagnostics                                                            | Yes       | Yes    | Required             | App functionality, Analytics                                                        | **To us,** with a problem report: the app's version, the screen, the phone's system, the sync state, recent error codes. **To Google,** from the first scan on: how its text reader ran, and its errors |
| App info and performance | Other app performance data                                             | Yes       | Yes    | Required             | Analytics                                                                           | **To Google alone:** the text reader's speeds and sizes                                                                                                                                                 |
| Device or other IDs      | Device or other IDs                                                    | Yes       | Yes    | Required             | App functionality, Analytics, "Fraud prevention, security, and compliance"          | **To us:** the push token if reminders are turned on, and the IP address of a sign-in. **To Google:** its push service's and text reader's ids for this installation. No advertising ID                 |

### The judgements in the table

- **Shared is Yes only for Google's text reader.** The privacy policy says Google is not our service provider there and its own terms apply. The app says so before the first scan, which Google might take for the person's consent; Yes is the cautious answer.
- **Our service providers don't count as sharing.** The database, sync, hosting, email and key services handle data only to run Caretook. Google's push service carries a reminder's words, which never say what it is about.
- **A member's own AI assistant doesn't count either.** The person connects it on a screen that says what is shared and with whom, and it reads from our server, not from the app.
- **Contacts and Calendar events are Yes here, and other types for the iPhone.** Apple asks about the phone's address book. Google's definitions name contact names, and events with their notes and attendees. The app reads neither the phone's contacts nor its calendar.
- **App interactions is Yes here.** The iPhone's table has last sign-ins and counts of items under Other Usage Data, which Google doesn't have. The screens opened are sent only with the `usageCounts` flag on.
- **Health info isn't declared for Analytics.** The usage report counts entries by kind and never reads what one says.
- **The age question adds nothing.** The answer stays on the phone, and Google says [its library](https://developer.android.com/google/play/age-signals/overview) collects nothing.
- **Google's own lists for its libraries:** [text and barcode reader](https://developers.google.com/ml-kit/android-data-disclosure), [push](https://firebase.google.com/docs/android/play-data-disclosure). Read them again before answering.

## Permissions

The words, if Google asks. No form for these was found on [its page](https://support.google.com/googleplay/android-developer/answer/9888170), which wasn't read to its end.

| Permission                           | Words                                                                                                                                                                   |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Camera (`CAMERA`)                    | Reads a medicine label, a medication list or another printed page to fill in a form. The scan's picture isn't kept or sent. Phones without a camera can install the app |
| Notifications (`POST_NOTIFICATIONS`) | Reminders a person turns on: an event, a todo or a dose is due                                                                                                          |

**No microphone.** Google says of health apps that "unused permissions must be removed" ([health content](https://support.google.com/googleplay/android-developer/answer/16679511)), and Jot's button is off in production. So a production build leaves `RECORD_AUDIO` out (`apps/web/android/app/src/noMicrophone/`), and CI checks that it does. It goes back in with B-5110.

## On the day (B-3168)

1. **The first release goes public as soon as Google approves it,** in the United States. That is the plan. Managed publishing, Google's way to wait after approval, [can't be used](https://support.google.com/googleplay/android-developer/answer/9859654) "when publishing an app for the first time".
2. **A real Android phone has passed the try** (B-4980), on a build from Play's internal test track. No build goes to the public before that. Jot's microphone then goes one of two ways:
   - **It passed too:** the button and the permission go on together (B-5110), in the release the store build is made from. This page then gains the microphone, its new words approved first.
   - **It failed:** nothing to take out, since a production build already leaves the permission out. Android launches without speaking to Jot, and this page stays as it is. The cost is that one feature; typing to Jot works, and a later update can bring it.
3. **The release is live,** with `/delete-account` on it, and the store build is made from it.
4. **Signing:** a new app gets [three signing keys](https://support.google.com/googleplay/android-developer/answer/9842756) of Google's, beside our upload key. Production's `ANDROID_CERT_SHA256` takes each one's SHA-256, separated by commas: an install signed with a key that isn't there doesn't open our links.
5. **Read this file against that build,** with the flags as they are on in production, and Google's questions again. The note and the tables change with a flag; with every scan off, the text reader's rows go too.
6. **Compare with the iPhone's file:** the two stores say the same of the same feature.
7. **Make the feature graphic and the screenshots.** The UX review sees each at full size.
8. **Make and fill the review account** ([how](app-store.md#the-review-account)) and sign in with it once on the store build.
9. **Data safety, as a file:** export Google's sample CSV from the form, fill it in from the tables above, import it, and read the preview against them.
10. **Paste** the rest, and fill in the blanks.
11. **Submit,** on the owner's yes.
