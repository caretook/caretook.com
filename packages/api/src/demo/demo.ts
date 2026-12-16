import { startDemo } from "@caretook/auth";
import { z } from "zod";
import { unwrap } from "../errors";
import { publicProcedure } from "../procedures";

// `demo.start`: the demo's start page asks for a link. Web only, and refused
// (not found) outside the demo. Past the sign-up limits it answers the same.

export const demo = {
  /** Make the visitor's account if it has none and email a link; answers the address. */
  start: publicProcedure
    .input(z.object({ email: z.email().max(254) }))
    .handler(async ({ context, input }) =>
      unwrap(await startDemo({ email: input.email, clientIp: context.clientIp })),
    ),
};
