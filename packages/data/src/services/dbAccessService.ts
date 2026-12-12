import type { Tx } from "../db";

import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { dbMayFail, getDb, withTransaction } from "../db";
import { ident, literal, personalAccessSql, schemaTables } from "../db/roles";
import { auditChanges, isStaff } from "../db/schema";
import { isError, newError } from "../errors";
import { userModel } from "../models";
import { grantCaseId, grantReason } from "../utils/dbAccessArgs";
import * as adminAuditService from "./adminAuditService";

export const schemaName = userModel.schemaName;

// Personal database access (`pnpm db:access`): a staff member
// gets a named LOGIN role that can only read, never the secrets
// (`PERSONAL_ACCESS_EXCLUDED`: the auth tables, rate limits, invite tokens,
// access codes and email bodies), and that stops working at its
// VALID UNTIL (at most 24 hours). Each grant and revoke is recorded in the
// audit log in the same transaction, as the system with the staff member as
// the target. Runs with the migrations role (CREATEROLE), never from the app.

export const MAX_ACCESS_HOURS = 24;
export const PERSONAL_ROLE_PREFIX = "staff_";

/** Written on each personal role, so `list` finds only ours. */
const ROLE_COMMENT = "caretook personal access";

/** A personal role's idle connections end after this. */
export const IDLE_SESSION_TIMEOUT = "15min";

export const REVOKE_REASON = "Revoked with pnpm db:access";

/** Postgres's limit on a role name. */
const MAX_ROLE_NAME = 63;
const HASH_LENGTH = 8;

/**
 * `staff_<email as a lower-case identifier>_<first 8 hex of its SHA-256>`,
 * the identifier cut so the whole name fits Postgres's 63 characters. The
 * hash keeps apart emails that make the same identifier (`a.b@`, `a_b@`)
 * or differ only past the cut.
 */
export const personalRoleName = (email: string) => {
  const normalized = userModel.normalizeEmail(email);
  const hash = createHash("sha256").update(normalized).digest("hex").slice(0, HASH_LENGTH);
  const room = MAX_ROLE_NAME - PERSONAL_ROLE_PREFIX.length - 1 - HASH_LENGTH;
  const slug = normalized
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, room)
    .replace(/_+$/, "");
  return `${PERSONAL_ROLE_PREFIX}${slug}_${hash}`;
};

const findStaff = async (tx: Tx, email: string) => {
  const user = await userModel.getWhole({
    authUser: SYSTEM_USER,
    tx,
    filter: { email: { type: "eq", value: userModel.normalizeEmail(email) } },
  });
  if (isError(user)) return user;
  if (!user) return newError({ code: "dbAccess:unknownAddress" });
  if (!isStaff([user.role]) || user.disabledAt) return newError({ code: "dbAccess:notStaff" });
  return user;
};

const exec = (tx: Tx, statement: string) =>
  dbMayFail(() => tx.execute(sql.raw(statement)), "dbAccess:failed");

const roleExists = async (tx: Tx, role: string) => {
  const res = await dbMayFail(
    () => tx.execute(sql`SELECT 1 FROM pg_roles WHERE rolname = ${role}`),
    "dbAccess:failed",
  );
  return isError(res) ? res : res.rows.length > 0;
};

export type GrantResult = {
  userId: string;
  email: string;
  role: string;
  validUntil: string;
  /** Shown once by the script, never stored or logged. */
  password: string;
};

/**
 * Give the staff account at `email` a read-only LOGIN role valid for `hours`
 * (1–24) with `password`. A second grant resets the password and the expiry.
 * Non-staff, disabled and unknown accounts are refused, and so is a grant
 * with no reason or case id: both are recorded.
 */
export const grant = ({
  email,
  hours,
  password,
  reason,
  caseId,
  now = new Date(),
}: {
  email: string;
  hours: number;
  password: string;
  reason: string;
  caseId: string;
  now?: Date;
}) =>
  withTransaction(async (tx): Promise<GrantResult | ReturnType<typeof newError>> => {
    if (!Number.isInteger(hours) || hours < 1 || hours > MAX_ACCESS_HOURS)
      return newError({ code: "dbAccess:invalidHours" });
    const checkedReason = grantReason(reason);
    if (checkedReason === null) return newError({ code: "dbAccess:invalidReason" });
    const checkedCaseId = grantCaseId(caseId);
    if (checkedCaseId === null) return newError({ code: "dbAccess:invalidCaseId" });
    const user = await findStaff(tx, email);
    if (isError(user)) return user;

    const role = personalRoleName(user.email);
    const r = ident(role);
    const validUntil = new Date(now.getTime() + hours * 3_600_000).toISOString();
    const exists = await roleExists(tx, role);
    if (isError(exists)) return exists;

    // The password itself, over TLS: Neon refuses a SCRAM verifier and
    // takes only plain text (it checks its strength). It lives at most 24 hours.
    const login = `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT PASSWORD ${literal(password)} VALID UNTIL ${literal(validUntil)}`;
    const statements = [
      exists ? `ALTER ROLE ${r} ${login}` : `CREATE ROLE ${r} ${login}`,
      `COMMENT ON ROLE ${r} IS ${literal(`${ROLE_COMMENT}: ${user.id}`)}`,
      `ALTER ROLE ${r} SET default_transaction_read_only = on`,
      // VALID UNTIL never ends an open connection; this drops an idle one.
      `ALTER ROLE ${r} SET idle_session_timeout = ${literal(IDLE_SESSION_TIMEOUT)}`,
      `DO $$ BEGIN EXECUTE format('GRANT CONNECT ON DATABASE %I TO ${r.replace(/'/g, "''")}', current_database()); END $$`,
      `GRANT USAGE ON SCHEMA public TO ${r}`,
      ...personalAccessSql(role, schemaTables()).grant,
    ];
    for (const statement of statements) {
      const res = await exec(tx, statement);
      if (isError(res)) return res;
    }

    const recorded = await adminAuditService.record(tx, {
      actorId: null,
      action: "db.accessGranted",
      targetUserId: user.id,
      reason: checkedReason,
      changes: auditChanges(null, { role, hours, validUntil, caseId: checkedCaseId }, [
        "role",
        "hours",
        "validUntil",
        "caseId",
      ]),
    });
    if (isError(recorded)) return recorded;
    return { userId: user.id, email: user.email, role, validUntil, password };
  });

/**
 * Drop the personal role of the account at `email`, ending its open
 * sessions first (best effort), and record it. Safe to run twice: with no
 * role there's nothing to drop or record (`dropped: false`).
 */
export const revoke = ({ email, reason = REVOKE_REASON }: { email: string; reason?: string }) =>
  withTransaction(async (tx) => {
    const user = await userModel.getWhole({
      authUser: SYSTEM_USER,
      tx,
      filter: { email: { type: "eq", value: userModel.normalizeEmail(email) } },
    });
    if (isError(user)) return user;
    if (!user) return newError({ code: "dbAccess:unknownAddress" });

    const role = personalRoleName(user.email);
    const exists = await roleExists(tx, role);
    if (isError(exists)) return exists;
    if (!exists) return { userId: user.id, email: user.email, role, dropped: false };

    // A dropped role's open sessions would carry on until they disconnect.
    // Best effort, in a savepoint: without the right to signal them, the
    // drop still goes ahead (and the password stops working).
    await tx
      .transaction((sp) =>
        sp.execute(sql`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = ${role}`),
      )
      .catch(() => undefined);
    // Undo exactly what `grant` gave (DROP OWNED would need the role's own
    // privileges, which the migrations role may not have), then drop it.
    const r = ident(role);
    const statements = [
      ...personalAccessSql(role, schemaTables()).revoke,
      `REVOKE USAGE ON SCHEMA public FROM ${r}`,
      `DO $$ BEGIN EXECUTE format('REVOKE CONNECT ON DATABASE %I FROM ${r.replace(/'/g, "''")}', current_database()); END $$`,
      `DROP ROLE ${r}`,
    ];
    for (const statement of statements) {
      const res = await exec(tx, statement);
      if (isError(res)) return res;
    }

    const recorded = await adminAuditService.record(tx, {
      actorId: null,
      action: "db.accessRevoked",
      targetUserId: user.id,
      reason,
      changes: auditChanges({ role }, null, ["role"]),
    });
    if (isError(recorded)) return recorded;
    return { userId: user.id, email: user.email, role, dropped: true };
  });

export type PersonalRole = {
  role: string;
  userId: string | null;
  validUntil: string | null;
  expired: boolean;
};

/** Every personal role, with its expiry; an expired one is listed until revoked. */
export const list = (now = new Date()) =>
  dbMayFail(async () => {
    const res = await getDb().execute(sql`
      SELECT rolname, rolvaliduntil, shobj_description(oid, 'pg_authid') AS comment
      FROM pg_roles
      WHERE rolname LIKE ${`${PERSONAL_ROLE_PREFIX}%`}
        AND shobj_description(oid, 'pg_authid') LIKE ${`${ROLE_COMMENT}:%`}
      ORDER BY rolvaliduntil NULLS LAST, rolname`);
    return (res.rows as { rolname: string; rolvaliduntil: Date | string | null; comment: string }[]).map(
      (row): PersonalRole => {
        const validUntil = row.rolvaliduntil ? new Date(row.rolvaliduntil).toISOString() : null;
        return {
          role: row.rolname,
          userId: row.comment.slice(ROLE_COMMENT.length + 1).trim() || null,
          validUntil,
          expired: validUntil !== null && new Date(validUntil) <= now,
        };
      },
    );
  }, "dbAccess:failed");
