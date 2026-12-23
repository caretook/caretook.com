import { entryMembers } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import {
  contactShare,
  fx,
  hoursAgo,
  recipientHome,
  recipientHomeAddress,
  TEST_GROUP,
} from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { sectionToggle } from "./entrySectionsWorld";
import * as entryRoute from "./route";

// The event's Going to section and its place row: what it suggests from the group's records, and what a
// pick or typing saves. Every name and address is made up.

const ENTRY = "/app/groups/:groupId/entries/:entryId";
const VISIT = fx.event({ title: "Cardiology", occurredAt: hoursAgo(5), text: "" });
const PRACTICE = fx.provider({ name: "Elm Practice", type: "practice", address: "12 Elm St" });
const DOCTOR = fx.provider({
  name: "Dr. Alvarez",
  type: "clinician",
  placeIds: [PRACTICE.row.id],
  address: "9 Oak Ave",
});
const DRUGSTORE = fx.provider({ name: "Corner Pharmacy", type: "pharmacy", address: "5 Main St" });
const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a41", name: "Rosa Delgado" });
const MEMBER = fx.member({ userId: ROSA.id });
const LINK = fx.link(VISIT.id, DOCTOR.id);
const BASE = [
  VISIT,
  PRACTICE,
  DOCTOR,
  DRUGSTORE,
  ROSA,
  MEMBER,
  recipientHome(),
  recipientHomeAddress(),
  contactShare({ memberId: MEMBER.row.id, userId: ROSA.id, address: "8 Pine Ct" }),
  LINK,
];

const endsAt = (ends_at: string) => ({ ...VISIT, row: { ...VISIT.row, ends_at } });

const open = (options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({
    route: { path: ENTRY, module: entryRoute },
    url: `/app/groups/${TEST_GROUP.id}/entries/${VISIT.id}`,
    fixtures: BASE,
    ...options,
  });

const REGION = () => document.querySelector<HTMLElement>('main [data-region="place"]');
const INPUT = () => REGION()?.querySelector<HTMLTextAreaElement>("textarea") ?? null;
const MAP_LINK = () => REGION()?.querySelector<HTMLAnchorElement>('a[data-action="map"]') ?? null;
const OPTIONS = () => [...document.querySelectorAll<HTMLElement>("[role=option]")];
const names = () => OPTIONS().map((o) => o.firstElementChild?.textContent);
type Device = Awaited<ReturnType<typeof open>>;
const place = async (device: Device) =>
  (
    await device.query<{ place: string | null }>("SELECT place FROM timeline_entry WHERE id = ?", [VISIT.id])
  )[0]?.place;

describe("the Going to section", () => {
  const CLOSED = () => sectionToggle("place")?.getAttribute("aria-expanded") === "false";

  test("with a place it starts open with its map action, and stays open through an edit and a clear", async () => {
    const device = await open({
      fixtures: [BASE.filter((f) => f !== LINK), { ...VISIT, row: { ...VISIT.row, place: "7 Cedar Rd" } }],
    });
    await waitUntil(() => !!MAP_LINK(), "the map action");
    expect(CLOSED()).toBe(false);
    await userEvent.fill(await found(INPUT), "Room 4B");
    (await found(INPUT)).blur();
    await expect.poll(() => place(device)).toBe("Room 4B");
    await userEvent.clear(await found(INPUT));
    (await found(INPUT)).blur();
    await expect.poll(() => place(device)).toBeNull();
    await device.settle();
    expect(CLOSED()).toBe(false);
  });

  test("with none, a writer sees None, closed; a viewer sees no section", async () => {
    const fixtures = [VISIT];
    const device = await open({ fixtures });
    await waitUntil(CLOSED, "the closed section");
    expect(REGION()?.querySelector("[data-section-summary]")?.textContent).toBe(
      entryMembers.text.sections.none,
    );
    await device.screen.unmount();

    const viewer = await open({ fixtures, role: "viewer" });
    await waitUntil(() => !!document.querySelector("main h1"), "the page");
    await viewer.settle();
    expect(REGION()).toBeNull();
  });
});

describe("the event's place", () => {
  test("suggests the group's records in order, saves a pick or the typed text, and clears", async () => {
    const device = await open();
    await waitUntil(() => !!INPUT());
    await expect.poll(() => INPUT()?.placeholder).toBe("12 Elm St");
    expect(REGION()?.textContent).toContain("Dr. Alvarez");

    (await found(INPUT)).focus();
    await expect.poll(names).toEqual(["Elm Practice", "Corner Pharmacy", "Home", "Rosa Delgado"]);
    expect(OPTIONS()[2]?.textContent).toMatch(/1428 Elm Street[\s\S]*Springfield, OR 97477/);

    await userEvent.keyboard("corn");
    await expect.poll(names).toEqual(["Corner Pharmacy", "corn"]);
    await userEvent.click(await found(() => OPTIONS()[0]));
    await expect.poll(() => place(device)).toBe("Corner Pharmacy, 5 Main St");

    // Leaving after a pick keeps the whole text.
    (await found(INPUT)).blur();
    await device.settle();
    expect(await place(device)).toBe("Corner Pharmacy, 5 Main St");
    expect(INPUT()?.value).toBe("Corner Pharmacy, 5 Main St");

    // Choosing the typed text saves it and closes the list.
    await userEvent.fill(await found(INPUT), "corn");
    await expect.poll(names).toEqual(["Corner Pharmacy", "corn"]);
    await userEvent.click(await found(() => OPTIONS()[1]));
    await expect.poll(() => place(device)).toBe("corn");
    await device.settle();
    expect(names()).toEqual([]);

    await userEvent.clear(await found(INPUT));
    (await found(INPUT)).blur();
    await expect.poll(() => place(device)).toBeNull();
  });

  test("Enter on the map link opens it", async () => {
    await open();
    const link = await found(MAP_LINK);
    let opened = 0;
    link.addEventListener("click", (e) => {
      e.preventDefault();
      opened += 1;
    });
    link.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => opened).toBe(1);
    expect(document.activeElement).toBe(link);
  });

  test("a place from another device, arriving with the map link focused, shows and stays", async () => {
    const device = await open();
    (await found(MAP_LINK)).focus();
    await device.sync({ ...VISIT, row: { ...VISIT.row, place: "7 Cedar Rd" } });
    await expect.poll(() => INPUT()?.value).toBe("7 Cedar Rd");

    (await found(INPUT)).focus();
    (await found(INPUT)).blur();
    await device.settle();
    expect(await place(device)).toBe("7 Cedar Rd");
  });

  test("a refused save is tried again on leaving the field again", async () => {
    // Its end is before its start: every change to it is refused, until the end is put right.
    const device = await open({ fixtures: [BASE, endsAt(hoursAgo(6))] });
    await userEvent.fill(await found(INPUT), "Room 4B");
    (await found(INPUT)).blur();
    await waitUntil(() => !!document.querySelector("main [role=alert]"), "the refusal");
    expect(await place(device)).toBeNull();

    await device.sync(endsAt(hoursAgo(4)));
    await device.settle();
    expect(INPUT()?.value).toBe("Room 4B");
    (await found(INPUT)).focus();
    (await found(INPUT)).blur();
    await expect.poll(() => place(device)).toBe("Room 4B");
  });

  test("leaving writes nothing over a place that arrived, after a pick or with nothing typed", async () => {
    const device = await open();
    const arrives = async (text: string) => {
      await device.sync({ ...VISIT, row: { ...VISIT.row, place: text } });
      await expect.poll(() => INPUT()?.value).toBe(text);
      expect(document.activeElement).toBe(INPUT());
      (await found(INPUT)).blur();
      await device.settle();
      expect(await place(device)).toBe(text);
      expect(INPUT()?.value).toBe(text);
    };

    (await found(INPUT)).focus();
    await arrives("7 Cedar Rd");

    await userEvent.fill(await found(INPUT), "corn");
    await userEvent.click(await found(() => OPTIONS()[0]));
    await expect.poll(() => place(device)).toBe("Corner Pharmacy, 5 Main St");
    await device.settle();
    await arrives("3 Fir Rd");
  });

  test("typed text wins over a place that arrived meanwhile", async () => {
    const device = await open();
    await userEvent.fill(await found(INPUT), "Room 4B");
    await device.sync({ ...VISIT, row: { ...VISIT.row, place: "7 Cedar Rd" } });
    await device.settle();
    expect(INPUT()?.value).toBe("Room 4B");
    (await found(INPUT)).blur();
    await expect.poll(() => place(device)).toBe("Room 4B");
  });

  test("a stored address keeps its lines: shown on two, untouched by leaving, kept by an edit", async () => {
    const ADDRESS = "48 Harbor Heart Center\nSpringfield, CA 90000";
    const device = await open({ fixtures: [BASE, { ...VISIT, row: { ...VISIT.row, place: ADDRESS } }] });
    const field = await found(INPUT);
    expect(field.value).toBe(ADDRESS);
    const line = parseFloat(getComputedStyle(field).lineHeight);
    expect(field.clientHeight).toBeGreaterThanOrEqual(line * 2);
    expect(field.scrollHeight).toBeLessThanOrEqual(field.clientHeight);
    field.focus();
    field.blur();
    await device.settle();
    expect((await device.queued()).filter((op) => op.type === "timeline_entry")).toEqual([]);

    await userEvent.click(field);
    field.setSelectionRange(ADDRESS.length, ADDRESS.length);
    // Enter saves; it adds no line.
    await userEvent.keyboard("1{Enter}");
    await expect.poll(() => place(device)).toBe(`${ADDRESS}1`);
    expect(document.activeElement).not.toBe(field);
  });

  test("a viewer sees the place as text, with no field", async () => {
    await open({ role: "viewer" });
    await waitUntil(() => !!REGION()?.textContent?.includes("12 Elm St"), "the viewer's place");
    expect(INPUT()).toBeNull();
  });
});
