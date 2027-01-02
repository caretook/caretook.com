import type { SheetChoice } from "@caretook/data/schema";
import type { Fixture, GroupRole } from "../../../../../../test/fixtures";

import { booklet as words, frame, members } from "@caretook/data/i18n";
import { DEFAULT_SYMPTOMS, symptomTypeId, VITAL_TYPES } from "@caretook/data/schema";
import { ORPCError } from "@orpc/client";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, sheetChoice, symptomType, TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import * as booklet from "../route";
import * as choosing from "./route";

// The page where owners and admins choose what the printed Timeline sheet shows: what each tick saves, what can't be
// ticked, and what the picture above says of it.

const BOOKLET = `/app/groups/${TEST_GROUP.id}/booklet`;
const ROUTES = [
  { path: "/app/groups/:groupId/booklet", module: booklet },
  { path: "/app/groups/:groupId/booklet/timeline-sheet", module: choosing },
];
const ROW_ID = "7c1d2e30-5a6b-4c7d-8e9f-0a1b2c3d0001";
const text = words.text.timelineSheet;

type Saved = { groupId: string; choice: SheetChoice | null };
type Save = (input: Saved) => unknown;
const open = async ({
  choice,
  role = "owner",
  url = `${BOOKLET}/timeline-sheet`,
  save = () => ({}),
  read,
  online = true,
  fixtures = [],
}: {
  choice?: Partial<SheetChoice>;
  role?: GroupRole;
  url?: string;
  save?: Save;
  /** What the server says the choice is. */
  read?: () => SheetChoice | null;
  online?: boolean;
  fixtures?: Fixture[];
} = {}) => {
  const saves: (SheetChoice | null)[] = [];
  const device = await renderWithDevice({
    route: ROUTES,
    url,
    role,
    bareDevice: true,
    fixtures: [
      fx.group(),
      fx.recipient(),
      fx.member({ userId: TEST_USER.id, role }),
      ...DEFAULT_SYMPTOMS.map((name) => symptomType(name)),
      ...(choice ? [sheetChoice(choice, { id: ROW_ID })] : []),
      ...fixtures,
    ],
    api: online
      ? {
          "careGroup.recipient": () => ({}),
          "booklet.saveSheetChoice": (input) => {
            saves.push((input as Saved).choice);
            return save(input as Saved);
          },
          ...(read && {
            "booklet.sheetChoice": () => ({ groupId: TEST_GROUP.id, choice: read() }),
          }),
        }
      : undefined,
  });
  return { device, saves };
};

const refused = () =>
  new Response(JSON.stringify({ json: new ORPCError("FORBIDDEN", { message: "No" }).toJSON() }), {
    status: 403,
    headers: { "content-type": "application/json" },
  });

const id = (name: string) => symptomTypeId(TEST_GROUP.id, name);
const ids = (names: readonly string[]) => names.map(id);
const box = (key: string) => document.querySelector<HTMLInputElement>(`main [data-sheet-tick="${key}"]`);
const tick = (key: string) => userEvent.click(page.getByCss(`main [data-sheet-tick="${key}"]`));
const ticked = () =>
  [...document.querySelectorAll<HTMLInputElement>("main [data-sheet-tick]:checked")].map(
    (one) => one.dataset.sheetTick,
  );
const disabled = () =>
  [...document.querySelectorAll<HTMLInputElement>("main [data-sheet-tick]:disabled")].map(
    (one) => one.dataset.sheetTick,
  );
const status = () => document.querySelector("main [data-sheet-status]")?.textContent;
const pictured = () => document.querySelectorAll("main [data-sheet-picture] [data-sheet-symptom]").length;
const STANDARD = ["Dizziness", "Nausea", "Shortness of breath", "Swelling"];
const STANDARD_VITALS = ["bloodPressure", "temperature", "spo2", "sleep"] as const;
const ACTIVE = DEFAULT_SYMPTOMS.filter((name) => name !== "Pain");

describe("who may choose", () => {
  test.each(["owner", "admin"] as const)(
    "an %s goes there from the Timeline's tick and back, the ticks as they were",
    async (role) => {
      const { device } = await open({ role, url: `${BOOKLET}?pages=front,timeline` });
      await userEvent.click(page.getByRole("link", { name: text.choose }));
      await expect.element(page.getByRole("heading", { name: text.title })).toBeVisible();
      await userEvent.click(page.getByCss("[data-page-back]"));
      await expect.poll(() => device.location()).toBe(`${BOOKLET}?pages=front,timeline`);
    },
  );

  test.each(["caretaker", "viewer"] as const)(
    "a %s has no link there, and its address opens the booklet",
    async (role) => {
      const { device } = await open({ role });
      await expect.poll(() => device.location()).toBe(BOOKLET);
      await expect.element(page.getByRole("button", { name: words.text.setup.print })).toBeVisible();
      expect(page.getByRole("link", { name: text.choose }).elements()).toEqual([]);
    },
  );
});

describe("the ticks", () => {
  test("are the standard sheet's until someone chooses; the first saves them all with that one change", async () => {
    const { saves } = await open();
    await expect.poll(status).toBe(text.standard);
    expect(new Set(ticked())).toEqual(new Set([...ids(STANDARD), "pain", ...STANDARD_VITALS]));
    await tick("weight");
    await expect.poll(status).not.toBe(text.standard);
    await expect.poll(() => saves.length).toBe(1);
    expect(new Set(saves[0]?.symptoms)).toEqual(new Set(ids(STANDARD)));
    expect(saves[0]).toMatchObject({
      pain: true,
      vitals: ["bloodPressure", "temperature", "spo2", "weight", "sleep"],
    });
    expect(document.querySelectorAll("main [data-sheet-picture] [data-timeline-unit='weight']")).toHaveLength(
      1,
    );
  });

  test("made quickly go one save at a time, the last holding all of them, and none flashes back", async () => {
    let going = 0;
    let most = 0;
    const answers: (() => void)[] = [];
    const { device, saves } = await open({
      choice: { vitals: ["sleep"] },
      save: async () => {
        most = Math.max(most, ++going);
        await new Promise<void>((answer) => answers.push(answer));
        going--;
        return {};
      },
    });
    const WANTED = ["heartRate", "weight", "urineOutput", "sleep"];
    for (const key of ["heartRate", "weight", "urineOutput"]) await tick(key);
    expect(ticked()).toEqual(WANTED);
    answers.shift()?.();
    await expect.poll(() => saves.length).toBe(2);
    // The first save comes back while the second is out.
    await device.sync(sheetChoice(saves[0] ?? {}, { id: ROW_ID }));
    await device.settle();
    expect(ticked()).toEqual(WANTED);
    answers.shift()?.();
    await device.settle();
    expect(ticked()).toEqual(WANTED);
    expect(most).toBe(1);
    expect(saves.map((one) => one?.vitals)).toEqual([["heartRate", "sleep"], WANTED]);
    // Once it is the device's own, another admin's later choice shows.
    await device.sync(sheetChoice(saves[1] ?? {}, { id: ROW_ID }));
    await device.sync(sheetChoice({ pain: true }, { id: ROW_ID }));
    await expect.poll(ticked).toEqual(["pain"]);
  });

  test("another admin putting the choice back to what it was shows too, after a moment", async () => {
    const { device, saves } = await open({ choice: { vitals: ["sleep"] } });
    await tick("weight");
    await expect.poll(() => saves.length).toBe(1);
    await device.sync(sheetChoice(saves[0] ?? {}, { id: ROW_ID }));
    await device.settle();
    await device.sync(sheetChoice({ vitals: ["sleep"] }, { id: ROW_ID }));
    await expect.poll(ticked).toEqual(["sleep"]);
  });

  describe("on a copy that stays behind", () => {
    // The page's own clock, moved by hand; the rest goes on by itself.
    const slow = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    test("the choice stays and the server is asked: a tick later is built on what it has", async () => {
      const read = vi.fn<() => SheetChoice | null>();
      const { device, saves } = await open({ choice: { vitals: ["sleep"] }, read });
      slow();
      await tick("weight");
      await expect.poll(() => saves.length).toBe(1);
      await device.settle();
      await vi.advanceTimersByTimeAsync(20_000);
      // Another tick starts the wait again.
      await tick("heartRate");
      await expect.poll(() => saves.length).toBe(2);
      await device.settle();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(read).not.toHaveBeenCalled();
      expect(ticked()).toEqual(["heartRate", "weight", "sleep"]);
      // Someone else chose since, and the copy has neither.
      read.mockReturnValue({ pain: true, symptoms: [], vitals: ["weight"] });
      await vi.advanceTimersByTimeAsync(11_000);
      await expect.poll(ticked).toEqual(["pain", "weight"]);
      await tick("sleep");
      await expect
        .poll(() => saves.at(-1))
        .toEqual({ pain: true, symptoms: [], vitals: ["weight", "sleep"] });
      // The copy is followed again once it has caught up.
      await device.sync(sheetChoice(saves.at(-1) ?? {}, { id: ROW_ID }));
      await device.settle();
      await vi.advanceTimersByTimeAsync(4000);
      await device.sync(sheetChoice({ vitals: ["sleep"] }, { id: ROW_ID }));
      await expect.poll(ticked).toEqual(["sleep"]);
    });

    test("the server is asked less and less often, then no more until the next tick", async () => {
      const read = vi.fn<() => SheetChoice | null>(() => ({ pain: false, symptoms: [], vitals: ["weight"] }));
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const behind = () => page.getByText(frame.text.sync.stalledHint);
      const { device, saves } = await open({ choice: { vitals: ["sleep"] }, read });
      slow();
      await tick("weight");
      await expect.poll(() => saves.length).toBe(1);
      await device.settle();
      await vi.advanceTimersByTimeAsync(31_000);
      await expect.poll(() => read.mock.calls.length).toBe(1);
      await device.settle();
      await vi.advanceTimersByTimeAsync(31_000);
      expect(read).toHaveBeenCalledTimes(1);
      for (const asked of [2, 3, 4, 5]) {
        await vi.advanceTimersByTimeAsync(15 * 60_000);
        await expect.poll(() => read.mock.calls.length).toBe(asked);
        await device.settle();
      }
      await expect.element(behind()).toBeVisible();
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      await device.settle();
      expect(read).toHaveBeenCalledTimes(5);
      expect(logged).toHaveBeenCalledOnce();
      expect(ticked()).toEqual(["weight"]);
      // Come back to, the page asks once, and shows what someone else chose meanwhile.
      read.mockReturnValue({ pain: false, symptoms: [], vitals: ["spo2"] });
      document.dispatchEvent(new Event("visibilitychange"));
      await expect.poll(ticked).toEqual(["spo2"]);
      window.dispatchEvent(new Event("online"));
      await expect.poll(() => read.mock.calls.length).toBe(7);
      await expect.element(behind()).toBeVisible();
      await tick("heartRate");
      await expect.poll(() => saves.length).toBe(2);
      await device.settle();
      expect(behind().elements()).toEqual([]);
      await vi.advanceTimersByTimeAsync(31_000);
      await expect.poll(() => read.mock.calls.length).toBe(8);
    });

    test("a tick taken back doesn't show again when its save comes through late", async () => {
      const { device, saves } = await open({ choice: { vitals: ["sleep"] } });
      slow();
      await tick("weight");
      await tick("weight");
      await expect.poll(() => saves.length).toBe(2);
      await device.settle();
      await vi.advanceTimersByTimeAsync(10_000);
      await device.sync(sheetChoice(saves[0] ?? {}, { id: ROW_ID }));
      await device.settle();
      expect(ticked()).toEqual(["sleep"]);
    });
  });

  test("a refused save puts the tick back and says why", async () => {
    await open({
      choice: { vitals: ["sleep"] },
      save: refused,
    });
    await tick("weight");
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(ticked()).toEqual(["sleep"]);
  });

  test("a refused save goes back to the last one saved, the copy still without it", async () => {
    const save = vi.fn<Save>(() => ({}));
    const { device, saves } = await open({ choice: { vitals: ["sleep"] }, save });
    await tick("weight");
    await expect.poll(() => saves.length).toBe(1);
    await device.settle();
    save.mockImplementation(refused);
    await tick("heartRate");
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(ticked()).toEqual(["weight", "sleep"]);
  });

  test("a save that went through with its answer lost shows as soon as the copy brings it", async () => {
    const save = vi.fn<Save>(() => ({}));
    const { device, saves } = await open({ choice: { vitals: ["sleep"] }, save });
    await tick("weight");
    await expect.poll(() => saves.length).toBe(1);
    await device.settle();
    save.mockImplementation(() => new Response("", { status: 502 }));
    await tick("heartRate");
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(ticked()).toEqual(["weight", "sleep"]);
    await device.sync(sheetChoice(saves[1] ?? {}, { id: ROW_ID }));
    await expect.poll(ticked).toEqual(["heartRate", "weight", "sleep"]);
  });

  test("a save whose answer was lost, then one that went through: the copy passing the first shows the second", async () => {
    const save = vi.fn<Save>(() => new Response("", { status: 502 }));
    const { device, saves } = await open({ choice: { vitals: ["sleep"] }, save });
    await tick("weight");
    await expect.element(page.getByRole("alert")).toBeVisible();
    save.mockImplementation(() => ({}));
    await tick("heartRate");
    await expect.poll(() => saves.length).toBe(2);
    await device.settle();
    await device.sync(sheetChoice(saves[0] ?? {}, { id: ROW_ID }));
    await device.settle();
    expect(ticked()).toEqual(["heartRate", "sleep"]);
    await device.sync(sheetChoice(saves[1] ?? {}, { id: ROW_ID }));
    await device.settle();
    expect(ticked()).toEqual(["heartRate", "sleep"]);
  });

  test("without a connection they show what is chosen, and can't be changed", async () => {
    await open({ choice: { vitals: ["sleep"] }, online: false });
    await expect.element(page.getByText(members.text.offline)).toBeVisible();
    expect(ticked()).toEqual(["sleep"]);
    expect(disabled()).toHaveLength(ACTIVE.length + 1 + VITAL_TYPES.length);
  });

  test("with none in a part, it is left off the sheet, and says so", async () => {
    await open({ choice: {} });
    await expect.poll(() => page.getByText(text.none).elements().length).toBe(2);
    expect(pictured()).toBe(0);
  });
});

describe("a full sheet", () => {
  const saysFull = (part: string) => page.getByRole("group", { name: part }).getByText(text.full);

  test("twelve symptoms leave one line of vitals: one that would start another can't be ticked, one that fits can", async () => {
    const twelve = ACTIVE.slice(0, 12);
    await open({ choice: { symptoms: ids(twelve), vitals: ["bloodPressure", "heartRate", "temperature"] } });
    await expect.poll(pictured).toBe(12);
    expect(box("weight")?.disabled).toBe(true);
    expect(box("respiratoryRate")?.disabled).toBe(false);
    // The thirteenth symptom would start a line too, so both parts say it.
    await expect.element(saysFull(text.symptoms)).toBeVisible();
    await expect.element(saysFull(text.vitals)).toBeVisible();
    for (const name of twelve.slice(6)) await tick(id(name));
    await expect.poll(() => box("weight")?.disabled).toBe(false);
    expect(saysFull(text.vitals).elements()).toEqual([]);
  });

  test("six symptoms, pain and every vital: no other symptom can be ticked, until one is unticked", async () => {
    const six = ACTIVE.slice(0, 6);
    await open({ choice: { pain: true, symptoms: ids(six), vitals: [...VITAL_TYPES] } });
    await expect.poll(pictured).toBe(6);
    expect(new Set(disabled())).toEqual(new Set(ids(ACTIVE.slice(6))));
    expect(saysFull(text.vitals).elements()).toEqual([]);
    await tick(id(six[0] ?? ""));
    await expect.poll(disabled).toEqual([]);
  });
});

describe("the standard sheet again", () => {
  test("one tap takes it back, and Undo brings the choice back", async () => {
    const CHOICE: SheetChoice = { pain: false, symptoms: ids(["Cough"]), vitals: ["weight"] };
    const { device, saves } = await open({ choice: CHOICE });
    const standard = page.getByRole("button", { name: text.useStandard });
    await userEvent.click(standard);
    await expect.poll(status).toBe(text.standard);
    expect(standard.elements()).toEqual([]);
    expect(saves).toEqual([null]);
    await device.unsync([sheetChoice(CHOICE, { id: ROW_ID })]);
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(() => saves.length).toBe(2);
    expect(saves[1]).toEqual(CHOICE);
    await expect.poll(ticked).toEqual([id("Cough"), "weight"]);
  });
});
