# Platform, shared and product code

Which side a change belongs on, and who may import whom. The map, file by file: `scripts/eslint/platform-map.mjs`. `pnpm lint` holds it (`caretook/platform-boundary`).

## The sides

- **Platform:** people and sign-in, the care group core, permissions, registered apps and devices, the UI kit, the AI queue. A closed list. It imports shared.
- **Shared:** plumbing anyone may use (database client, errors, rate limits, sealing, mail, translation machinery, small helpers). It imports neither side.
- **Assembly:** files that join every area by design (indexes, registries, sync, deletion, export). Not checked; each has its reason in the map.
- **Product:** everything else. It imports platform and shared, never another product.

## Rules

- The platform never knows a product: no import, table, column, role meaning or wording of one.
- A product keeps its data about a group in its own tables.
- New things start in a product, and move only when a second place needs them.
- A change to a platform part fixes every user of it in the same landing.
- An email's template sits with whoever sends it; the sending is shared.

Lint sees imports only. Tables named in SQL text, the sync config and wording are yours to watch.

## When lint refuses

Move the code to its side, or have the product pass it in. Never add to the list of today's crossings (`platform-crossings.json`): it only gets shorter, and a test compares it with `dev`.

**The user's decision:** adding to the map's platform, shared or assembly entries, taking a file off the platform side, and any list entry that needs. After such a change, delete the list and run the command with `--seed`; the test still refuses a crossing the change didn't cause.

```
node scripts/eslint/platform-boundary.mjs                      # takes off entries no longer true
node scripts/eslint/platform-boundary.mjs --move <from> <to>   # carries a moved file's entries (move it in the map too)
```

## Known tangles

Lint can't see these. Each waits for its own plan; add nothing to them.

- `careRecipient.ts` holds health details (the core is the name, preferred name and time zone).
- `careGroup.ts`, `careGroupMember.ts` and `userPreferences.ts` hold product columns.
- `constants/roles.ts` holds the product's lower roles and what they may do.
- `errors/constants.ts` defines product messages of its own; a new message goes in `errors/<area>.ts`.

Shared code that uses the caller and permission types (`AuthUser`, scopes) waits on a decision about roles: don't clear those entries by moving types or roles.
