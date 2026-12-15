# Breach procedure

> This is the team's working procedure, written to meet the FTC Health Breach Notification Rule (16 CFR Part 318, as amended in 2024) and what the privacy policy promises. It is not legal advice. Where the law leaves a question open, the line is marked **founder decides**: the founder makes the call, and until then we act on the safer reading written there. In a real incident the founder gets legal advice, without letting any deadline below wait for it.

What Caretook does when health information may have been reached by someone who shouldn't have it: deciding whether it's a breach, the first hour, finding out who and what, the deadlines, the notices, and the record kept afterwards. Looking at care data to find out goes through [`break-glass.md`](break-glass.md); where every copy lives is [`data-copies.md`](data-copies.md).

## What we promised

The privacy policy (`apps/web/app/routes/marketing/privacy/content.ts`, _If there's a breach_) says that if we discover a breach of security of unsecured personal health records, including an unauthorized acquisition or disclosure of identifiable health information, we will:

- notify the affected individuals **without unreasonable delay and no later than 60 calendar days after discovery**;
- notify the **Federal Trade Commission**;
- notify **the media** where the Rule requires it;
- give **any notices state law requires**;
- and that each notice describes what happened, what information was involved, what we are doing about it, and what people can do to protect themselves.

Every clock and notice below keeps those promises. If this file and the policy ever differ, the policy is what people were told: change this file, or change the policy first (and tell people first: [`legal-changes.md`](legal-changes.md)).

## What counts as a breach

A **breach** is the acquisition of **unsecured** identifiable health information without the person's authorization. Under the Rule:

- **Identifiable health information** is anything about a person's health or care that identifies them or could: in Caretook, everything listed as _care data_ in `data-copies.md` (timeline entries, notes, vitals, medications, providers, care periods, allergies, conditions, profiles, documents), together with the name, group or account it's tied to. Account details alone (a name and email with nothing about care) are people data; a leak of them still goes through this procedure, but whether it is a breach under the Rule is a question each time (**founder decides**; until then, it is one).
- **Unauthorized disclosure counts**, not only theft: our own code or staff sharing care data in a way the person didn't agree to is a breach (the 2024 amendment says so). Examples here: a permissions bug that shows one group's records to someone outside it; a calendar feed or Google push sending details when the consent or the owners' switch said generic; an assistant reaching a group whose owners turned it off; an email carrying health details to the wrong address; a staff member looking at care data outside `break-glass.md`.
- **Access is presumed to be acquisition.** When someone reached the data without authorization, treat it as acquired unless we have reliable evidence it wasn't (or couldn't have been). Write that evidence down; without it, it's a breach.
- **Unsecured** means not encrypted in a way that makes it unreadable to whoever got it. Vendors' encryption at rest doesn't help when the data was reached through the app, a database credential, a vendor's console or a vendor's own staff: treat those as unsecured. Only data that left as ciphertext whose key did not leave with it is secured.
- **A vendor's breach is ours too.** A breach at Neon, PowerSync, Vercel, Resend or any other service provider in `data-copies.md` that reaches our users' data counts as our breach, and the clocks run for us.
- **Not a breach:** what a member sends, with their consent, to their own assistant, Google calendar or calendar app (`data-copies.md`: AI vendors, Google Calendar, Calendar feeds). What that vendor or app does with it afterwards is under its own terms. A leak at **our** end of those links (the wrong group sent, consent not checked) is a breach.

When in doubt, it's a suspected breach and this procedure runs; it stops only when the record says, with reasons, that it wasn't one.

## Who runs it

- **The incident lead** is the founder, or a named staff member the founder hands it to in writing. The lead decides, keeps the record and sends the notices.
- **Discovery** is the first day anyone at Caretook (staff, a contractor) knew of the breach, or would have known with reasonable care. It is not the day the lead was told, nor the day the investigation ended. A vendor's notice to us is the latest it can be; if we should have known earlier, it's earlier (**founder decides** which day counts for a vendor's breach; until then, the earliest one, the day the vendor itself found it included).
- Anyone who notices something tells the lead at once, by a channel that isn't the possibly breached one, with what they saw and when. They don't investigate alone, delete anything, or tell users before the lead decides.

## The first hour

1. **Open the record** (_The record_, below): the time it was noticed, by whom, and what was seen. Name it `incident <date> <short name>`; it is the case id for every `Database access` grant and reason from now on. Keep timestamps on every step after this.
2. **Contain it**, as fits what happened; stopping the leak comes before understanding it:
   - **A leaked secret or credential:** rotate it at once (`runbook.md`, _Rotation_; for `BETTER_AUTH_SECRET`, its _In a hurry_ steps, which sign every device out). A leaked database role: change its password in Neon and redeploy.
   - **An account being misused:** disable it in `/admin/users` (ends its sessions and assistants at once).
   - **A staff member's access:** revoke their `Database access` grant (`break-glass.md`, step 5) and remove their staff role; remove them from the Neon, PowerSync, Vercel, Resend and GitHub teams.
   - **A bug that shares data:** roll back to the last good deploy (`runbook.md`, _Rollback_), or turn the feature off (the group's assistant switch, the details switch). If nothing narrower works, take the site down in Vercel: being down is better than leaking.
   - **A vendor's breach:** follow the vendor's advice; rotate whatever credential we hold there.
3. **Keep the evidence.** Delete nothing that shows what happened, and stop anything that would.
   - Vercel's runtime logs and GitHub's run logs expire quickly (`data-copies.md`: Vercel logs, GitHub Actions). Save the relevant lines (paths, statuses, times, ids, error codes) into the record now. Our log lines carry ids and codes only; a line that holds care data isn't copied (`break-glass.md`, _Never_).
   - The audit log (`/admin/audit`) can't be changed or deleted. Note the entries that matter by time and id.
   - When the database itself is evidence (rows changed or removed), make a Neon branch at a time just before the change. It is a full copy of care data: record it in the record and in `data-copies.md` while it exists, and delete it when the record is closed.
   - Ask any vendor involved, in writing, to keep its logs for the incident.
4. **Look only through break-glass.** If finding out needs care data, grant `Database access` with the incident as the reason and case id (`break-glass.md`, _When_ 2). Never the Neon SQL editor or a vendor's dashboard to read care data.

## Who and what was affected

Answer these in the record, each with how it was found:

- **When it started and when it stopped.** Deploy times (Vercel, GitHub), the audit log, request logs.
- **Which copies were reached.** Go row by row through `data-copies.md` (Postgres, Neon history, PowerSync storage, the outbox, Resend, logs, devices) and mark each reached, not reached or unknown.
- **Which groups and accounts.** By id, from the logs and the audit log, then through `Database access` if needed. Stay inside what the question needs (`break-glass.md`, step 4).
- **What kinds of information.** The record lists kinds (medications, notes, a care recipient's conditions, emails), never the values.
- **How many people, and where they live.** Count every affected person: members, and the care recipients, emergency contacts and other people named in the reached records. Count them **per state**, from the group's time zone and what members tell us, and mark it as an estimate; it decides the media notice and state laws.
- **Who got it, if known**: a named party, an unknown attacker, another group's member.

Care recipients often have no account and no address with us. How to reach them (through the group's owners, or a substitute notice) is for the **founder to decide**; until then, plan both.

## The clocks

Every clock runs from **discovery**, not from the end of the investigation. Don't wait to know everything: a notice can say what is still unknown, and a second notice can follow.

| Who                                               | When                                                                                                                                                                                                                                                                          | Under      |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| **Affected individuals**                          | without unreasonable delay, and **no later than 60 calendar days after discovery**. 60 days is a limit, not a target: send as soon as the notice can be accurate.                                                                                                             | the Rule   |
| **The FTC**, 500 or more people affected          | **at the same time as** the individuals' notice (so also within 60 days), on the FTC's form at ftc.gov ("Notice of Breach of Health Information").                                                                                                                            | the Rule   |
| **The FTC**, fewer than 500                       | logged in the record, and every such breach of the year sent on the FTC's form **within 60 calendar days after the calendar year ends** (by about the start of March). The lead may also send it sooner.                                                                      | the Rule   |
| **The media**, 500 or more residents of one state | prominent media serving that state, **within 60 calendar days after discovery**, with the same content as the individuals' notice.                                                                                                                                            | the Rule   |
| **States** (attorneys general, residents)         | each state's own law, which can be **shorter than 60 days**: Washington's breach law (RCW 19.255) asks for 30 days, and its attorney general when more than 500 Washington residents are affected; others differ. The shortest applicable deadline wins.                      | state laws |
| **Washington's My Health My Data Act**            | its consumer health data rules apply to Washington residents (the health data notice, `/health-data-privacy`); whether a breach adds duties under it: **founder decides**; until then, assume it does, and keep every Washington resident's notice on the 30-day clock above. | Washington |

- **Plan for 30 days.** Unless the founder, on legal advice, decides that no state law with a shorter clock applies, aim to send every notice within 30 days of discovery; that keeps Washington's clock and the policy's promise at once.
- **Law enforcement** can ask us in writing to delay a notice because it would hurt an investigation. Keep the request in the record; the delay lasts only as long as it says (**founder decides** whether to delay at all; until then, and without the request in writing, no notice waits).
- Put each deadline as a date in the record on day one.

## The notices

Every notice is in plain language and says:

1. **What happened**, with the date of the breach and the date we discovered it (or that the breach date isn't known).
2. **Who got the information**, if we know: the party's name, or a description.
3. **What information was involved**: the kinds (for example: names, email addresses, medications, notes, conditions), never the values themselves.
4. **What people can do to protect themselves**: for example, review the group's members and sessions, sign out other devices, watch for messages pretending to be Caretook, disconnect assistants or calendars.
5. **What we are doing**: to investigate, to limit the harm, and to stop it happening again.
6. **How to reach us**: at least two of the support email (`SUPPORT_EMAIL`), a web page, a postal address, or a toll-free number.

How it is sent:

- **Individuals:** email to the account's address, which the Rule allows only where the person chose email as the way to reach them (**founder decides** whether signing up by email is that choice; until then, it isn't, so first-class mail goes too wherever we hold a postal address, and someone without one also counts as a person we can't reach, below), together with a notice inside the app; otherwise first-class mail. The one in-app channel today is the site-wide announcement (`/admin`, settings): it reaches everyone, so its text names no group or person.
- **People we can't reach** (no address, or a returned notice), 10 or more of them: a substitute notice, a clear notice on the home page for 90 days or in major print or broadcast media where they live, with a toll-free number open for 90 days. Fewer than 10: another way that reaches them (**founder decides** which; until then, every other way we hold, such as a phone number, and the home page notice as well).
- **Urgent misuse possible:** phone or another fast channel as well, never instead.
- **The FTC:** its online form, filled in from the record.
- **The media:** a press release to prominent outlets in the affected state, the notice's content.
- **Before sending:** the founder gets legal advice on the notice and approves it. The notice holds no care details of anyone, and no ids.

The group's owners also get `break-glass.md`'s _Afterwards_ notice for any look at their group's data made during the incident; it can go in the same email.

## Vendors' duties to us

- **Each service provider** (Neon, PowerSync, Vercel, Resend, and any new one in `data-copies.md`) must tell us of a breach of our users' data without unreasonable delay and within 60 calendar days of finding it, naming the affected accounts where it can. The Rule also asks us to **tell each provider, when we sign up, that it serves a vendor of personal health records**: do that in writing before production has real users, and note the date in its row of `data-copies.md`.
- **Their notice periods** are in their DPAs: `data-copies.md`'s _Breach terms_ column (several are still **to confirm**; confirming them is the user's step before going live).
- **Where their notices arrive:** each vendor account's owner email. That inbox is read by the named people (`break-glass.md`, _Who may_), and a vendor's security notice starts this procedure the day it arrives.
- **Member-chosen services** (an assistant's vendor, Google, a calendar app) aren't our providers: their breaches aren't ours to notify, but if one reaches us, tell the members who connected them.

## The record

One record per incident, suspected or confirmed, kept with the case (there is no ticket system yet: a document in the team's own storage, never the public repository, a chat or an AI tool). It holds ids, kinds and counts, never care data itself.

- The case id; when it was noticed, by whom; the discovery date and why that date.
- Each containment and evidence step, with its time.
- What was reached (the `data-copies.md` walk), the groups and accounts by id, the kinds of information, the counts per state, who got it.
- The decision: breach or not, under which law, and why; the evidence behind "not acquired" if that was the call.
- Each deadline, and each notice: to whom, how, when, its text; the FTC form's confirmation; media outlets and dates; state filings.
- Every `Database access` grant and revoke made for it (`break-glass.md`).
- What changed afterwards: fixes (with their backlog ids), `data-copies.md` and runbook updates, the Neon branch deleted.

Afterwards:

- **Fewer than 500 people:** the breach goes on the year's FTC log, sent within 60 days after the year ends. Keep a running list of the year's breaches next to the records.
- **Keep the record** for at least six years (**founder decides** how long; until then, none is deleted), including incidents judged not to be breaches.
- **Close it** only when every notice is sent, the evidence branch and saved log lines holding anything sensitive are gone, and the fixes are filed. A short review (what let it happen, what found it, how long each step took) goes into the record, and lasting changes into this file.
