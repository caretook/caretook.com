import type { common } from "../en/common";
import type { Translation } from "../namespace";

// The same regions as en/common.ts.
export default {
  ns: "common",
  reviewed: false,
  text: {
    // Shared by every area.
    language: { label: "Idioma" },
    // App frame and care groups.
    // Timeline.
    // Medications.
    // Planner side.
    // The rest of the app.
  },
} satisfies Translation<typeof common>;
