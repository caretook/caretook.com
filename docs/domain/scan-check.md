# What a scan's check asks

✅ One way to ask, for every kind of scan: only a value the scan isn't sure of, over the line it was read from, with a few answers and "Other". What is wrong yet sure is asked by the review's own rules, one a kind. Devices: [scan-displays](scan-displays.md). The rest of the review: [scan-pages](scan-pages.md).

## The question

`StripQuestion` (`components/scan/`): the question, the printed line as a picture or in words, the answers as read first, "Other" with its box. `answers` come from what exists (a number's two readings, near names, a second value printed), never a new source. An answer may set several values (`values`: a number and its range).

## The sections

✅ The shape of every check: the rows of a page (lists, contacts, lab reports, papers), a label's values, the devices' readings (the user: "it feels better to see the good before the questions"; "just show one check at a time", then to a "checked" section).

1. **Read clearly:** open, a line each (`ReviewCompact.short`; at 320 px a long name puts its range under it), never folded; a paper's under their kinds' headings (`groups.whole`), a kind of one row with an icon under none. Rows that only wait for a day stand here too and show their tick, but none is saved before the person says the day (`forDay`); one ticked off stays off. What one tap says of every sure row (a list's directions) stands right under them, outside the count.
2. **To check:** one card (`CheckCard`), the thing it is at of how many over it. The order is fixed as the check opens (`things`): the page's day, days in doubt, dates that read two ways, the question over a list, what is asked over rows, then row by row, a paper's by kind. The lines over a list that ask nothing stand over the card. A row stays on the card to its last question. One with no question for it is asked as a whole: "Add this?", "Update this?", "Stop this?" (`ReviewWords.acting`), its yes the tick, first in one group of answers under the printed line: then "Add as a new one", "Leave out". "Fix it" is no answer: a word at the right under that line (`FixTap`). A day typed there waits for "Use this".
3. **Checked:** what was answered or left out, newest on top; a question over rows ("Urine or blood?") and its rows, one typed too, one block. No "?" and no amber there, answered or left out (`Settled`). Every row is short: its name, the rest in a line, the answer in words (`CheckedItem`). "Change", at the right, is the one way back: it asks again right there. One thing is asked at a time: the card waits out of sight, what was typed in it kept, until that answer is given (`changed`), or the foot's count brings it back. Under the last line, a paper's choice about a kind none of which was read clearly (`choicesAt`).
4. **Other lines, left out:** closed and unticked: past results, a test the page says twice, and lines that may be no result (`doubt: "missed"`). They ask nothing and never hold Save; a tap adds one. Open only where the page has nothing else.

A row whose tick stops or changes what the group has, one its page holds, and one the group has but the page says otherwise (`seen`; a list's at another strength, with nothing to say which of the group's it is) are to check, never other lines.

**The next card takes the last one's place:** the focus goes to its question, never to an answer, and for a moment the review takes no tap (`GUARD`). It scrolls only to bring its answers clear.

**The top is short:** what was found, then its day and count, each said once. **"Read as" is the last line of the scroll** (`ReadAsLine`), a quiet "Not a lab report?".

**A label's things are its values asked** (`valueThings`): name and strength, which Add needs, then the contacts; answered, never back among the sure lines. **Devices' are the readings,** a card a photo ([scan-displays](scan-displays.md)): one with nothing to ask stands above, or below if read later.

**The one primary is never dead:** while a row waits for a day, a label for its name or strength, or nothing is to add yet, it reads "n to check" and goes to the card; then it adds, with its count, and "n to check" stands beside it; with nothing to add or ask it is Done. A paper is something to save by itself (`saveNone`): its primary is always Save.

## A page of rows

`ScanReview`'s `rowQuestions`. A row in doubt asks one question at a time (`rowAsks`).

- **"Change" stands on every answered line:** a tap opens the row at the value answered, and asks a row left out again. A row nobody asked about says nothing.
- **As read settles it** (`settleRow`, which keeps what the reader understood of a number); anything else is an edit. A value `rules.holds` names is never settled as read: it is asked again.
- **The last answer ticks the row.** A card nobody answered is left out on Save, though its row is ticked (`unsaid`); the toast says how many.
- **No way round a question:** "Add as a new one", and the tick of a row the group has or the page says twice, go to a value still in doubt first (`toDoubt`). Words left in "Other" are its answer on Save, which waits where the row still isn't ticked (`takeOthers`).
- **"Leave it out"** (`ReviewRow.left`) is a hold like any other (`holdsOf`): only the person's own act on that row lifts it, and its tick asks again where something is still in doubt.
- **"Add this?"** asks about a row doubted as a whole (`lines`), or in a value its kind has no question for.
- **What a group shares is asked once,** never row by row: the page's day, a date over its rows, lines over the list. Past results ask nothing.
- **A value asked over the rows that stand together** (`rowQuestions.over`; a lab page's "Urine or blood?"): one `StripQuestion` over them, counted once, before anything else of theirs; "Other" has each ask its own, and "Change" on the answer asks again.
- **A day read whole but in doubt** (`ReviewGroups.confirm`) is one question for every row that has it: a tap says it for them all, "Another day" changes it for them all, and a tap on the answer asks again. **No row is saved under a day turned down or erased:** "Another day", or a day emptied, puts the doubt back on every row it was said for (`takeBackAll`), until a whole day stands: a blank "Another day" is one to check, and Add goes to it. Another day reaches the rows the group had under the day in doubt too: one it has no more leaves the fold and stands under the question. A stored entry with one date on the page asks no day: its rows go on the entry whatever it is. A row doubted in nothing else asks nothing of its own; one with another day in doubt is a second question, by its name.
- **An opened row ends in one of two ways.** Where it is asked, "Use this" is the answer and "Back" leaves it unanswered. Where nothing is asked, "Done" only closes it, keeping what was typed; "Put back" shows once something was.

A kind's questions are pure and beside its rules: `labQuestions`, `contactQuestions`, `listQuestions`, `paperQuestions`. Each gives the printed line it is about (`printedFor`: two lines at most, never a whole entry).

## A list's directions

**A medicine's tick stands for its name and strength, never its directions** (`ReviewRules.apart`). In doubt or not they hold no tick, and each row asks "Are the directions right?" (`rowQuestions.apart`).

- **Said right** (`ReviewRow.said`: the Yes, or typed by the person) they are saved, with the schedule read from them. Not said, a new medicine gets neither (`listedAsSaid`; the toast says how many) and one the group has keeps its own (`updateAsSaid`).
- **One tap under the rows** says it for those in sight with no mark, from two, never for a row with a card (`asksAlone`); its Undo takes it back, and beside it is said once for all (`allRight`). Those rows show their piece and "Fix it". Asked alone: directions the reader marked, a row or page in doubt, and words that say how often in two ways (`saysTwoOftens`, `checkListed`).
- **An update** is worked out from the page as read, so saying its directions right keeps its tick. One that changes nothing else is ticked by saying them right; its own tick says so too, but where they are marked.
- A name on no drug list never ticks by itself; the nearest listed ones are offered before the word as printed, each marked "Similar name".

## A paper's rows

`paperQuestions`: a medicine for home as a list's, its directions too (`directionsIn` says which rows would write them); which of the group's several it means, or a new one; when a dose was given; a contact as a page of contacts asks it (`contactQuestions`, its words from `useContactFields`).

- **When:** a day and time (a dose's, a stay's, a visit's) read whole but in doubt is asked; "Other" opens the row's own boxes (`RowAsk.opens`). One the paper doesn't print whole is no question (nobody at home knows it): the row says its doses aren't logged, over its printed words, with "Fix it" (`rowQuestions.shows`).
- **A stop or a change is never asked "Add this?"** (`rowQuestions.whole`) and never ticked by an answer: its card says what it would do (a stop in one sentence) over the words that say so, and asks "Stop this?" or "Update this?". Only a change of nothing but directions is ticked by the yes to them.
- **Several photos** (`inPhotos`): a row's piece is cut from the one photo its lines stand in; in none, or in two, its words show.

## The photo

- `ScanFound.pictures`: each photo with its lines as they lie in it, small print's from its bands. None for a PDF, pasted text or a live scan. **In memory only:** never stored, logged, sent or kept with an entry.
- A row says which photo it is from (`ScanRow.photo`): a second page adds its own (`growScan`).
- `lib/scan/rowStrip.ts` finds a printed line by its words, a table's as its pieces side by side, and cuts it with the gaps closed up. A line too long to be read at a phone's width is parted at a gap between words. Two places that fit alike, or none: the words show. Cut once, as the check opens (`useRowStrips`), its place sized from the start (`placeOf`).
- **Cut to be read by a person:** from the photo as taken (`ScanPicture.original`), not the 2,000 px copy that was read, each line at its own height. That photo is decoded once a check, one photo at a time, and let go at once, as its reading did; one the page can't open (a HEIC on Android) is cut from the copy.
- **A tap on a piece** opens the whole photo at that line, framed (`PhotoFull`, the one photo viewer of every check).
