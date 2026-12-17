import type { Tx } from "../db";

import { sql } from "drizzle-orm";
import { STAFF_ROLE_NAMES, SYSTEM_USER } from "../constants";
import { dbMayFail, withTransaction } from "../db";
import { markerMismatch, readMarker } from "../db/environmentMarker";
import { codeState } from "../db/schema";
import { isError, newError } from "../errors";
import { accessCodeModel, userModel } from "../models";
import { isDemoEnv } from "../utils/deployedEnvs";
import * as accessCodeService from "./accessCodeService";

export const schemaName = accessCodeModel.schemaName;

// How a new database gets its first account (B-2622): sign-up needs a ticket
// and only staff make access codes, so while there is no staff the system may
// make one. Runs on the server only (no procedure calls it), through
// `sendFirstAccountCode` in @caretook/notifications, which mails the code.

/** The label of these codes, in /admin and in their audit entries. */
export const FIRST_ACCOUNT_LABEL = "First account (made by the First account Action)";

/** How long a code works: the shortest an access code can. */
export const FIRST_ACCOUNT_DAYS = 1;

const lock = (tx: Tx) =>
  dbMayFail(
    () => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('first_account_code', 0))`),
    "firstAccount:lock",
  );

/**
 * One access code, good for one sign-up within a day, recorded in the audit log
 * with no actor. Refused on the demo, on a database marked as another
 * environment than `appEnv`, and once any staff account exists (a disabled one
 * too). An earlier code nobody used is revoked first (and recorded), so at most
 * one works at a time, even when two runs overlap.
 */
export const createCode = ({ appEnv, tx: outer }: { appEnv: string | undefined; tx?: Tx }) =>
  withTransaction(
    async (tx) => {
      if (isDemoEnv(appEnv)) return newError({ code: "firstAccount:demo" });
      const marker = await readMarker(tx);
      if (isError(marker)) return marker;
      const mismatch = markerMismatch(marker, appEnv);
      if (mismatch) return mismatch;

      const locked = await lock(tx);
      if (isError(locked)) return locked;
      const system = { authUser: SYSTEM_USER, tx };
      const staff = await userModel.getWhole({
        ...system,
        filter: { role: { type: "inArray", value: [...STAFF_ROLE_NAMES] } },
      });
      if (isError(staff)) return staff;
      if (staff) return newError({ code: "firstAccount:staffExists" });

      const earlier = await accessCodeModel.list({
        ...system,
        filter: { label: { type: "eq", value: FIRST_ACCOUNT_LABEL }, revokedAt: { type: "isNull" } },
        paginate: { page: 1, limit: 200 },
      });
      if (isError(earlier)) return earlier;
      const unused = earlier.data.filter((code) => codeState({ code }) === "usable");
      for (const { id } of unused) {
        const revoked = await accessCodeService.revoke(system, id);
        if (isError(revoked)) return revoked;
      }

      const created = await accessCodeService.create(system, {
        label: FIRST_ACCOUNT_LABEL,
        expiresInDays: FIRST_ACCOUNT_DAYS,
        maxUses: 1,
      });
      if (isError(created)) return created;
      return {
        id: created.id,
        code: created.code,
        expiresAt: created.expiresAt,
        replaced: unused.length > 0,
      };
    },
    { tx: outer },
  );
