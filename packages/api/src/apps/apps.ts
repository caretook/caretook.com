import { registeredAppService } from "@caretook/data";
import { z } from "zod";
import { unwrap } from "../errors";
import { publicProcedure } from "../procedures";

// `app.*`: registered apps, as the sign-in page shows them. `bySlug` is open to
// anyone: it carries no secret and no admins, and nothing about anyone.

export const app = {
  /** The app at `slug` as its pages show it, or null when there is none. */
  bySlug: publicProcedure.input(z.object({ slug: z.string().max(200) })).handler(async ({ input }) => {
    return unwrap(await registeredAppService.publicBySlug(input.slug));
  }),
};
