import { defineNamespace } from "../namespace";

// The visit prep sheet: its window, its preview and Insert.
export const visitPrepSheet = defineNamespace("visitPrepSheet", {
  title: "Prepare for {{title}}",
  fromLastVisit: "From the last visit: {{visit}}, {{date}}.",
  noEarlierVisit: "No earlier visit with these providers: the last 30 days.",
  startFrom: "Start from",
  reading: "Reading what happened…",
  preview: "Preview",
  notes: "It goes at the top of the notes, dated. Nothing already there changes.",
  insert: "Insert into the notes",
  inserting: "Inserting…",
  stillReading: "Still reading what happened. Try again in a moment.",
});
