import { afterEach, expect, test } from "vitest";
import { useSyncState } from "./index";
import { setUploadFailed } from "../../../test/database";
import { closeDevices, renderWithDevice } from "../../../test/device";

// The header's waiting count (`useSyncState`) as uploads finish. PowerSync
// takes an uploaded batch out of the queue with `DELETE ... WHERE id <= ?`,
// which its watch sees; a DELETE with no WHERE runs as SQLite's truncate,
// which reports no change, so the watch keeps the old count (B-1900). An
// upload's end changes PowerSync's status, and the count is read again then.

afterEach(closeDevices);

const Counts = () => {
  const state = useSyncState();
  return <p>{state ? `waiting ${state.waiting}` : "no state"}</p>;
};

test("the waiting count drops to 0 when the queue empties and the upload ends", async () => {
  const d = await renderWithDevice({ element: <Counts /> });
  const queue = () => d.db.powersync.execute("INSERT INTO todo (id, title) VALUES (uuid(), 'Fictional')");
  await queue();
  await queue();
  await expect.element(d.screen.getByText("waiting 2")).toBeVisible();

  // An upload finishing its first batch, as PowerSync's uploader does.
  await (await d.db.powersync.getCrudBatch(1))?.complete();
  await expect.element(d.screen.getByText("waiting 1")).toBeVisible();

  // The rest leaves in a DELETE the watch doesn't hear of; the upload's end does.
  await d.db.powersync.execute("DELETE FROM ps_crud");
  setUploadFailed(d.db, false);
  await expect.element(d.screen.getByText("waiting 0")).toBeVisible();
});
