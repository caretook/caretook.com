# The iPhone's App Store page: every word and answer

What goes into App Store Connect for Caretook on the iPhone, ready to paste, each answer with its reason. English (U.S.), iPhone only. Nothing here has been sent to Apple; submitting is B-3168, on the owner's yes.

- **This file is public.** The review account's login and Apple's review contact are filled in App Store Connect only, never here.
- **It describes the app as shipped:** a feature whose flag is off in production (`apps/web/app/lib/app-shell/flags.ts`) is not named, but for the scans in the notes for the reviewer. A feature or a kind of data that changes, changes this file.
- **The limits** are Apple's, read on 2026-12-30; `scripts/build/appStore.test.mjs` measures each block under a heading that names one.

## The listing

### Name (30 characters)

```text
Caretook
```

### Subtitle (30 characters)

```text
The shared care journal
```

### Promotional text (170 characters)

The only words that can change without a new submission.

```text
One shared place for what happened today, what they take, and what's coming up, so everyone helping is working from the same facts.
```

### Description (4000 characters)

```text
Caretook is a shared care journal for families looking after someone together: a parent, a partner, or anyone who needs more than one person's help. Everyone sees the same timeline, medications, appointments, and todos, so nobody has to ask what happened today.

ONE SHARED TIMELINE
Notes, symptoms, vital readings, and doses in one place, each with who added it and when. Catch up on today, or look back through weeks to see what's changed.

JOT IT DOWN THE WAY YOU'D SAY IT
Type a line and Jot sorts the reading, the symptom, and the note into the right records for you to check before you save.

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

Caretook helps you keep records. It isn't medical advice, and it doesn't diagnose or treat anything. Check with a doctor before making medical decisions. In an emergency, call your local emergency number.
```

### Keywords (100 bytes)

Without the app's name, other apps' names, or words already in the name and subtitle, which Apple searches too.

```text
caregiver,medication,family,elderly,parent,symptom,vitals,doses,appointment,tracker,log,senior,aging
```

### Addresses and the rest

| Field               | Value                                 | Why                                                                                                                          |
| ------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Support URL         | `https://caretook.com/terms#contact`  | Apple wants a page that shows how to reach us; `/contact` shows only a form                                                  |
| Marketing URL       | `https://caretook.com`                | The site's home page                                                                                                         |
| Privacy policy URL  | `https://caretook.com/privacy`        | The policy in force                                                                                                          |
| Privacy choices URL | `https://caretook.com/delete-account` | How to delete an account; optional, and only once that page is live                                                          |
| Copyright           | `2026 Interrobang Consulting, LLC`    | The company the Terms name; Apple adds the ©. Use the year of the first release                                              |
| Primary category    | Medical                               | It keeps a person's health information: medications, symptoms, readings                                                      |
| Second category     | Health & Fitness                      | The nearest other shelf for a family's care record                                                                           |
| Price               | Free, no in-app purchases             | Nothing is sold in the app                                                                                                   |
| Availability        | United States                         | The Terms follow North Carolina law and the privacy policy names only U.S. laws; more countries are the owner's choice later |

"What's New" is asked only from the second version on.

## App Privacy

What the iPhone app collects, in Apple's words. To Apple, "collect" is to send data off the phone and keep it longer than answering the request takes. Free text counts as Other User Content; a field made for one thing (a name, a phone number) counts as its own type. "Linked" is tied to the person's account. "Tracking" is joining it with other companies' data for ads, or giving it to a data broker: Caretook does neither. The register behind these answers is [`data-copies.md`](data-copies.md).

This table is also the source of the app's own privacy file: after changing it, run `node scripts/build/app-privacy.mjs`, which writes `apps/web/ios/App/App/PrivacyInfo.xcprivacy`.

**The first two questions:** "Do you or your third-party partners collect data from this app?" **Yes.** Tracking: **No**, for every type.

### The table

| Data type               | Collected | Linked | Tracking | Purposes                     | What it is here, or why not                                                                                                                                   |
| ----------------------- | --------- | ------ | -------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name                    | Yes       | Yes    | No       | App Functionality, Analytics | The account's name; the person cared for, contacts and emergency contacts. Staff's usage report lists accounts by name                                        |
| Email Address           | Yes       | Yes    | No       | App Functionality, Analytics | Signing in, invitations, and contacts' addresses. Staff's usage report lists accounts by email address                                                        |
| Phone Number            | Yes       | Yes    | No       | App Functionality            | Your own, the person cared for's and your contacts', if entered                                                                                               |
| Physical Address        | Yes       | Yes    | No       | App Functionality            | Home and contacts' addresses, if entered                                                                                                                      |
| Other User Contact Info | Yes       | Yes    | No       | App Functionality            | Contacts' websites, and how someone is related to the person cared for                                                                                        |
| Health                  | Yes       | Yes    | No       | App Functionality            | Medications, doses, symptoms, vital readings, lab results, conditions, allergies, blood type, care periods and health insurance                               |
| Fitness                 | No        | -      | -        | -                            | No exercise or movement data; sleep is entered as a vital reading and counts as Health                                                                        |
| Payment Info            | No        | -      | -        | -                            | Nothing is sold in the app. Gifts are made on the website, on Stripe's own page                                                                               |
| Credit Info             | No        | -      | -        | -                            | Never asked                                                                                                                                                   |
| Other Financial Info    | No        | -      | -        | -                            | Never asked. Health insurance is under Health                                                                                                                 |
| Precise Location        | No        | -      | -        | -                            | The app never asks for the phone's location                                                                                                                   |
| Coarse Location         | No        | -      | -        | -                            | The same, and no place is worked out from an IP address                                                                                                       |
| Sensitive Info          | No        | -      | -        | -                            | No field asks for race, religion, sexual orientation or the like. A disability or pregnancy entered as a condition is under Health                            |
| Contacts                | No        | -      | -        | -                            | The app never reads the phone's address book. Contacts typed in are declared by what they hold: name, phone, email, address                                   |
| Emails or Text Messages | No        | -      | -        | -                            | No messages between people. Notes are Other User Content; a message to us is Customer Support                                                                 |
| Photos or Videos        | Yes       | Yes    | No       | App Functionality            | Photos and documents added to an entry or a profile, stored encrypted                                                                                         |
| Audio Data              | No        | -      | -        | -                            | No sound is sent or kept                                                                                                                                      |
| Gameplay Content        | No        | -      | -        | -                            | Not a game                                                                                                                                                    |
| Customer Support        | Yes       | Yes    | No       | App Functionality            | "Report a problem": the words, and a picture if one is added                                                                                                  |
| Other User Content      | Yes       | Yes    | No       | App Functionality, Analytics | Notes, appointments, todos, tags, daily routine and the care group's name. Staff's usage report lists care groups by name                                     |
| Browsing History        | No        | -      | -        | -                            | The app doesn't browse the web                                                                                                                                |
| Search History          | No        | -      | -        | -                            | Searches run on the phone, and recent ones are kept only there                                                                                                |
| User ID                 | Yes       | Yes    | No       | App Functionality, Analytics | The account's id, on what it adds and changes, and what the usage report counts accounts by                                                                   |
| Device ID               | Yes       | Yes    | No       | App Functionality            | Apple's push token, if reminders are turned on. No advertising identifier                                                                                     |
| Purchase History        | No        | -      | -        | -                            | Nothing is sold in the app                                                                                                                                    |
| Product Interaction     | No        | -      | -        | -                            | Screens opened, taps and the like aren't recorded while the `usageCounts` flag is off. **Yes, linked, for Analytics, in any build with it on**                |
| Advertising Data        | No        | -      | -        | -                            | No ads                                                                                                                                                        |
| Other Usage Data        | Yes       | Yes    | No       | App Functionality, Analytics | When an account last signed in, and how many items each care group added, by kind                                                                             |
| Crash Data              | No        | -      | -        | -                            | No crash reporter in the app. Apple's own reports, which people agree to in iOS, aren't ours to declare                                                       |
| Performance Data        | No        | -      | -        | -                            | None is sent                                                                                                                                                  |
| Other Diagnostic Data   | Yes       | Yes    | No       | App Functionality            | Sent with a problem report: the app's version, the screen, the phone's system, the sync state and recent error codes                                          |
| Environment Scanning    | No        | -      | -        | -                            | Not used                                                                                                                                                      |
| Hands                   | No        | -      | -        | -                            | Not used                                                                                                                                                      |
| Head                    | No        | -      | -        | -                            | Not used                                                                                                                                                      |
| Other Data Types        | Yes       | Yes    | No       | App Functionality            | The IP address and browser details of each sign-in and connection, date of birth, pronouns, language and time zone, settings, and what was agreed to and when |

### The judgements in it

- **Analytics is declared though no analytics tool is used.** Staff have a report (`/admin/usage`, `databaseCountService.ts`) of accounts made and signed in, each account's last sign-in, and how many items each care group added. Apple's Analytics covers measuring the size of an audience and how people use an app, ours included. Leaving it out would be the easier answer and the riskier one.
- **Health is not declared for Analytics.** The report counts rows by kind ("4 symptoms"), and never reads what one says. The counts are declared as Other Usage Data. If the owner wants the most cautious answer, add Analytics to Health.
- **Contacts and Sensitive Info are No** for the reasons in their rows: what people type is declared under the type it is.
- **Nothing is left out as optional.** Apple lets some optional data go undeclared when four conditions hold; care records are the app's main use, so they don't.
- **Our service providers count as us.** The database, sync, hosting, email and key services handle data only to run Caretook. A member's own AI assistant gets data only when a group's owner allows assistants and that member connects one; it reads from our server, not from the iPhone app.

## Age rating

**Take the rating the answers give, or 13+ if they give less. Set none higher than 13+ unless the answers give it.** By Apple's table that is 13+, since medical information appears infrequently (16+ if Apple counts it as frequent).

**The Terms' own minimum age is 13** (under 18 with a parent's or guardian's permission; the owner's pick, 2026-12-30), and Apple wants a rating no lower than that.

**State laws on app store age checks** (Texas's is in force, California's starts 2027-01-01): at its first start the app asks the phone for the person's age group, in every state, and stops for an answer under 13 (B-5102; [how](../docs/domain/age-group.md)). Three readings of the laws are the owner's choice (2026-12-31) and unchecked: asking once per install, where California's may mean at every launch; relying on the store's own approval of a download, since neither store tells the app that a parent agreed; and, in Texas on Android, letting in someone whose age Google hasn't verified yet, asked again at each start.

Apple's help page gives each item's definition but not the form's exact question. **On the day, read each question; if one asks something else, stop and decide it again.**

| Item                                               | Answer     | Why                                                                                                                                                                                                                                          |
| -------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Parental Controls                                  | No         | There are none                                                                                                                                                                                                                               |
| Age Assurance                                      | Yes        | At its first start the app asks Apple for the person's age group (the Declared Age Range API, which Apple's definition names), and stops under 13                                                                                            |
| Unrestricted Web Access                            | No         | No browser in the app; a link opens a chosen page                                                                                                                                                                                            |
| User-Generated Content                             | No         | Apple means content spread widely. Entries are seen only by the care group's invited members                                                                                                                                                 |
| Social Media                                       | No         | No feed, discovery or public profiles                                                                                                                                                                                                        |
| Social Media Disabled for Users Under 13           | No         | There is no social media to turn off                                                                                                                                                                                                         |
| Messaging and Chat                                 | No         | No messages from person to person. Members can write in the same note; choose Yes if the form's words cover that. It doesn't change the rating                                                                                               |
| Shared Location                                    | No         | Never asks for the phone's location. "At home" or "in the hospital" is typed in                                                                                                                                                              |
| Advertising                                        | No         | No ads                                                                                                                                                                                                                                       |
| Profanity or Crude Humor                           | None       | None of ours                                                                                                                                                                                                                                 |
| Horror/Fear Themes                                 | None       | None                                                                                                                                                                                                                                         |
| Alcohol, Tobacco, or Drug Use or References        | None       | Only medicines a family enters; that is medical information                                                                                                                                                                                  |
| Dating and Relationships                           | No         | Nothing of the kind                                                                                                                                                                                                                          |
| Medical or Treatment Information                   | Infrequent | Mostly a family's own records. The app itself adds only comparisons of what was entered: a dose too soon or at its daily limit, an unusual reading, a lab result outside its printed range, and a medication that matches an allergy on file |
| Health or Wellness Topics                          | No         | No self-care or lifestyle advice                                                                                                                                                                                                             |
| Sexual content, nudity, suggestive themes          | None       | None                                                                                                                                                                                                                                         |
| Violence and weapons, every kind                   | None       | None                                                                                                                                                                                                                                         |
| Gambling, simulated gambling, contests, loot boxes | None / No  | None                                                                                                                                                                                                                                         |

## Regulated medical device

**No**, in every country or region asked. Apple asks because the category is Medical.

- **What Apple means:** an app used for the diagnosis, prevention, monitoring or treatment of a disease, which may need a regulator's approval, such as the FDA's.
- **Why no:** Caretook keeps and shares what a family writes down. It diagnoses nothing, recommends no treatment, works out no dose, and reads no medical hardware. It holds no approval or registration and claims none.
- **What comes nearest,** every check the app makes:
  - A medication being added that matches an allergy on file, by its name or an ingredient ("Matches an allergy on file"). This is the nearest to the line.
  - A dose sooner than the spacing the family set, or past the daily limit the family set.
  - A reading outside a typical range ("That's unusual. Double-check it before saving"), and arrows on the day's summary: unusually high or low, or higher or lower than last week.
  - A lab result typed in with its printed range, marked Low or High when it falls outside that range.
  - "Also in": a plain note that another current medication holds the same ingredient.
- **Why they don't change the answer:** each only compares what the family typed with something else the family typed, a printed range, a list of medicine names or a fixed typical range. None stops a save, says what is wrong with the person, or says what to do.
- **The Terms** say it is not a medical device, and describe the reading marks and the dose warnings. They don't mention the allergy match or the lab marks.
- **This is a statement to Apple in the company's name, and no lawyer has checked it.** The allergy match is the point to ask one about. Look again before turning on anything that reads a device's display, interprets a result or suggests a dose.

## Export compliance

`Info.plist` says `ITSAppUsesNonExemptEncryption` is false, so Apple doesn't ask at each upload. It states that any encryption in the app is exempt from the export paperwork.

- **What the app encrypts:** its connections (HTTPS) and the photos and documents it stores (AES-256-GCM), both by the phone's own system.
- **What else is inside:** the database plugin brings SQLCipher, a standard, public encryption library. Caretook has it turned off (`iosIsEncryption: false`).
- **Why exempt:** standard encryption that only protects the app's own data, in an app whose purpose isn't encryption.
- **Not confirmed:** Apple's help page doesn't list what is exempt and points to the U.S. export rules. Check again before turning on the encrypted database (B-145).

## Notes for the reviewer

### Review notes (4000 bytes)

```text
WHAT IT IS
Caretook is a shared care journal for families looking after someone together. Members of a private care group keep a timeline of notes, symptoms, vital readings, and doses, along with medications, appointments, todos, and contacts.

SIGNING IN
Caretook is by invitation for now: we are two people, and we let families in only as fast as we can support them. Anyone without an invitation can tap "Ask to join" on the sign-in screen, and someone with an access code can tap "Have an access code?". You need neither: please use the demo account in the sign-in fields. Enter its email address, tap Continue, then enter the password and tap Sign in. There is no code or second step. The account has its own care group with a made-up person and made-up records. Please feel free to add, change, and delete anything in it.

WHAT TO TRY
- Timeline: the first screen. Add an entry with + or with the Jot button in the middle of the bottom bar.
- Medications: today's doses. Tap "Given all" to log a round.
- Planner: appointments and todos.
- Print care booklet: open the care group's name at the top left, then Care booklet. Tick the pages and tap Print: the iPhone's own print screen opens.
- Offline: turn on airplane mode after signing in. Reading and adding still work, and changes sync when you are back online. Signing in, inviting people, and deleting an account need a connection.

THE CAMERA
- It takes photos to add to a record or to a problem report.
- It can scan a medicine label, a medication list, or another printed page to fill in a form. The reading happens on the phone. The scan's picture is not kept, and neither it nor the words read are sent to us.
- A document is different. A file chosen in Jot and saved as a paper, lab report, or note is read on the phone too, and is then kept, encrypted, with its entry, unless the person turns off "Keep this document". A paper added to a Paperwork entry is always kept this way. Our servers also store a kept file's text, readable, so those who see the file can search it.
- On an iPhone with Apple's on-device model, it can read the numbers on the screen of a health device, such as a blood pressure cuff, from a photo. That happens on the phone too, and the photo is not kept or sent.
- Nothing from a scan is saved until the person has checked it and saves it.

DELETING AN ACCOUNT
Account picture at the top right > Settings > Account > Data > Delete account. It takes effect at once, in the app. If you try it, the demo account is gone, so please do it last.

PRIVACY AND DATA
- The privacy policy is in the app: Settings > Account > Data, under Legal.
- No ads, no tracking, and no third-party analytics.
- The app does not use HealthKit, location, or the phone's contacts.
- Our service providers, used only to run Caretook: Neon (database), PowerSync (sync between devices), Vercel (hosting, and encrypted photos and documents), Resend (email), Amazon Web Services (encryption keys), and Apple's push service (reminders). When someone chooses a password, the first five characters of its hash are checked with Have I Been Pwned.
- The app sends nothing to an AI service. Someone may connect their own AI assistant, such as Claude or ChatGPT. That is off until the care group's owner allows it, and each person then agrees on a screen that says what is shared and with which company.

MEDICAL
Caretook keeps records that a family enters. It is not a medical device. It does not diagnose, recommend treatment, or calculate doses, and it does not connect to medical hardware. It points out a few things by comparing what was entered: a dose too soon or at its daily limit, a reading outside a typical range, a lab result outside its printed range, and a medication that matches an allergy on file. These are notes to check, and none of them stops the person or advises treatment.

AGE
At its first start the app asks the phone for an age group, and stops if it is under 13.

PAYMENT
The app is free. Nothing is sold in it.
```

### The scans are described as on

The notes above are for a build with every feature on (the owner, 2026-12-30: "all the features will be switched on" for the store release). The flags ending in `Scan`, and `paperwork`, are off in production until then. **If one is still off in the submitted build,** take what it covers out of THE CAMERA. **With them on,** look again at the listing, the privacy table and the medical device answer, which were written with them off.

### Blanks filled in App Store Connect only

| Field                                     | Value                                                              |
| ----------------------------------------- | ------------------------------------------------------------------ |
| Sign-in required                          | Yes                                                                |
| User name, password                       | `<the review account's>`; they must not expire while Apple reviews |
| Contact first name, last name             | `<the owner's>`                                                    |
| Contact phone (with +country code), email | `<the owner's>`                                                    |

## The review account

An ordinary account in a care group of its own, filled through the app's API with the made-up "Just the basics" record:

```sh
REVIEW_ACCOUNT_PASSWORD=… pnpm review:fill --server http://localhost:<port> --email <address>
```

It fills an account's own empty group, or starts one, and stops at a group with anything recorded or anyone else in it. **It only signs in to a server on this Mac.** Opening it to the live site is B-3168's, on the owner's yes, since the rule there is no made-up data.

## The screenshots

Five, from the real app in an iPhone 17 Pro Max simulator, 1320 x 2868, light, with the fictional sample group: the Timeline, today's medications, the planner, todos, and Jot with a typed line. An open event isn't one, since it opens as a form to edit: the planner shows events instead. The care booklet isn't one: it was chosen before the app could print it. Apple takes that size for every iPhone. The timeline is in card view, which says that a note has a photo, and shows who added each entry. The planner shows its events alone, the todos out of sight. A simulator has no camera, so the script says there is one, and Jot shows Scan as a real iPhone does. The files are on the owner's Mac, in `~/.caretook/store-pictures-2026-12-31/iphone/`. Google Play's are the same five (`store-pictures.mjs`). The command and what it needs are in the head of `scripts/browser-checks/app-store-screenshots.mjs`:

```sh
node scripts/browser-checks/app-store-screenshots.mjs
```

## On the day (B-3168)

1. **The App ID has Declared Age Range ticked, and the App Store profile is made again after it** (the owner; [native-apps](native-apps.md)). Until then no TestFlight or store build can be signed.
2. **The release is live**, with `/delete-account` on it, and the store build is made from it.
3. **Try the age question on a real iPhone** (the owner): under 13, 13 to 15 and 18 or older, with a sandbox Apple Account ([how](native-apps.md#the-age-group)).
4. **Read this file against that build:** each feature named, and each answer, with the flags as they are on in production. Read Apple's limits and questions again.
5. **The Terms on the live site say 13 or older** (B-4956), and the rating is no lower.
6. **Check the care booklet in the app** (B-3874, printing from the iPhone app). Since 2026-12-30 its Print opens the iPhone's own print screen. The listing and the note to the reviewer say so (the owner's yes, 2026-12-31): print a page from a real iPhone before anything is submitted.
7. **Take the final screenshots**, once the look has settled; the UX review sees each at full size. Its asks from the trial set: two or three timeline entries that show who added them, one with a photo; the label check, if its flag is on by then; and the owner's choice of short captions.
8. **Make and fill the review account** just before submitting, so its record is of today. Its address is confirmed, it has no passkey and no two-factor sign-in, and it has accepted the terms. Sign in with it once on the store build.
9. **Paste** the listing, answers and notes, and fill in the blanks.
10. **Submit**, on the owner's yes.
