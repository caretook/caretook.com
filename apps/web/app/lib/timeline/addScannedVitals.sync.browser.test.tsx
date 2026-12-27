import { expect, test } from "vitest";
import { openDevice } from "../../../test/device";
import { hoursAgo, TEST_GROUP } from "../../../test/fixtures";
import { addScannedVitals } from "./addScannedVitals";

// The scanned readings' one write, on a real device database: a write that fails partway leaves nothing of the
// readings before it, so a Save tried again never doubles one (B-3976). Every number is made up.

const AT = Date.parse(hoursAgo(1));
const photo = (value: number, at = AT) => ({ at, readings: [{ type: "heartRate" as const, value }] });

const open = async () => {
  const device = await openDevice({ role: "caretaker" });
  const count = async () =>
    (await device.query<{ n: number }>("SELECT count(*) AS n FROM timeline_entry"))[0]?.n ?? 0;
  return { ...device, count };
};

test("readings whose write fails at the second leave none of the first, and say they weren't saved", async () => {
  const { db, count } = await open();
  // The second reading's row is refused by the database itself, after the first was written in the same write.
  const ids = ["4b1f6c1e-6a52-4c0e-9a4e-1f3a5d7b9c01", "4b1f6c1e-6a52-4c0e-9a4e-1f3a5d7b9c01"];
  const made = crypto.randomUUID.bind(crypto);
  crypto.randomUUID = () => ids.shift() as ReturnType<typeof made>;
  try {
    expect(await addScannedVitals(db, TEST_GROUP.id, [photo(64), photo(66)])).toMatchObject({
      failed: expect.any(String) as string,
    });
  } finally {
    crypto.randomUUID = made;
  }
  expect(await count()).toBe(0);
});

test("the same readings, written whole, are one entry each", async () => {
  const { db, count } = await open();
  expect(await addScannedVitals(db, TEST_GROUP.id, [photo(64), photo(66, AT + 1000)])).toEqual({ ok: true });
  expect(await count()).toBe(2);
});
