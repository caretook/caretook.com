import { registeredAppService } from "@caretook/data";
import { z } from "zod";
import { unwrap } from "../errors";
import { publicProcedure } from "../procedures";
import { appInvite } from "./appInvites";

// `app.*`: registered apps, as the sign-in page shows them. `bySlug` is open to
// anyone: it carries no secret and no admins, and nothing about anyone.
// `invite.*`: the app's email invites (appInvites.ts).

export const app = {
  /** The app at `slug` as its pages show it, or null when there is none. */
  bySlug: publicProcedure.input(z.object({ slug: z.string().max(200) })).handler(async ({ input }) => {
    return unwrap(await registeredAppService.publicBySlug(input.slug));
  }),
  invite: appInvite,
};
