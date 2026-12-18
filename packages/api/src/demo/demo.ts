import { startDemo } from "@caretook/auth";
import {
  languageZSchema,
  newError,
  publicEmailZ,
  resolveLanguagePreference,
  userService,
} from "@caretook/data";
import { isDemoEnv } from "@caretook/data/deployedEnvs";
import { inBackground } from "@caretook/notifications";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { toORPCError, unwrap } from "../errors";
import { limitedProcedure, publicProcedure } from "../procedures";
import { sendToWaitlist } from "./demoWaitlist";

// `demo.start`: the demo's start page asks for a link. Web only, and refused
// (not found) outside the demo. Past the sign-up limits it answers the same.
// The address reads as the waitlist's does (`publicEmailZ`: trimmed, lowercased).
// `language`: the start page's (`/es` is Spanish), for the emailed link and the waitlist.
//
// `demo.joinWaitlist`: the app header's "Join the waitlist" on the demo. Signed
// in, under its own per-user limit, and not found outside the demo. It takes no
// address: it sends the account's own, and waits for the waitlist's answer.
// `language`: the app's as the visitor sees it, else the account's saved one.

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
      // A ticked box also joins caretook.com's waitlist, in the background and best effort, once
      // the address passes the sign-up limits: a refused visitor sends nothing.
      const onAccepted = input.joinWaitlist
        ? () => inBackground(() => sendToWaitlist(input.email, input.language))
        : undefined;
      return unwrap(
        await startDemo(
          { email: input.email, language: input.language, clientIp: context.clientIp },
          onAccepted ? { onAccepted } : {},
        ),
      );
    }),

  /** Put the caller's own address on caretook.com's waitlist: `{ joined }`, false when it didn't take. */
  joinWaitlist: limitedProcedure("demoWaitlist")
    .input(z.object({ language: languageZSchema.optional() }).optional())
    .handler(async ({ context, input }) => {
      if (!isDemoEnv(process.env.APP_ENV)) throw toORPCError(newError({ code: "demo:off" }));
      const user = unwrap(await userService.getWholeById(context, context.authUser.id));
      // The account was deleted after the session was issued.
      if (!user) throw new ORPCError("UNAUTHORIZED");
      const language = input?.language ?? resolveLanguagePreference(user.preferences);
      return { joined: await sendToWaitlist(user.email, language) };
    }),
};
