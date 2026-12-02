import type { PassTiming } from "@caretook/data/schema";

import { passTimingZSchema } from "@caretook/data/schema";

/** A local row's `timing` (JSON text): an interval or as needed; null for a clock time, or one this build can't read. */
export const toPassTiming = (timing: string | null): PassTiming => {
  if (!timing) return null;
  try {
    const parsed = passTimingZSchema.safeParse(JSON.parse(timing));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};
