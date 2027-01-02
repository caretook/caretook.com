import { sheetChoiceSaveZSchema, sheetChoiceService } from "@caretook/data";
import { unwrap } from "../errors";
import { managerProcedure } from "../procedures";

export const booklet = {
  /**
   * The same, as it is saved now: for the page that changes it, when its
   * device's copy is behind. Who may save it may read it here.
   */
  sheetChoice: managerProcedure
    .input(sheetChoiceSaveZSchema.pick({ groupId: true }))
    .handler(async ({ context, input }) => unwrap(await sheetChoiceService.get(context, input.groupId))),
  /**
   * What the group's printed Timeline sheet shows, whole; null: the standard
   * sheet. Owners and admins; other members get a 403, non-members a 404.
   * Devices read it by sync.
   */
  saveSheetChoice: managerProcedure
    .input(sheetChoiceSaveZSchema)
    .handler(async ({ context, input }) => unwrap(await sheetChoiceService.save(context, input))),
};
