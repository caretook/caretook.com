# Lab results

A report's values as data, on a Lab results [timeline](timeline.md) entry (`labResults`): one entry is one report. In progress: the plan is `lab-values`.

- ✅ **The shape** (`packages/data/src/db/schema/timeline/labValues.ts`, client-safe): the only place that decides a result's shape, limits, test key and shown flag. Everything else asks it.
  - The entry's `details` are null (no values) or `{ results }`, 1 to 100, beside its text. `{ results: [] }` is refused: removing the last value saves null. No table, no migration: `details` syncs already, and the last save of one entry's values stands.
  - A result: `name`; a number (`value`) or words (`text`: "Negative", "<5"), exactly one; optionally `unit`, a range (`low`, `high` or both, or `rangeText`, never numbers and words) and the printed `flag` (`low`, `high`, `abnormal`). An absent field is left out or null, never `""`.
- **As the report prints it.** No unit is converted, and nothing says what a value means.
- **One test** is one `labTestKey`: case and spaces folded, nothing else ("Glucose" and "Glucose, urine" are two). Each is once per report. Names are stored trimmed, otherwise as typed: compare them only by key.
- **The flag shown** (`labFlag`): the printed one, else Low or High for a number outside its printed range (a bound is inside), else null. Words get only a printed one. A worked-out flag is never stored, so correcting the range corrects it.
