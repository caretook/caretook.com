import { defineNamespace } from "../namespace";

// Words several areas share. One region per area: an area appends at the end
// of its own region only. Add a word here once a second area needs it; until
// then it belongs to its area's own namespace.
export const common = defineNamespace("common", {
  // Shared by every area (the kit, buttons, states).
  language: { label: "Language" },
  // App frame and care groups: the frame, settings, account security, setup and getting started.
  // Timeline: entries, live notes, Jot (quick entry).
  // Medications.
  // Planner side: providers, events, todos, care periods, tags.
  // The rest of the app: profiles, search, calendars, booklet, connectors and their consent.
});
