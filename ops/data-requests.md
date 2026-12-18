# Data requests: deletion and copies

What staff do when someone writes in and asks Caretook to delete their account or records, or for a copy of their data. Each request goes the same way. What is promised to people is in the privacy policy and the consumer health data notice, never here. Where data lives, and what a delete clears: [`data-copies.md`](data-copies.md).

## When a request comes in

1. **Write down the day it arrived** and open a case: the answer is due within **45 days** of it. Needing longer, declining and appeals go by the health data notice.
2. **Check who asks.** The request comes from the account's own email address, or we write to that address and wait for its yes before doing anything. A name, a phone number or details of someone's care prove nothing. Never ask for health details or an identity document.
   - **Someone asking for the person** (an agent, a relative): the person answers from the account's address.
   - **An account already deleted:** no address is left to compare with. Go by the earlier case, which holds the account's id. If nothing ties the person to that id, delete nothing and ask the founder.
   - **The care recipient, or someone for them, asking about a group's records:** that person, their legal representative or a group owner may ask. Check an owner by their own account's address. For the others, ask a group owner to confirm, or for something that shows their authority to act: the notice promises never an identity document or health details. Then take it to the founder, who decides each case, within the same 45 days. If records are deleted, _Telling who we shared it with_ (below) applies here too.
3. **Ask what they want**, in writing, if they didn't say: the account alone, or also the entries and todos they added in care groups they share or have left. The records go only when the person asked for that. Those records belong to the group, and its owners hold them for the family: tell the person what the group would lose and that the records otherwise stay as "Former member", and you may suggest they talk to the owners. If they still want them deleted, delete them, within the 45 days: you may warn and confirm, never refuse or stall.
4. **Offer the download first** (_A copy_, below): nothing can be brought back afterwards.
5. **Reasons name the case, nothing else.** They stay in the audit log: no names, addresses or health details.

People can also delete their own account in the app (Settings, Account). Offer it to someone who can sign in.

## Deleting an account

Admins only, on the account's page (`/admin/users`).

1. **Write the account's id in the case** (it's in the page's address). The address is gone afterwards, and the id is the only way back to its page. Ask which AI assistants and calendar apps the person connected: the record of them goes with the account, and _Telling who we shared it with_ (below) needs it.
2. **Not a staff account, never your own.** Remove a staff role first.
3. **The only owner of a shared care group is refused**, with the groups named. Ask the person who should take over, make that member an owner on each group's page, and try again. Staff don't delete a care group: its owner does.
4. **With records: warn the family first.** Doses the person logged go, so a dose that was given can show as due again. Write to the owners of their groups that doses they logged are going and to check with each other before giving one. If deleting would hurt a group, you may also tell its owners, who own its records, that this member asked for theirs to go. Say nothing else about the request, and wait until they've had time to read it, within the 45 days. If telling them could put the person at risk, ask the founder first.
5. **Delete account**: read what goes and what stays, tick the box only if they asked for their records, give the reason, type the account's email.
6. **After a deletion with records, run Delete their records once more** (below): a change already on its way can land just after the deletion.
7. **Tell who we shared it with** (below).
8. **Write to the person that it's done**, what went and what stays, from the lists below. Their address is in the case, no longer in the app.

## Telling who we shared it with

The health data notice promises this when someone asks us to delete their data. Do it the day the deletion is done, before telling the person.

- **Service providers:** Neon, PowerSync, Vercel, Resend, Amazon Web Services and the company that hosts our mailboxes, through each one's privacy or support contact. Check the pages' list and [`data-copies.md`](data-copies.md) for a newer one, and skip one that held nothing of theirs.
- **Others:** Google, for a connected Google Calendar; the company behind a calendar app that followed a feed; the vendor of each assistant connected. We can't know who reads a feed's private link: say so to the person, and that they should also ask these companies themselves.
- **Other members' assistants and calendars** may have received records in a shared group. The staff pages don't list them. When records were deleted, ask a group owner: Group settings, Assistants, shows them the connected assistants, but only each member knows their own calendars. Say no more about the request than the family warning does, and ask the founder first if asking could put the person at risk. Tell the person which ones we couldn't learn of.
- **Say only** that a person whose data we shared with them asked for its deletion, the day, and what they need to find it: an id where they hold one, the email address only for Resend and the mailbox host. Never a health detail.
- **Write in the case** whom you told and when. An answer isn't needed to close it.

## Deleting a deleted account's records

Admins only: `/admin/users/<id>`, the id from the case (or from the audit log: filter by "Deleted an account", and the target link's address holds it). The page shows when the account was deleted.

1. Warn the family first, as above, if it wasn't done. Ask the person which AI assistants and calendar apps they had connected, if the case doesn't say: our record went with the account.
2. **Delete their records**: the reason, and the word DELETE. It can be run again and leaves alone what an earlier run emptied. "Nothing was deleted. Run it again." means someone was changing the same records.
3. **Tell who we shared it with** (above), then the person.

## What goes, and what stays

- **With the account:** the account and sign-in, and care groups only they were in, with all their records; the waitlist entry and contact messages under the account's exact address (a plus-tagged form of it stays). A bounce or complaint record that staff had cleared loses the address.
- **With the records:** the notes, events, doses, vitals and symptoms, and the todos, that they added in any group, for every member; the visits Caretook made for the event series they set up; and what other people typed in those notes and todos.
- **Stays for the other members:** medications, dose times, providers, conditions, allergies, care periods and event series (a series goes on making visits), and medication and condition changes. Without the records, also their entries and todos. What stays shows as added by "Former member".
- **Todos that stay:** one with another member's subtask under it, as "Deleted todo" with its words gone. **Later occurrences of a repeating todo stay**, words and all, also the ones this person made.
- **Problem reports** the person sent go with the account, picture included; the 90 days after closing already took the closed ones. A report holds no entry from a care group, so "with the records" adds nothing for them.
- **Evidence stays**, by bare id: consent, acceptance of the legal pages, and the audit log, where some entries hold the address (one for a cleared bounce names it).
- **The address stays** on an active bounce or complaint record, which stops mail to it, and in our support inbox's copy of a contact message until someone deletes it there (the outbox's own copy goes within about 30 days).
- **Their other devices** keep an unsent copy for up to 30 days; a device with nothing unsent clears its copy when it's next online. Tell the person to sign out, or clear the site's data, on devices they share.
- **Backups and sync storage** keep what was deleted until they roll over: the database's history and backups within 30 days; the sync service compacts its storage every day, but doesn't say how long a removed row can outlast that, so promise no time for it ([`data-copies.md`](data-copies.md)).
- **Elsewhere:** deleting the account or a group removes Caretook's calendar, anything typed into it included, from each Google account still connected, retried for up to 7 days. Not reached: one whose connection was already disconnected, left or ended by removal, or whose token Google refuses, and the calendar of a connect that failed. Two members sharing one Google account: a delete for one can end the other's access before its calendar is removed, which then stays. Disconnecting, leaving and removal leave the calendar there. Calendar subscriptions, downloads, email already sent and what an assistant read aren't reached.

## A copy

**Staff never make, open or see an export**: they never see care data, but for one exception, a problem report the person sent us, which staff open in `/admin` (recorded; the owners aren't told). The person's own download holds their reports (the words, the details, when and whether they were closed, and whether a picture was added, never the picture).

1. **Help the person back in** from the account's page: resend the confirmation, send a password reset, re-enable the account, reset two-factor.
2. **The person downloads it themselves**: Settings, Account, Download my data.
3. **An agent** (someone asking for them): asks the person, who downloads it and passes it on. We send nothing to an agent.
4. **Someone who can't get in** whatever we try: [break-glass](break-glass.md), decided case by case, with the founder. Its rules hold, so promise no copy before that.
