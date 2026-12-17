import type { Tx } from "../db";
import type { LegalAcceptanceSource } from "../db/schema";
import type { ServiceContext, ServiceSelectArgs } from "./types";

import { and, eq, exists, not, sql } from "drizzle-orm";
import { DEFAULT_PAGE_SIZE, SYSTEM_USER } from "../constants";
import { dbMayFail, txOrDb, withTransaction } from "../db";
import { legalAcceptanceSchema, registeredAppAcceptanceSchema, userSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { legalAcceptanceModel } from "../models";
import { LEGAL_VERSIONS } from "../domain/auth/legalRules";

export const schemaName = legalAcceptanceModel.schemaName;

type K = typeof schemaName;

const currentVersions = {
  termsVersion: LEGAL_VERSIONS.terms,
  privacyVersion: LEGAL_VERSIONS.privacy,
  healthDataPrivacyVersion: LEGAL_VERSIONS.healthDataPrivacy,
  wordingVersion: LEGAL_VERSIONS.wording,
};

/** Record one acceptance of the current versions, as the system. Append-only. */
export const record = async (
  tx: Tx | undefined,
  { userId, source }: { userId: string; source: LegalAcceptanceSource },
) => {
  const row = await legalAcceptanceModel.create({
    authUser: SYSTEM_USER,
    tx,
    data: { userId, source, ...currentVersions },
  });
  if (isError(row)) return row;
  return row ?? newError({ code: "baseModel:create:nothingCreated" });
};

/** Whether this person has accepted every current version. */
export const hasCurrent = async (userId: string, tx?: Tx) => {
  const row = await legalAcceptanceModel.get({
    authUser: SYSTEM_USER,
    tx,
    filter: {
      userId: { type: "eq", value: userId },
      termsVersion: { type: "eq", value: currentVersions.termsVersion },
      privacyVersion: { type: "eq", value: currentVersions.privacyVersion },
      healthDataPrivacyVersion: { type: "eq", value: currentVersions.healthDataPrivacyVersion },
      wordingVersion: { type: "eq", value: currentVersions.wordingVersion },
    },
  });
  return isError(row) ? row : row !== null;
};

/**
 * Whether this person owes Caretook's terms: their account was made through
 * an app's invite (an app acceptance recorded at sign-up) and they have no
 * acceptance of Caretook's own, of any version. An app acceptance made by
 * signing in to an app never counts, so older accounts are never asked here.
 */
export const owesTerms = async (userId: string, tx?: Tx) => {
  const db = txOrDb(tx);
  const appAtSignUp = db
    .select({ one: sql`1` })
    .from(registeredAppAcceptanceSchema)
    .where(
      and(eq(registeredAppAcceptanceSchema.userId, userId), eq(registeredAppAcceptanceSchema.atSignUp, true)),
    );
  const caretook = db
    .select({ one: sql`1` })
    .from(legalAcceptanceSchema)
    .where(eq(legalAcceptanceSchema.userId, userId));
  const res = await dbMayFail(
    () =>
      db.execute<{ owes: boolean }>(sql`select ${and(exists(appAtSignUp), not(exists(caretook)))} as owes`),
    "legalAcceptanceService:query",
  );
  return isError(res) ? res : res.rows[0]?.owes === true;
};

/**
 * Record Caretook's terms for someone who owes them (`first_opening`); for
 * anyone else, nothing. The person's row is locked first, so two at once
 * record one. Answers whether a row was written.
 */
export const acceptOwed = (userId: string, tx?: Tx) =>
  withTransaction(
    async (tx) => {
      const locked = await dbMayFail(
        () =>
          tx.select({ id: userSchema.id }).from(userSchema).where(eq(userSchema.id, userId)).for("update"),
        "legalAcceptanceService:query",
      );
      if (isError(locked)) return locked;
      const owes = await owesTerms(userId, tx);
      if (isError(owes) || !owes) return owes;
      const recorded = await record(tx, { userId, source: "first_opening" });
      return isError(recorded) ? recorded : true;
    },
    { tx },
  );

/** The actor's own rows (the permission map scopes them). */
export const list = (ctx: ServiceContext, opts: ServiceSelectArgs<K> = {}) =>
  legalAcceptanceModel.list({
    ...ctx,
    ...opts,
    paginate: opts.paginate ?? { page: 1, limit: DEFAULT_PAGE_SIZE },
  });
