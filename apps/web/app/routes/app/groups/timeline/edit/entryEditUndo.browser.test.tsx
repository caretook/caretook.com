import { common, frame } from "@caretook/data/i18n";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions, recentActions } from "~/lib/app-shell/recentActions";
import { localTimeZone } from "~/lib/core/format";
import { at, fx, TEST_GROUP } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { openTimeline, rowWith, TIMELINE_URL } from "../timelineWorld";

// An entry edit's Undo (`recordEdit` after the edit sheet's save): "Saved:
// <name>" with Undo, which writes back only the fields the save changed, at
// their values before it (last write wins); a save that changes nothing
// records nothing; and an Undo after the entry was deleted fails and writes
// nothing. Joining saves and the rest of `recordEdit` are unit-tested
// (`editUndo.test.ts`). A symptom's name
// is its title. An entry recorded in another time zone, saved unchanged,
// records nothing either: the device's zone the save writes isn't a change of
// the writer's. Every name is made up.

/** On a whole minute, as the form's When field saves it. */
const WHEN = (() => {
  const t = new Date(Date.now() - 3_600_000);
  t.setSeconds(0, 0);
  return at(t);
})();
const KNEE = fx.symptom({ name: "Sore knee", severity: 2, body: "Left side", occurredAt: WHEN });
/** The same entry as another device then wrote it. */
const kneeAs = (values: { name: string; body: string | null; deletedAt?: string }) =>
  fx.symptom({ id: KNEE.id, severity: 2, occurredAt: WHEN, ...values });

const UNDO = common.text.kit.undo;
const savedAs = (name: string) => frame.text.saved.replace("{{name}}", name);

type Device = Awaited<ReturnType<typeof openTimeline>>;

const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");
const NAME = () => document.querySelector<HTMLInputElement>('[role=dialog] input[name="symptomName"]');
const NOTES = () => document.querySelector<HTMLTextAreaElement>('[role=dialog] textarea[name="body"]');
const SUBMIT = () => SHEET()?.querySelector<HTMLButtonElement>('button[type="submit"]') ?? null;
const toast = (message: string) => page.getByRole("alertdialog", { name: message });
const undo = (message: string) => toast(message).getByRole("button", { name: UNDO, exact: true });
const labels = () => recentActions(TEST_GROUP.id).map((a) => a.label);

const stored = async (device: Device) => {
  const [row] = await device.query<{ name: string; body: string | null }>(
    "SELECT json_extract(details, '$.name') AS name, body FROM timeline_entry WHERE id = ?",
    [KNEE.id],
  );
  return row;
};

/** Change what's given and Save; the sheet closes. */
const save = async ({ name, notes }: { name?: string; notes?: string }) => {
  if (name !== undefined) await userEvent.fill(await found(NAME), name);
  if (notes !== undefined) await userEvent.fill(await found(NOTES), notes);
  await userEvent.click(await found(SUBMIT));
  await expect.poll(SHEET).toBeNull();
};

const open = async () => {
  const device = await openTimeline({
    role: "caretaker",
    url: `${TIMELINE_URL}/${KNEE.id}/edit`,
    fixtures: [KNEE],
  });
  await found(NAME);
  return device;
};

afterEach(() => clearRecentActions());

describe("an entry edit's Undo", () => {
  test("Saved: <name> with Undo, which puts the old name back, and is a recent action", async () => {
    const device = await open();
    await save({ name: "Sore knee, worse" });
    await expect.element(undo(savedAs("Sore knee, worse"))).toBeVisible();
    expect(labels()).toEqual([savedAs("Sore knee, worse")]);
    expect(await stored(device)).toEqual({ name: "Sore knee, worse", body: "Left side" });
    await userEvent.click(undo(savedAs("Sore knee, worse")));
    await expect.poll(() => stored(device)).toEqual({ name: "Sore knee", body: "Left side" });
    await expect.poll(() => rowWith("Sore knee, worse")).toBeUndefined();
    expect(labels()).toEqual([]);
  });

  test("Undo writes back only the fields the edit changed, over another write's (last write wins)", async () => {
    const device = await open();
    await save({ name: "Sore knee, worse" });
    await expect.element(undo(savedAs("Sore knee, worse"))).toBeVisible();
    await device.sync([kneeAs({ name: "Sore knee, swollen", body: "Both sides now" })]);
    await userEvent.click(undo(savedAs("Sore knee, worse")));
    await expect.poll(() => stored(device)).toEqual({ name: "Sore knee", body: "Both sides now" });
  });

  test("Undo after the entry was deleted fails and writes nothing", async () => {
    const device = await open();
    await save({ name: "Sore knee, worse" });
    await expect.element(undo(savedAs("Sore knee, worse"))).toBeVisible();
    await device.sync([kneeAs({ name: "Sore knee, worse", body: "Left side", deletedAt: at() })]);
    const queued = (await device.queued()).length;
    await userEvent.click(undo(savedAs("Sore knee, worse")));
    await expect.element(toast(frame.text.undoFailed)).toBeVisible();
    expect(await stored(device)).toEqual({ name: "Sore knee, worse", body: "Left side" });
    expect((await device.queued()).length).toBe(queued);
  });

  describe("an entry recorded in another time zone", () => {
    /** A zone that isn't the device's. */
    const AWAY = localTimeZone() === "Asia/Tokyo" ? "Europe/Lisbon" : "Asia/Tokyo";
    const AWAY_KNEE = fx.symptom({
      id: KNEE.id,
      name: "Sore knee",
      severity: 2,
      body: "Left side",
      occurredAt: WHEN,
      timeZone: AWAY,
    });
    const AWAY_PULSE = fx.vital({
      readings: [{ type: "heartRate", value: 72 }],
      occurredAt: WHEN,
      timeZone: AWAY,
    });

    const openAway = async (entry: typeof AWAY_KNEE) => {
      const device = await openTimeline({
        role: "caretaker",
        url: `${TIMELINE_URL}/${entry.id}/edit`,
        fixtures: [entry],
      });
      await found(SUBMIT);
      return device;
    };

    const zoneOf = async (device: Device, id: string) => {
      const [row] = await device.query<{ time_zone: string }>(
        "SELECT time_zone FROM timeline_entry WHERE id = ?",
        [id],
      );
      return row?.time_zone;
    };

    test("a symptom saved with nothing changed records nothing", async () => {
      const device = await openAway(AWAY_KNEE);
      await save({});
      await device.settle();
      expect(labels()).toEqual([]);
      expect(document.querySelector("[role=alertdialog]")).toBeNull();
    });

    test("a vital saved with nothing changed records nothing", async () => {
      const device = await openAway(AWAY_PULSE);
      await save({});
      await device.settle();
      expect(labels()).toEqual([]);
      expect(document.querySelector("[role=alertdialog]")).toBeNull();
    });

    test("a real change still offers Undo, which puts back the name and the zone", async () => {
      const device = await openAway(AWAY_KNEE);
      await save({ name: "Sore knee, worse" });
      await expect.element(undo(savedAs("Sore knee, worse"))).toBeVisible();
      expect(labels()).toEqual([savedAs("Sore knee, worse")]);
      await userEvent.click(undo(savedAs("Sore knee, worse")));
      await expect.poll(() => stored(device)).toEqual({ name: "Sore knee", body: "Left side" });
      expect(await zoneOf(device, AWAY_KNEE.id)).toBe(AWAY);
    });
  });
});
