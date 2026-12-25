import type { ShowcaseContent, TourView } from "../sections/types";
import type { ScreenshotRef } from "./screenshots";

/**
 * The ways to put something in without typing it all: Home's tour and the
 * Features page's first group, which show the same five with the same
 * pictures. DRAFTS: the heading, the lead and the link are the user's choice;
 * every other word, the order and "Jot it" are theirs to edit
 * (`easyEntry.es.ts` has the Spanish).
 *
 * Only what works is said: "the phone app" is iPhone and Android, "the iPhone
 * app" is for what only it does.
 */
export type EasyEntryWay = {
  /** The view on Home, and the section on Features unless `sectionId` says another. */
  id: string;
  sectionId?: string;
  label: string;
  /** Home's words. */
  line: string;
  /** Features' heading and words. */
  heading: string;
  text: string;
  image: ScreenshotRef;
};

export const easyEntry = {
  heading: "You don't have to type it all in",
  lead: "Caretook gets the details ready. You check them before you save.",
  /** The link under Home's tour, to the rest of Features. */
  more: "See what else Caretook can do",
  /** The heading's short form, for Features' bar. */
  navLabel: "Easy entry",
};

export const easyEntryWays: EasyEntryWay[] = [
  {
    id: "jot",
    // Its address since before the other ways joined it.
    sectionId: "quick-entry",
    label: "Jot it",
    line: "Say it or type it, like a text. Jot sorts it into separate entries for you to check.",
    heading: "Jot it down the way you’d say it",
    text: "Tap the microphone in the iPhone app, or type a line, and it all goes in one box. Jot sorts the vital reading, the symptom, and the note into the right records for you to check.",
    image: {
      name: "easy-jot",
      alt: "A spoken line, “Blood pressure was 128 over 76. She walked to the mailbox.”, and under it Grandma Edie's timeline with the two entries it became: the blood pressure reading and the note.",
    },
  },
  {
    id: "reading",
    label: "A reading",
    line: "Take a photo of the blood pressure cuff or the pulse oximeter in the iPhone app. Caretook reads the numbers for you to check.",
    heading: "The cuff’s numbers, without copying them down",
    text: "In the iPhone app, take a photo of the blood pressure cuff or the pulse oximeter. The numbers fill in beside the photo, so you can check them before you save.",
    image: {
      name: "easy-reading",
      alt: "A blood pressure cuff's screen showing 128, 76 and a pulse of 68, and under it the same three numbers filled in, ready to check.",
    },
  },
  {
    id: "pill-bottle",
    label: "Pill bottle",
    line: "Point the camera at the label in the phone app. Caretook fills in the details it can read.",
    heading: "A pill bottle fills in its own form",
    text: "In the phone app, point the camera at the label. The name, strength, directions, and pharmacy fill in, each for you to check against the bottle.",
    image: {
      name: "easy-bottle",
      alt: "A pharmacy label for omeprazole 20 mg, and under it the medicine's name, strength and directions filled in, ready to check.",
    },
  },
  {
    id: "list",
    label: "List",
    line: "Photograph a medicine or care team list in the phone app, or paste it or open a PDF on the website.",
    heading: "A whole list at once",
    text: "Start with a printed medication list or a page of doctors’ names and numbers. Take a photo in the phone app, or paste it or open a PDF on the website, then tick what to add.",
    image: {
      name: "easy-list",
      alt: "A printed list of three medicines, and under it the same three to add: two ticked, and one left out because it's already on Grandma Edie's list.",
    },
  },
  {
    id: "lab-report",
    label: "Lab report",
    line: "Photograph a report in the phone app, or paste the results or open a PDF on the website.",
    heading: "Lab results without the retyping",
    text: "Take a photo of a report in the phone app, or paste the results or open a PDF on the website. Each test, value, and range becomes a row to check.",
    image: {
      name: "easy-lab",
      alt: "A printed lab report with glucose, potassium and hemoglobin, and under it a row for each, with its value and range, and the date, ready to check.",
    },
  },
];

/** The ways as Home's views. */
export const easyEntryViews = (ways: EasyEntryWay[]) =>
  ways.map(({ id, label, line, image }) => ({ id, label, body: [line], image })) satisfies TourView[];

/** The ways as Features' sections. */
export const easyEntrySections = (ways: EasyEntryWay[]) =>
  ways.map(({ id, sectionId, label, heading, text, image }) => ({
    id: sectionId ?? id,
    label,
    heading,
    paragraphs: [text],
    image,
  })) satisfies ShowcaseContent[];
