# Changing the legal pages

How the privacy policy (`/privacy`), the terms (`/terms`) and the consumer health data notice (`/health-data-privacy`) change once people rely on them. The pages promise a notice in the app before an important change takes effect, and that a change needing someone's agreement doesn't apply to them before they agree. These steps keep both promises.

- The pages promise only what [`data-copies.md`](data-copies.md) says is true. When a vendor, a setting or a feature changes what is true, the register changes first, then the page.
- **A change to a privacy promise is the founder's call**, small or not: what is collected, why, who gets it, how long it's kept, what a deletion removes. No agent or staff member decides one.

## Which kind of change

| Kind                | What it is                                                                                                                                                                                     | Steps                               |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| **Small**           | the pages promise the same as before: a typo, a clearer sentence, a fixed link, a translation brought in line                                                                                  | _Every edit_                        |
| **Important**       | someone could care that it changed: a new kind of information, a new service provider or recipient, a new purpose, something kept longer, a promise dropped, the price, who is liable for what | _Every edit_ and _An important one_ |
| **Needs agreement** | it uses or shares what people already gave us in a way the pages they agreed to don't allow, the law asks for consent, or it takes away something the terms gave them                          | _One that needs people's agreement_ |

Unsure which? Take the stricter kind and ask the founder.

## Every edit

1. Edit the page's `content.ts` and `content.es.ts` (`apps/web/app/routes/marketing/<page>/`) together: the Spanish says the same.
2. Move `lastUpdated` in both, and that document's date in `LEGAL_VERSIONS` (`packages/data/src/domain/auth/legalRules.ts`), to the day the change takes effect. New acceptances record that version; `legalVersions.test.ts` fails when the two differ.
3. When the words beside the sign-up checkbox change, move `LEGAL_VERSIONS.wording` too.
4. Look for the same promise elsewhere: the other two pages, the FAQ, Home's privacy promise, Features, [`data-requests.md`](data-requests.md) and [`breach-procedure.md`](breach-procedure.md).

## An important one

1. **Write the text** and hold it on its branch. The founder approves the words and the day it takes effect.
2. **Post the notice before that day**: `/admin/settings`, Announcement (admins; it asks for a reason). Say what changes, from which day, and where to read more. The founder picks how long before.
   - It shows **as soon as it's saved**: it can't be scheduled, so post it on the day it should start.
   - **Set its end**, some time after the change takes effect; without one it stays until someone clears it.
   - There is one announcement at a time, so it replaces any other, and nothing may replace it before its end.
   - It's one text of at most 280 characters for everyone: write it in English and Spanish within that.
   - It shows inside the app only, and a person can dismiss it. The pages promise no email.
3. **Merge on the day**, and release it the same day: the page changes when the text reaches `main`. Text merged early goes out with the next release, before its date.
4. **Check** that `/privacy`, `/terms` or `/health-data-privacy`, and its `/es` page, show the new text and date.
5. Keep the notice's words and days: the audit log (`/admin/audit`) has each change to the announcement.

## One that needs people's agreement

**Don't ship it.** The app can't yet ask people to accept new terms, so nobody could agree, and the pages say the change doesn't apply to them until they do. It waits until the accept-again prompt (B-562) is built. Posting a notice, or someone going on using Caretook, isn't agreement.

That holds for the feature behind the change as well as the text.

## Changes on the user's word

The choices behind a changed promise, newest first.

- **2026-12-22, a phone's notification can say that a todo is due, or that something is due or not marked (B-3156, B-3164, B-3166).** Both privacy pages said a phone's notification says only that there is an event and when. With dose and todo reminders sent to devices, they now say it can also say that a todo is due, or that something is due or not marked yet, and when, never a medicine or a name; the health data notice adds that Apple, Google and browsers' makers see when each one is sent, dose reminders included. The user chose the feature and the change to both pages on 2026-12-21 (a2923), and approved these words, with no notice in the app (a2927). Both pages' dates, `LEGAL_VERSIONS.privacy` and `LEGAL_VERSIONS.healthDataPrivacy` are 2026-12-22.
- **2026-12-20, a group's owners and admins can enter a member's contact details (B-2976).** The privacy policy says a group's owners and admins can enter a phone number, an email, an address and a relationship for a member, for that group, without asking first, that everyone in the group sees them in place of the account's, and that the member can change or remove them. It also says that, once someone agrees, their account's contact details show in every group they are in, now or later, and that a group's details for a member go when they leave, are removed or delete their account. The health data notice names the details owners and admins enter. The user's answer on 2026-12-20 (a2790): 'Approve the words, no notice'. Both pages' dates, `LEGAL_VERSIONS.privacy` and `LEGAL_VERSIONS.healthDataPrivacy` are 2026-12-20.
- **2026-12-19, we count visits to our public pages (B-2740).** The privacy policy's _Information collected automatically_ says what is counted each day (page opens by language, how many came from outside our site, and the name of the site that sent them), and _How long we keep it_ says the daily totals are kept with no end date. The user approved the words and skipping the notice in the app on 2026-12-19 (a2636), and keeping the totals with no end date, with its line (a2642). No notice, because only totals are kept, nothing about any person. The privacy policy's date and `LEGAL_VERSIONS.privacy` are 2026-12-19.
- **2026-12-18, a care group's records belong to the group (B-2768).** The user: 'Our privacy/ownership goal is that the GROUP data belongs to the family. Not that everything any user ever entered belongs to them'; 'we can fix terms a bit to clarify that the owners own the data you entered into the group, not you'; the ask-us deletion stays ('if they WANT to do that, it is their right, but having a guardrail is good'). The terms' _Your content_ says a group's content belongs to the group, its owners controlling it; the privacy policy and the health data notice keep the deletion on request, now saying staff first tell the person what the group would lose and may tell its owners, and still delete within the request's time limit (Washington's MHMDA); About says it belongs to your family; Home stays as it was, on the user's word ('leave the home page alone'). The user approved the words. The dates and `LEGAL_VERSIONS` stay launch day's, as above. Before launch, so no notice and no agreement to ask for.
- **2026-12-18, the beta list is a request to join (B-2860).** On the user's word, no page says "beta": the privacy policy, its demo page and the health data notice say people ask to join Caretook and call the entries requests to join, as the site's button and the invitation email do. The promise is the same (what is kept, for how long, who sees it), so a small change. The dates and `LEGAL_VERSIONS` stay launch day's, on the user's word: production is up, but nobody has accepted the terms and only alpha testers and a crawler have seen the site, so no acceptance names the older words. No notice.
- **2026-12-18, the waitlist is the beta list (B-2734).** The user: 'it is really an active beta signup where we manually approve people'. The privacy policy, its demo page and the health data notice call the list the beta list; the promise is the same (what is kept, for how long, who sees it), so a small change. The dates and `LEGAL_VERSIONS` stay launch day's, as above: the text ships in the launch release. Before launch, so no notice.
- **Launch day: staff may use AI tools on support messages, problem reports and account admin (B-2646).** The user: "Doesn't use ai on your group data, but may process reported problems, or triage account admin data with ai tools"; they added support messages the same day. The privacy policy, the health data notice, the FAQ and Features now say Caretook itself doesn't use AI on a care group's records, and both legal pages name Anthropic as a service provider; the demo's page names the AI tools too. The user approved the draft; the demo's sentence, the providers' intro, "terms for business customers" and "apart from what a message or a report's picture shows" were added after, so the pages agree. Features for care records keep the stricter promise: nothing kept, nothing trained on. The date stays launch day's, and so does `LEGAL_VERSIONS`: the text ships in the launch release, so nobody accepted the page without it on production. Before launch, so no notice.
- **Launch day: Google Calendar is "coming soon", and both privacy pages take the launch date (B-2624).** The user: 'Google approval can be marked "coming soon" everywhere it is mentioned'. The privacy policy and the health data notice say it once in every section that reads as if Google Calendar works today, as the app does; the rest describes it as it will work. When Google opens, take the words out (_Every edit_). Both pages carry launch day's date, on the user's word; the terms keep theirs. Earlier drafts already used 2026-12-17, 2026-12-18 and 2026-12-19 as versions, so only acceptances made after launch tell which words someone saw. `CONNECTOR_CONSENT_VERSION` (the assistants' consent) stays `2026-12-19`: its words didn't change, a recorded version names the words, and nobody is asked again. Before launch, so no notice.
- **2026-12-16, the demo has its own privacy page (B-2601).** The demo served production's whole policy. The user: "We should NOT be providing a privacy policy for the demo site that is NEARLY as comprehensive as prod"; they read the page and approved it. The demo's `/privacy` (EN, ES) is now a short page of its own (`privacy/demoContent.ts`), and the policy's _The demo_ points to it. The short page carries what that section promised, with what stays after a reset. The demo still serves the whole health data notice, as visitors may type health details there. On the user's word, deleting your account deletes your problem reports, on the demo too. The page has no version in `LEGAL_VERSIONS`: a visitor accepts nothing. Before launch, so no notice.
- **2026-12-16, the demo keeps problem reports (B-2599).** The privacy policy said a demo reset deletes everything. The user wants the reports sent from the demo ("we WANT those reports"; "it is fine if they stay in the demo db as long as they don't get cleaned on a reset"), so _The demo_ now says they are kept, and what they hold: the words, any picture, the technical details. The sender's account and address still go at a reset. Kept until 90 days after staff close a report, as everywhere. Before launch, so no notice.

## Ready wording

Text the founder has read, or reads with the rest, for something not built yet. It goes on the pages in the release that ships the feature, as _An important one_, once checked again against what was built. Nothing is waiting now: the problem-reports wording (B-2065) was used on 2026-12-17.
