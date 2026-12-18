import { afterAll, beforeAll } from "vitest";
import { endClient, getDb } from "../src/db/client";
import { appSettingSchema } from "../src/db/schema";
import { loadWorkerEnv } from "./env";

loadWorkerEnv();

// Each file starts with no app settings: a worker's files share its database,
// so a setting a file left behind (two-factor required, B-2703) would change
// what the next file's calls answer.
beforeAll(async () => {
  await getDb().delete(appSettingSchema);
});

afterAll(async () => {
  await endClient();
});
