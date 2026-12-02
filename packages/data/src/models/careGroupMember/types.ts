import type { dbToModel } from "./careGroupMemberModel";

export type CareGroupMemberModel = ReturnType<typeof dbToModel>;

declare const heldMember: unique symbol;

/**
 * A member's user id, held: their membership row is locked `FOR KEY SHARE` in
 * this transaction and was there when read, so their removal waits for the
 * commit. Only `careGroupMemberModel.holdCurrentMember` makes one; there is no
 * cast. An assignee or a person on a record is written only as one.
 */
export type HeldMember = string & { readonly [heldMember]: true };
