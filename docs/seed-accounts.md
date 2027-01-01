# Seeded test accounts

`pnpm datastore:start` (and `datastore:reset`) seeds these accounts. Every one signs in with email and password, and they all share the `SEED_USER_PASSWORD` from `packages/data/.env` (no password is set when it's missing). Staging uses its own secret `SEED_USER_PASSWORD`. Everything here is fictional.

The seeds live in `packages/data/src/db/seeds/`. Add a new account there and here.

## Accounts

| Account                    | Name           | Care groups (role)                                                     | Good for                                                     |
| -------------------------- | -------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------ |
| `member@example.com`       | Maya Chen      | All the bells and whistles (owner), Lou's Family (owner)               | the everyday account; two groups                             |
| `caretaker@example.com`    | Jordan Ellis   | All the bells and whistles (caretaker)                                 | a caretaker's view                                           |
| `viewer@example.com`       | Leo Martins    | All the bells and whistles (viewer)                                    | read-only view                                               |
| `easyhelper@example.com`   | Rosa Delgado   | All the bells and whistles (easy helper)                               | the easy roles                                               |
| `onboarding@example.com`   | Hana Sato      | none; nothing set up                                                   | the setup flow; reset with `pnpm datastore:reset:onboarding` |
| `easyviewer@example.com`   | Walter Hughes  | All the bells and whistles (easy viewer)                               | the easy roles                                               |
| `trio@example.com`         | Tess Morgan    | Rivera Family (owner), Okafor Family (caretaker), Chen Family (viewer) | one person, three roles                                      |
| `groupadmin@example.com`   | Grant Okafor   | Rivera Family (admin)                                                  | the group admin role                                         |
| `viewer2@example.com`      | Nina Park      | Rivera Family (viewer), Okafor Family (viewer)                         | a viewer in two groups                                       |
| `owner2@example.com`       | Omar Haddad    | Okafor Family (owner), Chen Family (owner)                             | owning more than one group                                   |
| `solo@example.com`         | Iris Novak     | Solo Care (owner, the only member)                                     | a group of one                                               |
| `basics@example.com`       | Ruth Brindley  | Just the basics (owner)                                                | trying the app by hand: fullest data                         |
| `basicshelper@example.com` | Ben Brindley   | Just the basics (caretaker)                                            | Just the basics as a helper                                  |
| `joiner@example.com`       | Sam Okoro      | none; has a pending request to join All the bells and whistles         | the join request flow                                        |
| `admin@example.com`        | Avery Lindgren | none; site role `admin`                                                | `/admin`                                                     |
| `support@example.com`      | Dana Whitfield | none; site role `support`                                              | `/admin` as support staff                                    |

## Care groups

| Group                      | Cared for                     | Notes                                                                                 |
| -------------------------- | ----------------------------- | ------------------------------------------------------------------------------------- |
| All the bells and whistles | Edith Ashgrove (Grandma Edie) | the main dev group, with most of the seeded data; assistants (connectors) are allowed |
| Lou's Family               | Lou Example (Grandpa Lou)     | a few days of timeline                                                                |
| Rivera Family              | Ana Example (Abuela Ana)      | a small group for trying roles                                                        |
| Okafor Family              | Ben Example                   | a small group for trying roles                                                        |
| Chen Family                | Mei Example                   | a small group for trying roles                                                        |
| Solo Care                  | Ray Example                   | one member                                                                            |
| Just the basics            | Hal Brindley (Grandpa Hal)    | fully set up (providers, medications, events, todos, profile); no test reads it       |

The two template groups, which the demo site will copy for each visitor, are:

- **All the bells and whistles** (Grandma Edie): every feature with at least one good example, sample pictures and documents.
- **Just the basics** (Grandpa Hal): a quiet everyday record with gaps of days.

A first glance sees only the first couple of days, so today and yesterday are the fullest. Today's entries (`seeds/timelineEntries.ts`) are all before 9:00, so a reset or a demo copy made later in the day has nothing logged ahead of it. Each Med time's doses on a day share one `passLogId`, one time and one author.

## The review account

Not seeded: `pnpm review:fill` fills one ordinary account's own empty care group with a copy of _Just the basics_ under new ids, through the app's API, for Apple's reviewer. It signs in to a server on this Mac, or to the live site when `--live` names it too. Steps: [ops/app-store.md](../ops/app-store.md#the-review-account).

## Other seeded things

- **Invites to All the bells and whistles:** an email invite waiting for `sam.invited@example.com` (caretaker), opened at `/invite/DevFamilyEmailInvite-seeded-0001`, and a viewer link at `/invite/DevFamilyViewerLink-seeded-0001`.
- **Access code** for starting a new care group: `/join/CARE-DEMO-0001` (no use limit).

## On staging

Seeding staging also makes every real account (any address not at `@example.com`) an owner of every seeded group, so whoever tests staging sees the fictional data without an invite, and moves the seeded accounts to the current `SEED_USER_PASSWORD` (a hash it can't read is replaced too).

**An agent signs in there** for a release's quickcheck, which runs on staging, signed in, on this Mac (a private stack is for when staging can't be used). The password is in a private file outside the repo, and nothing prints it:

- `node scripts/project/staging.mjs sign-in --as member` (any account above, by the name before the `@`) signs in and saves the browser's state, whose path it prints: `browser.newContext({ storageState })` with it, in WebKit. A script can import `openStaging` instead. The state holds a live session: never copy it into the repo, a report or a message.
- `node scripts/project/staging.mjs check` proves the whole way: signs in on a phone-sized WebKit, loads the app's pages, writes and deletes a note, signs out.
- Anything else a quickcheck writes on staging is made up, and removed at its end.
- No password file, a refused password or Vercel's block: [the runbook](../ops/runbook.md#agents-on-staging).

`APP_ENV=demo` (the demo site) seeds `DEMO_ORDER` (`seeds/index.ts`): no staff, onboarding user, invites, access codes, connectors or real owners. It refuses as staging does (a `demo` marker, a secret password, `INVITE_LINK_KEY`) and moves the passwords too.
