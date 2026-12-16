import { startDemo } from "@caretook/auth";
import { publicEmailZ } from "@caretook/data";
import { z } from "zod";
import { unwrap } from "../errors";
import { publicProcedure } from "../procedures";

// `demo.start`: the demo's start page asks for a link. Web only, and refused
// (not found) outside the demo. Past the sign-up limits it answers the same.
// The address reads as the waitlist's does (`publicEmailZ`: trimmed, lowercased).

export const demo = {
  /** Make the visitor's account if it has none and email a link; answers the address. */
  start: publicProcedure
    .input(z.object({ email: publicEmailZ }))
    .handler(async ({ context, input }) =>
      unwrap(await startDemo({ email: input.email, clientIp: context.clientIp })),
    ),
};
