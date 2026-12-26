# The contact rules

How a page of contacts or a business card is read ([scan-pages](scan-pages.md)). Read it before touching `contactRules.ts`.

Judged by score: `cards.fixture.ts` (`cards.test.ts`) and `CONTACT_PAGES`; no change may lower one. `cardsHeldout.fixture.ts` holds cards written by someone who had read no rule: a floor, and **no rule is ever made for one**.

- **A row holds** two phones in printed order, each with the page's own words for it (`phoneLabel`, `phone2Label`, quiet; saved as the usual label they mean, `phoneLabelFrom`), and an email. Never a fax, a website or a third number.
- **On a card** (the whole text is one contact, and no table) a number or an email standing anywhere is its own, and a third number is left out unsaid. **On a page of several** a third number, or a second one apart from the first, puts `phone2` in doubt; after a line that may be another's name neither a second number nor an email is filled.
- **A slogan** (`isSlogan`: running words, lower case after the first, no number) is no doubt; one with a word of change or "not" ("No longer her doctor") is a note, and still is. One that names a specialty is taken for it only when it is plainly one (`isPlainSpecialty`).
- **A title** right under a clinician's name is the specialty by its ending (`isTitle`: "General Dentistry"); the specialty said again with a name of its own is where they work (`isPracticeOf`: "Lakeside Neurology" under "Neurology").
- **A practice printed over its one person** is that person's place and one row; over several people, or with a phone or address of its own, it is a row.
- **The review** names a number's label in its caption ("Phone (Office)"); it is changed on the contact afterwards.
