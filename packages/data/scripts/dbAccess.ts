import { randomPassword } from "../src/db/roles";
import { isError } from "../src/errors";
import { dbAccessService } from "../src/services";
import {
  connectionStringFor,
  DB_ACCESS_USAGE,
  migrationsDatabaseUrl,
  parseDbAccessArgs,
} from "../src/utils/dbAccessArgs";
import { loadEnv } from "../src/utils/loadEnv";
import { run } from "./run";

// pnpm db:access grant <email> --hours N --reason "why" --case "id" | revoke <email> | list:
// a staff member's personal, read-only, expiring database role, recorded in
// the audit log. Runs with MIGRATIONS_DATABASE_URL. The connection string
// is printed once and never logged anywhere else. The rest of a grant's or
// revoke's output can land in a public Action log, so it names neither the
// account nor its role, which is built from the email, nor the reason or
// the case id.

const args = parseDbAccessArgs(process.argv.slice(2));
if ("error" in args) {
  console.error(`${args.error}\n${DB_ACCESS_USAGE}`);
  process.exit(1);
}

loadEnv();
const conn = migrationsDatabaseUrl(process.env);
if ("error" in conn) {
  console.error(conn.error);
  process.exit(1);
}
// The pool reads DATABASE_URL on first use: point it at the migrations role.
process.env.DATABASE_URL = conn.url;

if (args.command === "grant") {
  await run("Grant database access", async () => {
    const res = await dbAccessService.grant({ ...args, password: randomPassword() });
    if (isError(res)) return res;
    console.log(`Read-only, valid until ${res.validUntil}.`);
    console.log("Connection string (shown once; keep it out of chat, tickets and shell history):");
    console.log(connectionStringFor(conn.url, res.role, res.password));
    return res;
  });
} else if (args.command === "revoke") {
  await run("Revoke database access", async () => {
    const res = await dbAccessService.revoke(args);
    if (isError(res)) return res;
    console.log(res.dropped ? "Dropped the role." : "The account had no database role: nothing to do.");
    return res;
  });
} else {
  await run("List personal database roles", async () => {
    const res = await dbAccessService.list();
    if (isError(res)) return res;
    if (res.length === 0) console.log("No personal database roles.");
    for (const r of res)
      console.log(
        `${r.role}  ${r.expired ? "EXPIRED" : "valid until"} ${r.validUntil ?? "never"}  user ${r.userId ?? "?"}`,
      );
    return res;
  });
}
