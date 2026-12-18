import type { AppInvite, Tx } from "../../db";
import type { QueryCreateArgs } from "../base/queryHelpers";

import { eq } from "drizzle-orm";
import { dbMayFail, txOrDb } from "../../db";
import { appInviteSchema } from "../../db/schema";
import { isError } from "../../errors";
import * as baseModel from "../base";
import { hashInviteToken } from "../careGroupInvite";
import { normalizeEmail } from "../user";

export const schemaName = "appInviteSchema";

export { hashInviteToken };

// The token hash never leaves the model layer.
export const dbToModel = ({ tokenHash: _tokenHash, ...row }: AppInvite) => ({
  ...row,
  isExpired: new Date(row.expiresAt).getTime() <= Date.now(),
});

const base = baseModel.getFunctions({ schemaName, dbToModel });

// No upsert: invites are made by the service (which makes the token) and
// otherwise only change status, token and expiry.
export const { get, getById, list, update } = base;

// Emails are stored lowercased so they match user.email.
export const create = (args: QueryCreateArgs<typeof schemaName>) =>
  base.create({ ...args, data: { ...args.data, email: normalizeEmail(args.data.email) } });

/**
 * The invite whose token is `token`, or null. Unscoped: holding the token is
 * what entitles someone to it. With `lock` (inside a transaction), the row is
 * locked `FOR UPDATE`, so two accepts of one invite run one after the other.
 */
export const getByToken = async (token: string, opts: { tx?: Tx; lock?: boolean } = {}) => {
  const res = await dbMayFail(() => {
    const query = txOrDb(opts.tx)
      .select()
      .from(appInviteSchema)
      .where(eq(appInviteSchema.tokenHash, hashInviteToken(token)))
      .limit(1);
    return opts.lock ? query.for("update") : query;
  }, "appInviteModel:getByToken");
  if (isError(res)) return res;
  const [row] = res;
  return row ? dbToModel(row) : null;
};
