# PRD: Invite, connect and member nudges (onboarding-3)

Backlog items: B-665 (inviting leaves the Timeline), B-858 (connect-assistant nudge), B-901 (onboarding for invited members). B-759 (the install tip) goes to `onboarding-4`. Builds on [`onboarding-2`](onboarding-2-prd.md), whose nudge scheduler, setup record and two-action toast have landed.

## Decisions

| Decision                                                                                                                                                                                                                                                                                                                                | Why                                                                                                                                                                                         | Source                                         | Cost to change later              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | --------------------------------- |
| **Invited members get role-matched nudges after their welcome card:** add your contact details (owner, admin, caretaker, viewer), then log your first entry (whoever can log). Easy viewers get only the welcome. No connect-assistant nudge. This reverses B-670's "toasts for creators only" (2026-11-23); no setup pages or redirect | B-901 is newer and gives no detail; a connect prompt would invite non-creators to share health data with an outside AI. No answer in 30 minutes, so the tool took the recommendation (a579) | asked: as recommended (defaulted on silence)   | medium: people will have met them |
| Member nudges **start when the welcome is dismissed** (`setupDismissed`, already "left" to the scheduler), at any time after. A member who never dismisses it, letting its 14 days lapse included, gets none. Members who dismissed it before this ships get them too                                                                   | The welcome goes first, and no new stored state                                                                                                                                             | assumed                                        | low                               |
| Contact is done once the member has a relationship or shares a phone, email or address **with this group**. First entry is done once **they** logged one                                                                                                                                                                                | Their own work, unlike the creator's "anyone logged"                                                                                                                                        | assumed                                        | low                               |
| Easy roles get no contact nudge                                                                                                                                                                                                                                                                                                         | They can't reach group settings (`easyRoleAllows`)                                                                                                                                          | assumed                                        | low                               |
| **B-759 (install tip) moves to `onboarding-4`**                                                                                                                                                                                                                                                                                         | With it the PRD is nine slices; it shares no code with the nudges. `preferences.md` says cut rather than ask                                                                                | preference                                     | low: planning only                |
| The invite and connect nudges are for **the person who sets the group up** (`setsUpGroup`), not every lone manager as the card was. A lone admin, or an owner who isn't the earliest member, gets no invite prompt                                                                                                                      | The user, B-665 2026-11-23: "a toast nudge for the group's creator"                                                                                                                         | B-665 (the user)                               | low: one rule                     |
| Invite is done once **the group has another member** (synced, offline too). A pending invite doesn't count                                                                                                                                                                                                                              | B-665: "Stops once the group has another member"                                                                                                                                            | B-665 (the user)                               | low                               |
| Connect is done when `connector.listMine` (online) holds a live grant for this group. Until it has answered, offline or on an error it counts as unknown, and the nudge isn't shown                                                                                                                                                     | B-858 says to skip when unknown; `connector_grant` isn't synced, and syncing it is a schema change                                                                                          | B-858 (the user); assumed for the read         | low                               |
| The read is made only when connect is the next nudge (the setter, earlier nudges done or retired, connect not retired), and again on focus, so a connection made in another tab counts                                                                                                                                                  | No call for most people on most screens                                                                                                                                                     | assumed                                        | low                               |
| The connect nudge shows whether or not the Assistants switch is on: its action only opens the settings page, where the owner reads what it does. The switch and the `/connect` consent don't change                                                                                                                                     | B-670 and B-858                                                                                                                                                                             | assumed (B-670 only says it just points there) | low                               |
| `?invite=1` on Members opens the invite sheet once and leaves the address (replace), only for someone who may invite, online, with email invites on. Otherwise the page opens as usual, which already says why                                                                                                                          | B-665: the action must land on the form already open                                                                                                                                        | B-665 (the user); assumed for the rest         | low                               |
| The new nudge ids are stored in `preferences.groupSetup` beside `help` and `entry`. No migration                                                                                                                                                                                                                                        | The record was built to grow                                                                                                                                                                | assumed                                        | low                               |

The skeptic's review is under _Notes_.

## Problem

A lone owner's Timeline carries an "Invite someone" card that never goes until someone joins, and its button reaches the Members page with no form open. Nothing suggests connecting an assistant. Invited members get one line of welcome and nothing after it.

## Solution

Inviting becomes a nudge toast for the group's creator, after the help and first-entry nudges, and opens the invite form. Connecting an assistant is the last nudge. The card leaves the Timeline. Once an invited member dismisses the welcome, they get nudges their role can act on: add contact details, then log a first entry. All of it follows onboarding-2's rhythm: one at a time, the session's first and then hourly, Don't ask again for each on every device.

## User stories

1. As a creator, I want an invite nudge that opens the invite form, so that I can ask for help in one step. (B-665)
2. As a creator, I want the invite nudge to stop once someone else is in the group. (B-665)
3. As a creator, I want no invite card on the Timeline, so that the page is the care. (B-665)
4. As a creator, I want a last nudge pointing at Assistants, skipped when I'm already connected or it can't be known. (B-858)
5. As an invited owner, admin, caretaker or viewer, I want a nudge to add my contact details for this group, so that the others can reach me. (B-901)
6. As an invited member who can log, Easy helper included, I want a nudge for my own first entry. (B-901)
7. As an Easy viewer, I want only the welcome. (B-901)
8. As an invited member, I want Don't ask again and the hourly limit to work as for creators. (B-901)

## Implementation decisions

- **The stored record:** `SETUP_NUDGES` gains `invite`, `connect` and `contact`, appended. The merge, the service, `me` and the device path already carry any listed id.
- **The invite form:** `appUrls` builds the Members URL with `?invite=1`; the invite button opens from it.
- **The scheduler:** the creator's order gains invite (done: another member) and connect (done: connected, or unknown). Its rules don't change.
- **The connection fact:** one hook reads `connector.listMine` while enabled and returns true, false or null (unknown).
- **Member nudges:** the scheduler picks its order by person: the setter's, or else the role's (pure, from the permissions helpers). An unknown role has none. Member facts (has contact details here, has logged an entry) come from the synced copy.

## Testing decisions

- **Unit:** the scheduler (order, done, unknown skipped). Prior art: `setupNudges.test.ts`.
- **Integration:** `me` keeps the new ids. Prior art: `me.int.test.ts`.
- **Component:** the invite form from the URL; each nudge's toast and where Open goes; the Timeline with no card. Prior art: `invites.browser.test.tsx`, `setupNudges.browser.test.tsx`, `timelineWelcome.browser.test.tsx`.
- **e2e:** none. `first-sync` and `invites` don't assert the card.

## Out of scope

- The install tip (B-759, `onboarding-4`).
- Syncing `connector_grant`; the Assistants switch's default; the `/connect` consent.
- The setup pages and the first-open redirect.

## Notes

- Area docs at landing: app-shell (nudges, the card gone), timeline (no card), care-groups if it names the card.
- **Skeptic (go):** the connect row is marked assumed, the lapsed welcome and earlier dismissals are stated, and slice 4 deletes the query only the card used. Nothing declined.
