import { defineNamespace } from "../namespace";

// Events and repeats.
export const events = defineNamespace("events", {
  unnamed: "Event",
  allDay: "All day",
  now: "Now",
  nowUntil: "Now · until {{time}}",
  // A day and a time, in a line and in the Planner's and the strip's shorter one.
  at: "{{day}}, {{time}}",
  atShort: "{{day}} {{time}}",
  cancelled: "Cancelled",
  cancelledBy: "Cancelled by {{name}}",
  rescheduledTo: "Rescheduled to {{day}}",
  upcomingEvent: "Upcoming event",
  next: "Next: {{title}}",
  more: "+{{count}} more",
  openInMaps: "Open {{place}} in maps",
  schedule: {
    starts: "Starts",
    ends: "Ends",
    when: "When",
    day: "Day",
    addEnd: "Add an end time",
    noEnd: "No end time",
  },
  reschedule: {
    title: "Reschedule {{title}}",
    newTime: "New time",
    keepOld: "Keep the old one as cancelled",
    keepOldHelp: "It stays, struck through, linking to the new one. Its notes and providers carry over.",
    moveHelp: "The event just moves to the new time, with its notes and providers.",
    submit: "Reschedule",
    busy: "Rescheduling…",
  },
  repeat: {
    title: "Repeat",
    every: "Every",
    unit: "Unit",
    days: "On these days",
    month: "Each month",
    ends: "Ends",
    never: "Never",
    onDate: "On a date",
    lastDay: "Last day",
    next: "Next:",
    done: "Done",
  },
  series: {
    title: "Edit this and later visits",
    name: "Title",
    nameMissing: "Enter a title",
    startsAt: "At",
    place: "Place",
    help: "Visits from this one on change. Past visits, and ones changed on their own, stay as they are.",
    save: "Save",
  },
  // The question before a change to one visit of a repeating event.
  scope: {
    edit: {
      title: "Change a repeating event",
      message: "Change only this visit, or this one and the visits after it? Past visits stay as they were.",
    },
    cancel: {
      title: "Cancel a repeating event",
      message:
        "Cancel only this visit, or this one and the visits after it? The series ends here if you choose later visits.",
    },
    reschedule: {
      title: "Reschedule a repeating event",
      message: "Change only this visit, or this one and the visits after it? Past visits stay as they were.",
    },
    delete: {
      title: "Delete a repeating event",
      message:
        "Delete only this visit, or this one and the visits after it? The series ends here if you choose later visits.",
    },
  },
});
