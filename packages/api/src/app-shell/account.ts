import { exportService } from "@caretook/data";
import { unwrap } from "../errors";
import { limitedProcedure } from "../procedures";

export const account = {
  /** Everything the signed-in person can read, as one file's content ("Download my data"). */
  export: limitedProcedure("export").handler(async ({ context }) =>
    unwrap(await exportService.forAccount(context)),
  ),
};
