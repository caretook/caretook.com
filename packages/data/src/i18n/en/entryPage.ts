import { defineNamespace } from "../namespace";

// An entry's page: its frame, heading and print view.
export const entryPage = defineNamespace("entryPage", {
  // The page's heading, and the tab's title: a draft's, and a saved unnamed event's side of now.
  heading: {
    newNote: "New note",
    newEvent: "New event",
    newLabResults: "New lab results",
    upcoming: "Upcoming event",
    past: "Past event",
  },
  // The Back link, by where the page was opened from.
  back: {
    timeline: "Timeline",
    planner: "Planner",
  },
  // The notice that the entry is gone, and its way back.
  deleted: {
    text: "This entry was deleted.",
    backTo: {
      timeline: "Back to the timeline",
      planner: "Back to the Planner",
      provider: "Back to the contact",
      todo: "Back to the todo",
    },
  },
  // A rescheduled event's notes carried on in the new one.
  earlierNotes: "Earlier notes (read-only: they carry on in the new event)",
  // The editor's name for assistive technology, and the menu's, by kind.
  editorLabel: {
    note: "Note text",
    event: "Event text",
    labResults: "Lab results text",
    paperwork: "Paperwork text",
  },
  actionsLabel: {
    note: "Actions for this note",
    event: "Actions for this event",
    labResults: "Actions for these lab results",
    paperwork: "Actions for this paperwork",
  },
  viewOnly: "You can view this",
  titleLabel: "Title",
  suggestedTitles: "Suggested titles",
  // Said after a draft's first save (with the toast's own look).
  saved: {
    note: "Note saved",
    event: "Event saved",
    labResults: "Lab results saved",
    paperwork: "Paperwork saved",
  },
  // A change in progress that the role no longer allows.
  fieldsLost: {
    note: "You can’t change this note’s title or time any more. A change you hadn’t finished wasn’t saved.",
    event:
      "You can’t change this event’s title, time or place any more. A change you hadn’t finished wasn’t saved.",
    labResults:
      "You can’t change these lab results’ title or time any more. A change you hadn’t finished wasn’t saved.",
    paperwork:
      "You can’t change this paperwork’s title or time any more. A change you hadn’t finished wasn’t saved.",
    ok: "OK",
  },
  // An event being added, whose writer can't make it repeat any more.
  repeatLost: {
    text: "You can’t make events repeat any more, so this one won’t.",
    ok: "OK",
  },
  // An event being added with providers, whose writer can't link them.
  providersLost: {
    text: "You can’t link contacts to events, so this one won’t have any.",
    ok: "OK",
  },
  onlyEventsRepeat: "Only events repeat",
  // A cancelled event's banner.
  cancelled: {
    title: "Cancelled",
    undo: "Undo cancel",
  },
  // What a mention in the text does here, when it can't.
  mention: {
    notStored: "Couldn't save this entry, so the contact wasn't linked.",
    failed: "Couldn't link the contact. Try again.",
  },
  // The entry on paper.
  print: {
    when: "{{kind}} · {{when}}",
    place: "Going to: {{place}}",
    placeFrom: "Going to: {{place}} (from {{provider}})",
    contacts: "{{label}}: {{names}}",
  },
});
