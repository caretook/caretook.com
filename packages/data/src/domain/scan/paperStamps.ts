import { CREDENTIAL } from "./credentials";

// What a chart prints of itself beside what it says: who signed a section and when, when a page was printed, when a
// test was ordered. Their days are the paper's own handling, never a visit, and a signer is no part of a condition.

const DATE = String.raw`\d{1,4}[/.-](?:\d{1,2}|\p{L}{3})[/.-]\d{1,4}`;
const CLOCK = String.raw`\d{1,2}:\d{2}`;
/** A section's signer and moment in brackets: "Vitals (Sam Reyes; 2/25/2031 2:05 PM)". */
const SIGNED_SECTION = new RegExp(String.raw`\([^()]*;\s*${DATE},?\s+${CLOCK}[^()]*\)\s*$`, "iu");
/** "Signed electronically by …", "Electronically signed on …". */
const SIGNATURE =
  /^(?:(?:electronically|digitally)\s+(?:co-?)?(?:signed|authenticated|reviewed)|(?:co-?)?signed\s+(?:electronically|digitally|by|on)|firmad[oa]\s+(?:electr[oó]nicamente|digitalmente|por|el))(?!\p{L})/iu;
/** A day of the paper's handling by its label: "Performed: 11/6/2030", "Date of birth: 4/5/1950". */
const HANDLED = new RegExp(
  String.raw`^(?:received|ordered|order date|collected|collection date|performed|printed|print date|published|generated|created|reported|report date|resulted|last updated|updated|dob|date of birth|birth ?date|born|impreso|recibido|fecha de nacimiento|nacimiento)(?:\s+(?:on|at|el))?\s*:?\s*${DATE}`,
  "iu",
);
/** What a browser prints at the head of each page: "5/6/31, 10:15 AM Portal Name - Home". A visit may be printed so too. */
const HEAD_LIKE = new RegExp(
  String.raw`^\d{1,2}/\d{1,2}/\d{2,4},\s+${CLOCK}\s*[ap]m\s+\S.*\s[-–|]\s+\S`,
  "iu",
);

/** Words of a website or a print, which no visit's line has. */
const OF_A_PAGE =
  /(?<!\p{L})(?:portal|my ?chart|chart|home ?page|home$|print(?:ed|out)?|records?|documents?|summary|results|messages?|www\.|https?:)|\.(?:com|org|net|gov)(?!\p{L})|\d+\/\d+$/iu;
/** Somebody to see: by a title, or a clinician's letters. */
const SOMEBODY = /(?<!\p{L})(?:Dra?\.?\s+\p{Lu}|(?:MD|DO|NP|PA|DDS|DPM|PT|RN)(?!\p{L}))/u;
/** Whether a line may be a page's head, though nothing in it says so for sure. */
export const isHeadLike = (line: string) => HEAD_LIKE.test(line.trim()) && !SOMEBODY.test(line);
const isPageHead = (line: string) => isHeadLike(line) && OF_A_PAGE.test(line);

/** Whether a line's day is a stamp of the paper's own. */
export const isStamp = (line: string) =>
  isPageHead(line) || [SIGNED_SECTION, SIGNATURE, HANDLED].some((words) => words.test(line.trim()));

const NAME = String.raw`\p{Lu}[\p{L}'’-]+`;
/** A provider column's cell after a line's own words: "Okafor, MD Lena", "Varga, ARNP". */
const SIGNER = new RegExp(String.raw`\s+(${NAME}),\s+([\p{Lu}][\p{L}.-]{1,7})(?:\s+(${NAME}))?$`, "u");
const isCredential = (word: string) =>
  /\p{Lu}.*\p{Lu}/u.test(word) && CREDENTIAL.has(word.toLowerCase().replace(/[^a-z]/g, ""));

/** A provider column's cell alone on its line, as a name: "Okafor, MD Lena" is "Lena Okafor, MD". */
export function providerCell(line: string): string | undefined {
  const [, last, letters, first] = SIGNER.exec(` ${line.trim()}`) ?? [];
  if (!letters || !isCredential(letters) || !line.trim().startsWith(last!)) return undefined;
  return `${first ? `${first} ` : ""}${last}, ${letters}`;
}

/** The provider by a title, or the surname first and then the name and its letters: nothing of it is a condition's. */
const TITLED = new RegExp(
  String.raw`\s+(?:Dra?\.?\s+(${NAME})(?:\s+${NAME})*(?:,?\s+[\p{Lu}][\p{L}.-]{1,7})?|${NAME},\s+(${NAME})\s+([\p{Lu}][\p{L}.-]{1,7}))$`,
  "u",
);

/**
 * A line without the provider printed after it, and that provider's first name where it is printed. `unsure`: letters
 * stand at its end, but whose the words before them are can't be told ("Hypertension Lena Okafor, MD", "Peripheral
 * Artery Disease, PA"): it is left whole.
 */
export function withoutSigner(line: string): { text: string; first?: string; unsure?: true } {
  const titled = TITLED.exec(line);
  if (titled && (!titled[3] || isCredential(titled[3])))
    return { text: line.slice(0, titled.index).trim(), first: (titled[1] ?? titled[2])! };
  const found = SIGNER.exec(line);
  if (!found || !isCredential(found[2]!)) return { text: line };
  const text = line.slice(0, found.index).trim();
  const words = text.split(/\s+/);
  const isSure =
    !!found[3] || !/^\p{Lu}/u.test(words.at(-1)!) || (words.length === 1 && found[2]!.length > 2);
  return isSure ? { text, ...(found[3] && { first: found[3] }) } : { text: line, unsure: true };
}
