# Paperwork

A paper kept from a visit or a hospital stay (discharge papers, a doctor's orders), on a Paperwork [timeline](timeline.md) entry (`paperwork`; Spanish "Papeles médicos"): one entry is one paper, and its title says which.

- ✅ **The kind** follows [lab results](lab-results.md) through every registry: a page kind with a live document (`NOTE_DOCUMENT_KINDS`), files (`ENTRY_FILE_KINDS`), contacts (`PROVIDER_LINK_KINDS`), events (`EVENT_LINK_KINDS`), to-dos, tags and With (`KIND_ROLES`). Timed or all day, never ahead, never repeating; `body` null. Its Kind filter shows once the group has one (`KINDS_SHOWN_WHEN_USED`).
- ✅ **The summary** (`packages/data/src/db/schema/timeline/paperwork.ts`, client-safe): the entry's `details` are null or `{ summary }`, stored trimmed, 1 to 4,000 characters (`PAPERWORK_LIMITS`); a blank or longer one is refused, so no summary saves null. A field of its own, apart from the entry's text: the last save stands. A delete scrubs it ([data-layer](data-layer.md#scrub)).
- ✅ **Who may do what** is lab results' rule: every member sees one; writers add, change and delete any; an Easy helper adds one and changes their own (`LOGGED_KINDS`); only your own delete comes back. Its files keep the files' audience rule ([documents](documents.md)).
- ✅ **The Timeline row** (`entrySummary`, `EntryBody`): the title, "Paperwork" when untitled; the summary, two lines with "More"; then its text. Its files' count (`ROW_FILE_KINDS`, `FilesMark`) is no link: the files are on its page, which the row opens.
- ✅ **No draft:** `/entries/new?kind=paperwork` is not found (`loadEntry`), and no menu adds one.
- ✅ **[Search](search.md)** finds one by its title and by a word of its summary, on the device (a body field of `entrySearchDocument`) and the server (matched at query time, weight B; the snippet shows it).
- ✅ **An assistant reads it** ([connectors](connectors.md)): `list_timeline` gives its title and summary, as a note's text; its files stay under the group's file switch. No tool adds one, no import takes one, and `append_to_entry` and `update_entry` refuse one (`assistantActionService:notEditable`).
- ✅ **A member's records deletion** takes the papers they added (`recordsDeletionService`).
