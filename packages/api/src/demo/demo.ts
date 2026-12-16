import { startDemo } from "@caretook/auth";
import { languageZSchema, publicEmailZ } from "@caretook/data";
import { inBackground } from "@caretook/notifications";
import { z } from "zod";
import { unwrap } from "../errors";
import { publicProcedure } from "../procedures";
import { sendToWaitlist } from "./demoWaitlist";

// `demo.start`: the demo's start page asks for a link. Web only, and refused
// (not found) outside the demo. Past the sign-up limits it answers the same.
// The address reads as the waitlist's does (`publicEmailZ`: trimmed, lowercased).
// `language`: the start page's (`/es` is Spanish), for the emailed link.

export const demo = {
  /** Make the visitor's account if it has none and email a link; answers the address. */
  start: publicProcedure
    .input(
      z.object({
        email: publicEmailZ,
        language: languageZSchema.optional(),
        joinWaitlist: z.boolean().optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      const answer = unwrap(
        await startDemo({ email: input.email, language: input.language, clientIp: context.clientIp }),
      );
      // A ticked box also joins caretook.com's waitlist, after the answer and best effort.
      if (input.joinWaitlist) inBackground(() => sendToWaitlist(input.email));
      return answer;
    }),
};
