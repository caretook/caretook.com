import { expect, test } from "vitest";
import { renderWithDevice } from "../../../test/device";
import { fx, hoursAgo, series, TEST_USER } from "../../../test/fixtures";
import { readRows, updateEntry } from "./timeline.sync";

// An edit that takes a visit off its series ("Only this visit"), on the
// device: an Easy helper's is refused before anything is written, as the
// server would refuse its upload. Every name is made up.

const dialysis = series();
const at = { occurredAt: hoursAgo(2), createdBy: TEST_USER.id };
const visit = fx.event({ ...at, seriesId: dialysis.id, seriesDay: "2026-11-18" });
const detached = fx.event({ ...at, seriesId: dialysis.id, seriesDay: "2026-11-20", seriesDetached: true });
const single = fx.event(at);

const open = async (role: "caretaker" | "easy_helper") => {
  const { db } = await renderWithDevice({
    element: <p>Device</p>,
    role,
    fixtures: [dialysis, visit, detached, single],
  });
  const edit = (id: string) => updateEntry(db, id, { title: "Renamed" }, { detach: true });
  const row = async (id: string) =>
    (
      await readRows<{ title: string; series_detached: number | null }>(db, {
        sql: "SELECT title, series_detached FROM timeline_entry WHERE id = ?",
        params: [id],
      })
    )[0];
  return { edit, row };
};

test("an Easy helper's edit that would detach their visit is refused, with nothing written", async () => {
  const { edit, row } = await open("easy_helper");
  const before = await row(visit.id);
  expect(await edit(visit.id)).toMatchObject({ ok: false });
  expect(await row(visit.id)).toEqual(before);
});

test("an Easy helper still edits their single event, and a visit that is detached already", async () => {
  const { edit, row } = await open("easy_helper");
  expect(await edit(single.id)).toEqual({ ok: true });
  expect(await edit(detached.id)).toEqual({ ok: true });
  expect(await row(single.id)).toMatchObject({ title: "Renamed" });
  expect(await row(detached.id)).toMatchObject({ title: "Renamed", series_detached: 1 });
});

test("a writer's edit detaches the visit", async () => {
  const { edit, row } = await open("caretaker");
  expect(await edit(visit.id)).toEqual({ ok: true });
  expect(await row(visit.id)).toMatchObject({ title: "Renamed", series_detached: 1 });
});
