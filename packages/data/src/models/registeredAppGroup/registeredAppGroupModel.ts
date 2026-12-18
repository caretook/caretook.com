import type { Tx } from "../../db";

import { and, eq } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { registeredAppMemberSchema } from "../../db/schema";
import { isError } from "../../errors";

// Apps turned on for care groups and the roles people have there. The tables
// are the system's only: appGroupService reads and writes them itself; this
// holds what services below it need, so none of them imports that service.

/**
 * End `userId`'s roles in every app for `groupId`, in `tx`: when they stop
 * being an owner or admin there, the app roles they had before go too. Null
 * when done.
 */
export const endRolesOf = async (tx: Tx, { groupId, userId }: { groupId: string; userId: string }) => {
  const res = await dbMayFail(
    () =>
      tx
        .delete(registeredAppMemberSchema)
        .where(
          and(eq(registeredAppMemberSchema.userId, userId), eq(registeredAppMemberSchema.groupId, groupId)),
        ),
    "registeredAppGroupModel:endRolesOf",
  );
  return isError(res) ? res : null;
};
