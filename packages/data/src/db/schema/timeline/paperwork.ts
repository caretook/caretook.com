import type { TimelineEntryDetails } from "./timelineEntry";

import { z } from "zod";

// A paper kept on the timeline (kind "paperwork"): discharge papers, a
// doctor's orders, a visit's summary. One entry is one paper; its title says
// which. Client-safe: the same definitions drive the screens, the server and
// the connector.
//
// The summary is a field of its own, apart from the entry's text (its live
// document): the last save of it stands.

export const PAPERWORK_LIMITS = {
  /** Characters in a summary. */
  summary: 4000,
} as const;

/** A paper's summary: stored trimmed; none is null details, never an empty text. */
export const paperworkDetailsZSchema = z.strictObject({
  summary: z
    .string()
    .trim()
    .min(1)
    .max(PAPERWORK_LIMITS.summary, { error: `At most ${PAPERWORK_LIMITS.summary} characters` }),
});
export type PaperworkDetails = z.infer<typeof paperworkDetailsZSchema>;

/** A paperwork entry's summary, told from every other kind's details. */
export const isPaperworkDetails = (d: TimelineEntryDetails | null | undefined): d is PaperworkDetails =>
  !!d && "summary" in d && typeof d.summary === "string";
