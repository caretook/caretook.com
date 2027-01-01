import { foldHead } from "./pageColumns";
import { paperMoment } from "./paperMoment";

// Whether a paper is one person's, from one visit. Pages of two people, or of two stays, read as one paper tell
// medicines that nobody can sort: then every row is for a look.

const PERSON =
  /(?<!\p{L})(?:(?:patient|resident|client|pt)(?:['’]?s)?(?: name)?|paciente|nombre del paciente)\s*:\s*([^:|]+)|^\s*(?:name|nombre)\s*:\s*([^:|]+)|(?<!\p{L})(?:printed|prepared) for:?\s+(\p{Lu}[^:|]+?)(?= (?:in|on|by|at)\b|[.,]|$)/giu;
/** Words after a name that are the next label's. */
const NEXT_LABEL =
  /\s(?:dob|mrn|bed|phone|age|sex|date|birth|born|admi\w*|visit|room|unit|account|fecha|edad|sexo|exp\w*)\b.*$/iu;
const BORN =
  /(?<!\p{L})(?:dob|date of birth|birth ?date|born|fecha de nacimiento|nacimiento)(?:\s*:)?\s*(\S+(?:\s\d{1,2},?\s\d{4})?)/giu;
const CAME =
  /(?<!\p{L})(?<!(?:next|follow[- ]?up|pr[oó]xima) )(?:admi(?:ssion|tted|t)(?: date)?|arrived|visit date|date of (?:visit|service|admission)|service date|seen on|fecha de (?:ingreso|la visita|servicio))(?:\s*:\s*|\s+(?=\d))([^:]+)/giu;
const LEFT =
  /(?<!\p{L})(?<!(?:expected|planned|anticipated|estimated) )(?:discharged?(?: date)?|date of discharge|fecha de (?:alta|egreso))(?:\s*:\s*|\s+(?=\d))([^:]+)/giu;

const wordsIn = (name: string) =>
  foldHead(name.replace(NEXT_LABEL, ""))
    .split(" ")
    .filter((word) => word.length > 1 && !/\d/.test(word));
/** "Pia Fictional" and "Fictional, Pia M." are one: the shorter's words are all the longer's. */
const isOne = (a: readonly string[], b: readonly string[]) => {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return !short.length || short.every((word) => long.includes(word));
};

export function mixesPapers(lines: readonly string[]): boolean {
  const all = (pattern: RegExp) =>
    lines.flatMap((line) => [...line.matchAll(pattern)].map((one) => (one[1] ?? one[2] ?? one[3])!));
  const people = all(PERSON).map(wordsIn);
  const days = (pattern: RegExp) =>
    new Set(all(pattern).flatMap((words) => paperMoment(words).day ?? [])).size;
  return people.some((one) => !isOne(people[0]!, one)) || days(BORN) > 1 || days(CAME) > 1 || days(LEFT) > 1;
}
