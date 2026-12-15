import { accountDeletionService, exportService } from "@caretook/data";
import { z } from "zod";
import { unwrap } from "../errors";
import { authedProcedure, limitedProcedure } from "../procedures";

export const account = {
  /** Everything the signed-in person can read, as one file's content ("Download my data"). */
  export: limitedProcedure("export").handler(async ({ context }) =>
    unwrap(await exportService.forAccount(context)),
  ),

  /** The shared groups they're the only owner of: handed over or deleted before the account. */
  deleteBlockers: authedProcedure.handler(async ({ context }) =>
    unwrap(await accountDeletionService.blockers(context)),
  ),

  /** Delete the caller's own account, its email typed to confirm. Their session goes with it. */
  delete: limitedProcedure("deleteAccount")
    .input(z.object({ confirmEmail: z.string().max(320) }))
    .handler(async ({ context, input }) => unwrap(await accountDeletionService.remove(context, input))),
};
