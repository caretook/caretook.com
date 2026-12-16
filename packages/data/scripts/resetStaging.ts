import { isError } from "../src/errors";
import { resetStaging } from "../src/db/resetStaging";
import { run } from "./run";

const NAMES = { staging: "Staging", demo: "The demo" } as const;

await run("Reset and reseeded", async () => {
  const res = await resetStaging();
  if (!isError(res)) console.log(`${NAMES[res.env]} reset and reseeded`);
  return res;
});
