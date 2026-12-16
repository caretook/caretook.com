import { startDemo } from "@caretook/auth";
import { languageZSchema, publicEmailZ } from "@caretook/data";
import { z } from "zod";
import { unwrap } from "../errors";
import { publicProcedure } from "../procedures";

// `demo.start`: the demo's start page asks for a link. Web only, and refused
// (not found) outside the demo. Past the sign-up limits it answers the same.
// The address reads as the waitlist's does (`publicEmailZ`: trimmed, lowercased).
// `language`: the start page's (`/es` is Spanish), for the emailed link.

export const demo = {
  /** Make the visitor's account if it has none and email a link; answers the address. */
  start: publicProcedure
    .input(z.object({ email: publicEmailZ, language: languageZSchema.optional() }))
    .handler(async ({ context, input }) =>
      unwrap(await startDemo({ email: input.email, language: input.language, clientIp: context.clientIp })),
    ),
};
