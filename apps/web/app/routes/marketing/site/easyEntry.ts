import type { ShowcaseContent } from "../sections/types";
import type { ScreenshotRef } from "./screenshots";

/**
 * The ways to put something in without typing it all: the Features page's
 * second group. The words are the user's (2026-12-30): copy them letter for
 * letter. They never say where a thing works.
 */
export type EasyEntryWay = {
  /** The section's id, unless `sectionId` says another. */
  id: string;
  sectionId?: string;
  label: string;
  heading: string;
  text: string;
  image: ScreenshotRef;
};

export const easyEntry = {
  heading: "Easy entry",
  lead: "Meet Jot. It fills in the details, and you check them before anything is saved.",
};

/** The line of the app's band under the group (Home's `AppBand`, shown only while a store lists the app). */
export const easyEntryAppLine = "Say it or snap it, and Jot fills it in.";

export const easyEntryWays: EasyEntryWay[] = [
  {
    id: "jot",
    // Its address since before the other ways joined it.
    sectionId: "quick-entry",
    label: "Say it",
    heading: "Just say what happened",
    text: "Say it or type it, all at once. Jot saves the blood pressure as a reading and the walk as a note.",
    image: {
      name: "easy-jot",
      alt: "A spoken line, “Blood pressure was 128 over 76. She walked to the mailbox.”, and under it Grandma Edie's timeline with the two entries it became: the blood pressure reading and the note.",
    },
  },
  {
    id: "reading",
    label: "Readings",
    heading: "The numbers, without writing them down",
    text: "Snap a quick photo of the thermometer, the blood pressure cuff, and the pulse oximeter. Jot enters every number for you.",
    image: {
      name: "easy-reading",
      alt: "A blood pressure cuff's screen showing 128, 76 and a pulse of 68, and under it the numbers filled in, ready to check.",
    },
  },
  {
    id: "pill-bottle",
    label: "Pill bottles",
    heading: "Add a medication or log a dose from the label",
    text: "Point the camera at the label. Jot adds a new medication, or logs a dose of one you already track.",
    image: {
      name: "easy-bottle",
      alt: "A pharmacy label for omeprazole 20 mg, and under it the medicine's name, strength and pharmacy filled in, ready to check.",
    },
  },
  {
    id: "list",
    label: "Lists",
    heading: "A whole list at once",
    text: "Take a photo of a medication list or a page of contact numbers, or add the PDF. Jot enters them all.",
    image: {
      name: "easy-list",
      alt: "A printed list of three medicines, and under it the same three among Grandma Edie's medications, each with its strength.",
    },
  },
  {
    id: "lab-report",
    label: "Documents",
    heading: "Documents without the retyping",
    text: "Add a PDF of a medical document or lab report. Jot writes a summary, pulls out what it can, and keeps it searchable.",
    image: {
      name: "easy-paper",
      alt: "A printed after-visit summary from physical therapy, and under it its entry: the paper kept as a file and a short summary, that her balance is better and what to do each day.",
    },
  },
];

/** The ways as Features' sections. */
export const easyEntrySections = (ways: EasyEntryWay[]) =>
  ways.map(({ id, sectionId, label, heading, text, image }) => ({
    id: sectionId ?? id,
    label,
    heading,
    paragraphs: [text],
    image,
  })) satisfies ShowcaseContent[];
