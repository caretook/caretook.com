# Lab results

A report's values as data, on a Lab results [timeline](timeline.md) entry (`labResults`): one entry is one report.

- ✅ **The shape** (`packages/data/src/db/schema/timeline/labValues.ts`, client-safe): the only place that decides a result's shape, limits, test key and shown flag. Everything else asks it.
  - The entry's `details` are null (no values) or `{ results }`, 1 to 100, beside its text. `{ results: [] }` is refused: removing the last value saves null. No table, no migration: `details` syncs already, and the last save of one entry's values stands.
  - A result: `name`; a number (`value`) or words (`text`: "Negative", "<5"), exactly one; optionally `unit`, a range (`low`, `high` or both, or `rangeText`, never numbers and words) and the printed `flag` (`low`, `high`, `abnormal`). An absent field is left out or null, never `""`.
- **As the report prints it.** No unit is converted, and nothing says what a value means.
- **One test** is one `labTestKey`: case and spaces folded, nothing else ("Glucose" and "Glucose, urine" are two). Each is once per report. Names are stored trimmed, otherwise as typed: compare them only by key.
- **The flag shown** (`labFlag`): the printed one, else Low or High for a number outside its printed range (a bound is inside), else null. Words get only a printed one. A worked-out flag is never stored, so correcting the range corrects it.
- **How a result reads** (`labValueText.ts`, beside the shape): `labValue`, `labRange`, `labFlagWord` and `labResultLine` ("Sodium 131 mmol/L, Low"), in the words' locale. The default Spanish locale (`es-419`) writes "4.1"; `es-ES` writes "4,1": take number marks from the locale, never the language.
- **The Timeline row** (`entrySummary`) shows at most `LAB_ROW_VALUES` (4) results, then "+2 more": tests a search matches by name first, then flagged ones, then the rest, each in the report's order.
- **The entry's page and its print** show every value under Results (`EntryLabResults.tsx`; `LabResultList` is the shared list), in the report's order, the flag as a word.
- **A test's page** (`groups/:groupId/lab-results?test=<name>`, `appUrls.labHistory`; `labHistory.sync.ts`): a name on the entry's page opens every value of that test, newest first, from the device's copy, each in its own unit and range and opening its entry. The name is the newest report's. Easy roles may open it.
- **By hand** (`LabResultsSheet.tsx`, for `canEditFields`): Edit, or "None" with Add, opens every value in one sheet; Save writes the whole list (`commitResults`), with Undo. `labResultsForm.ts` reads what's typed and never guesses: "1,200" where "," is the locale's thousands mark is refused, "<5" is words, and an untouched field keeps exactly what was stored.
- **[Search](search.md)** finds an entry by its tests' names, on the device and the server. Only the server's results show them as an untitled entry's title.
- **An assistant writes them** ([connectors](connectors.md)): `add_lab_results`, and `import_records` through it, take `results`, a text or both. With no text the entry's live document is made empty. `update_entry` gives an entry its first values: only one with none, checked again under its row's lock; values already there are people's to correct.
- **An assistant reads them:** `list_lab_results` (newest first; `test` by `labTestKey`, an unknown one answered with at most 50 test names; `from`, `to`), and `list_timeline`'s text. Always in the report's units, never the member's.
