import { usageEventService } from "@caretook/data";
import { usageBatchZSchema } from "@caretook/data/domain";
import { unwrap } from "../errors";
import { authedProcedure } from "../procedures";

// `usage.*`: a signed-in person's device sends its queued usage events. The
// input schema is the closed event catalog, so anything else is refused
// before it reaches usageEventService.

export const usage = {
  /** Store a batch of events under the caller: `{ stored }`, how many were new and recent enough to keep. */
  record: authedProcedure
    .input(usageBatchZSchema)
    .handler(async ({ context, input }) => unwrap(await usageEventService.record(context, input))),
};
