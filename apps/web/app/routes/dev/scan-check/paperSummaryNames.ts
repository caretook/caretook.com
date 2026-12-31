// The made-up papers the label check has the phone's own model summarize (B-3474), in one place for the phone's
// screen (paperSummaryRead.tsx) and the Mac's script (scripts/scan-check/paperSummaries.mjs): a name changed
// here changes in both. Nothing is imported here, so Node can read it.

/** The papers' folder on the phone, in the app's support folder: the APP makes it and keeps it out of backups. */
export const PAPER_FOLDER = "display-try/paper-sets/papers" as const;
/** Where the Mac keeps what it fetched, in the private recordings folder, never committed. */
export const PAPER_MAC_FOLDER = "paper-summaries" as const;
export const PAPER_BUTTON = "Summarize the made-up papers" as const;
/** The questions' file beside the papers, which the Mac sends: what to ask is changed with no new build. */
export const PAPER_ASKS_FILE = "asks.json" as const;
/** What a file of the model's answers about a paper says it is. */
export const PAPER_ANSWERS_KIND = "caretook-paper-summary" as const;
/** A paper longer than this many characters is read in parts, unless the questions' file says another size. */
export const PAPER_PART_CHARS = 6000;
/** No part is cut smaller than this, however often the model says a part is too long. */
export const PAPER_PART_FLOOR = 1500;
/** How long the switch waits between two looks at the papers' folder. */
export const PAPER_LOOK_MS = 30_000;

/** One question: its name, what the model is told, and (for parts) how their answers are made one. */
export type PaperAsk = { name: string; instruction: string; join?: string };
export type PaperAsks = { mark: string; partChars?: number; asks: PaperAsk[] };

/** The questions' file, as the phone takes it and the Mac checks it before sending: null for anything else. */
export function paperAsks(sent: unknown): PaperAsks | null {
  if (!sent || typeof sent !== "object") return null;
  const { mark, partChars, asks } = sent as Record<string, unknown>;
  if (typeof mark !== "string" || !mark || !Array.isArray(asks) || !asks.length) return null;
  const list: PaperAsk[] = [];
  for (const one of asks as unknown[]) {
    if (!one || typeof one !== "object") return null;
    const { name, instruction, join } = one as Record<string, unknown>;
    if (typeof name !== "string" || !/^[a-z-]{1,32}$/.test(name)) return null;
    if (typeof instruction !== "string" || !instruction) return null;
    if (join !== undefined && typeof join !== "string") return null;
    list.push({ name, instruction, ...(join ? { join } : {}) });
  }
  return {
    mark,
    asks: list,
    ...(typeof partChars === "number" && partChars >= PAPER_PART_FLOOR ? { partChars } : {}),
  };
}
