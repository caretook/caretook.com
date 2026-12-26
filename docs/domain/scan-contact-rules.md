# The contact rules

How a page of contacts or a business card is read ([scan-pages](scan-pages.md)). Read it before touching `contactRules.ts`.

Judged by score: `cards.fixture.ts` (`cards.test.ts`) and `CONTACT_PAGES`; no change may lower one. `cardsHeldout.fixture.ts` holds cards by someone who had read no rule: score a new set **once before** changing a rule for it (that score is the honest one), then learn the general thing from it, never the card.

- **A row holds** two phones in printed order, each with the page's own words for it (`phoneLabel`, `phone2Label`, quiet; saved as the usual label they mean, `phoneLabelFrom`), and an email. Never a fax, a website or a third number.
- **A card** (`wholeCard`: at most 20 rows, one person, no table, no patient, and beside them only places' bare names) is read whole as that person's: the lines over the name too, numbers in printed order, a third left out unsaid. Its practice (`practiceOf`) may stand on two lines, over the name or at the foot; one known only by where it stands is filled and in doubt, as is a title in words no list has. A name in the right column is read a column at a time (`byColumn`). **On a page of several** a third number, or a second one apart from the first, puts `phone2` in doubt; after a line that may be another's name neither a second number nor an email is filled.
- **A slogan** (`isSlogan`: running words, lower case after the first, no number) is no doubt; one with a word of change or "not" ("No longer her doctor") is a note, and still is. One that names a specialty is taken for it only when it is plainly one (`isPlainSpecialty`).
- **A title** right under a clinician's name is the specialty by its ending (`isTitle`: "General Dentistry"); the specialty said again with a name of its own is where they work (`isPracticeOf`: "Lakeside Neurology" under "Neurology").
- **A practice printed over its one person** is that person's place and one row; over several people, or with a phone or address of its own, it is a row.
- **The review** names a number's label in its caption ("Phone (Office)"); it is changed on the contact afterwards.
- **Letters after a name** (`CREDENTIAL`, mostly from public lists): after one it knows, any other capitals are letters too.
