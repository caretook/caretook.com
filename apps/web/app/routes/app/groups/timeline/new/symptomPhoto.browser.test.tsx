import type { Fixtures } from "../../../../../../test/fixtures";

import { common, profilePages, timelineForms } from "@caretook/data/i18n";
import { MAX_FILE_BYTES, MAX_FILE_SIZE_TEXT } from "@caretook/data/domain";
import { DEFAULT_UNITS } from "@caretook/data/schema";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { forgetDeviceFiles, waiting } from "~/lib/documents/deviceFiles";
import { drainOutbox, useWaiting } from "~/lib/documents/uploadOutbox";
import { apiCalls } from "../../../../../../test/api";
import { openDevice, renderWithDevice } from "../../../../../../test/device";
import {
  fx,
  medicationPass,
  newId,
  symptomType,
  TEST_GROUP,
  TEST_RECIPIENT,
  TEST_USER,
} from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { holdTimers } from "../../../../../../test/holdTimers";
import { SAVED_HOLD_MS } from "~/lib/core/useSaveOnce";
import { documentHandlers, drawnJpeg, newDocumentStore } from "../../profile/documentsWorld";
import { EntryForm } from "../EntryForm";
import { attachEntryFile, failedFiles } from "../FailedFiles";
import { takeFiles } from "../pickedFiles";
import { chooseEasyMode, openTimeline, rowOf, SAM, TIMELINE_ROUTES, TIMELINE_URL } from "../timelineWorld";
import * as newDose from "../new-dose/route";
import { clientAction } from "./route";

// A photo picked while logging a symptom: the symptom saves at once, the photo
// waits on the device under its id and uploads once the symptom is sent. A vital and
// one dose take files the same way; a round and food and drink don't. Fictional drawn images only, on the stand-in server.

let online = true;
/** The files' key as each reading of a form posted it (one submit reads it more than once). */
let postedKeys: string[] = [];
const notePosted = (e: FormDataEvent) => postedKeys.push(e.formData.get("pickedFiles") as string);
beforeEach(async () => {
  online = true;
  postedKeys = [];
  document.addEventListener("formdata", notePosted);
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
  await forgetDeviceFiles();
});
afterEach(async () => {
  vi.restoreAllMocks();
  document.removeEventListener("formdata", notePosted);
  delete (navigator as { onLine?: boolean }).onLine;
  await forgetDeviceFiles();
});

const sheet = () => document.querySelector<HTMLElement>("[data-sheet=panel]");
const filesField = () => sheet()?.querySelector<HTMLElement>("[data-new-entry-files]") ?? null;
const picked = () =>
  [...(filesField()?.querySelectorAll("[data-chip]") ?? [])].map((chip) => chip.textContent);
/** The form's refusal line, empty when it has none. */
const refusedLine = () => filesField()?.querySelector("[data-file-refused]")?.textContent ?? null;
/** What the refusal line says a file was refused for. */
const refusedFor = (name: string, reason: "notAllowedType" | "tooLarge") =>
  `${name}: ${profilePages.text.documents.refused[reason].replace("{{maxFileSize}}", MAX_FILE_SIZE_TEXT)}`;
/** How far the Files title starts from the form's fields. */
const titleOffset = () => {
  const row = filesField()?.querySelector("[role=group]");
  const title = document.getElementById(row?.getAttribute("aria-labelledby") ?? "");
  const name = sheet()?.querySelector("[name=symptomName]");
  return title && name && title.getBoundingClientRect().left - name.getBoundingClientRect().left;
};
const textFile = () => new File(["Fictional words"], "notes.txt", { type: "text/plain" });
const hugePdf = () =>
  new File(["%PDF", new Uint8Array(MAX_FILE_BYTES)], "huge.pdf", { type: "application/pdf" });
const photo = async (name: string) => new File([await drawnJpeg()], name, { type: "image/jpeg" });

const open = async () => {
  const store = newDocumentStore();
  const calls = apiCalls();
  const device = await openTimeline({
    url: `${TIMELINE_URL}/new/symptom`,
    fixtures: [],
    api: calls.record(documentHandlers(store, "owner", () => Promise.resolve())),
  });
  await found(filesField);
  return { device, store, calls };
};

/** Choose each file in turn in the form's picker, all at once (no check ends between), not waiting for them to show. */
const choose = async (...files: File[]) => {
  const field = await found(() => filesField()?.querySelector<HTMLInputElement>("input[type=file]"));
  for (const file of files) {
    const chosen = new DataTransfer();
    chosen.items.add(file);
    field.files = chosen.files;
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }
};
/** Choose `file` and wait for its chip. */
const pick = async (file: File) => {
  await choose(file);
  await expect.poll(picked).toContain(file.name);
};

const nameIt = async (name: string) =>
  userEvent.fill(
    await found(() => sheet()?.querySelector<HTMLInputElement>("input[name=symptomName]")),
    name,
  );
const submit = async () =>
  userEvent.click(await found(() => sheet()?.querySelector<HTMLElement>("button[type=submit]")));
const save = async () => {
  await submit();
  await expect.poll(sheet).toBeNull();
};
const cancel = async () => {
  await userEvent.click(await found(() => sheet()?.querySelector<HTMLElement>("form [data-form-cancel]")));
  await expect.poll(sheet).toBeNull();
};
const entries = (device: Awaited<ReturnType<typeof open>>["device"]) =>
  device.query<{ id: string; kind: string }>("SELECT id, kind FROM timeline_entry");

/** No file is left in memory under any key a form posted; asking for one again is logged. */
const expectNoneKept = () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const keys = postedKeys.filter(Boolean);
  expect(keys).not.toEqual([]);
  expect(keys.flatMap(takeFiles)).toEqual([]);
  expect(logged).toHaveBeenCalledTimes(keys.length);
  logged.mockRestore();
};

/** The symptom row's notices, one per file that couldn't be attached. */
const notices = () => [...(rowOf("Symptom")?.querySelectorAll<HTMLElement>("[data-failed-file]") ?? [])];
const noticeButton = (label: string) =>
  [...(notices()[0]?.querySelectorAll("button") ?? [])].find((b) => b.textContent === label);
const { retryFile: RETRY } = timelineForms.text.actions;
const DISMISS = common.text.kit.dismiss;
/** The link over the whole row. */
const rowLink = () => rowOf("Symptom")?.querySelector(":scope > a");

/** The device has no room for a file named `name`, until `mockRestore()`. */
const noRoomFor = (name: string) => {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called below with its store as `this`
  const put = IDBObjectStore.prototype.put;
  let refusals = 0;
  const full = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    ...args: Parameters<IDBObjectStore["put"]>
  ) {
    const stored = args[0] as { addedAt?: number; name?: string } | undefined;
    if (stored?.addedAt && stored.name === name) {
      refusals += 1;
      throw new DOMException("Fictional full disk", "QuotaExceededError");
    }
    return put.apply(this, args);
  });
  return { refusals: () => refusals, restore: () => full.mockRestore() };
};

/** The symptom's waiting files, as a screen lists them. */
function Waiting({ entryId }: { entryId: string }) {
  const files = useWaiting(TEST_GROUP.id, { entryId });
  return (
    <output data-waiting-names="">{files.map((f) => `${f.name}:${f.refused ?? "waiting"}`).join()}</output>
  );
}

describe("a photo picked while logging a symptom", () => {
  test("online, the symptom is written once and the sheet closes; the photo uploads to it once it's sent", async () => {
    const { device, store, calls } = await open();
    await nameIt("Fictional rash");
    await pick(await photo("rash.jpg"));
    await save();

    expectNoneKept();
    const [symptom, ...more] = await entries(device);
    expect(more).toEqual([]);
    await drainOutbox(device.db, TEST_USER.id);
    expect(calls.of("documents.begin")).toEqual([]);

    await device.db.powersync.execute("DELETE FROM ps_crud");
    await drainOutbox(device.db, TEST_USER.id);
    expect(calls.of("documents.begin")).toHaveLength(1);
    expect(store.documents).toMatchObject([{ entryId: symptom?.id, name: "rash.jpg", state: "ready" }]);
  });

  test("offline, closing asks first, a removed pick isn't stored and the other waits on the symptom", async () => {
    const { device } = await open();
    online = false;
    expect(titleOffset()).toBeCloseTo(0, 0);
    await pick(await photo("blurred.jpg"));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(page.getByRole("button", { name: common.text.kit.keepEditing }));
    await pick(await photo("swelling.jpg"));
    await userEvent.click(page.getByRole("button", { name: "Remove blurred.jpg" }));
    await expect.poll(picked).toEqual(["swelling.jpg"]);
    expect(titleOffset()).toBeCloseTo(0, 0);
    // Refused without a name: the pick stays for the next try.
    await submit();
    await found(() => sheet()?.querySelector('[aria-invalid="true"]'));
    await nameIt("Fictional swelling");
    await save();
    expectNoneKept();

    const [symptom] = await entries(device);
    await render(<Waiting entryId={symptom?.id ?? ""} />);
    await expect
      .poll(() => document.querySelector("[data-waiting-names]")?.textContent)
      .toBe("swelling.jpg:waiting");
  });

  test("a text file picked beside a photo is refused at once, named with its reason; the rest is kept; two files refused while both are checked are both named", async () => {
    const { device } = await open();
    await nameIt("Fictional bruise");
    await pick(await photo("bruise.jpg"));
    const file = textFile();
    await choose(file);
    await expect.poll(refusedLine).toBe(refusedFor(file.name, "notAllowedType"));
    expect(picked()).toEqual(["bruise.jpg"]);
    expect(sheet()?.querySelector<HTMLInputElement>("input[name=symptomName]")?.value).toBe(
      "Fictional bruise",
    );
    expect(await entries(device)).toEqual([]);

    // Two files refused while both are checked are both named.
    await choose(textFile(), hugePdf());
    await expect
      .poll(() =>
        [...(filesField()?.querySelectorAll("[data-file-refused] > *") ?? [])].map((l) => l.textContent),
      )
      .toEqual(
        expect.arrayContaining([
          refusedFor("notes.txt", "notAllowedType"),
          refusedFor("huge.pdf", "tooLarge"),
        ]),
      );
    expect(picked()).toEqual(["bruise.jpg"]);

    // The next pick clears the line; saving writes the symptom with the photo alone.
    await pick(await photo("elbow.jpg"));
    expect(refusedLine()).toBe("");
    await userEvent.click(page.getByRole("button", { name: "Remove elbow.jpg" }));
    await save();
    expect(await entries(device)).toMatchObject([{ kind: "symptom" }]);
    await expect.poll(async () => (await waiting(TEST_USER.id)).map((f) => f.name)).toEqual(["bruise.jpg"]);
    expect(notices()).toEqual([]);
  });

  test("a file that can't be read when picked is kept for the save, and the failed check is logged", async () => {
    await open();
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const unreadable = new Error("Fictional unreadable file");
    const file = Object.assign(new File(["Fictional"], "rash.jpg"), {
      arrayBuffer: () => Promise.reject(unreadable),
    });
    await pick(file);
    await expect.poll(() => warned.mock.calls.some((call) => call.includes(unreadable))).toBe(true);
    expect(JSON.stringify(warned.mock.calls)).not.toContain("rash.jpg");
    expect(picked()).toEqual(["rash.jpg"]);
    expect(refusedLine()).toBe("");
    warned.mockRestore();
  });

  test("a file of a type that isn't allowed reaching the row: a toast and the row say why, with no Retry", async () => {
    const { device } = await open();
    await nameIt("Fictional bruise");
    await pick(await photo("bruise.jpg"));
    await save();
    const [symptom] = await entries(device);
    await attachEntryFile(
      device.db,
      TEST_GROUP.id,
      symptom?.id ?? "",
      new File(["Fictional words"], "notes.txt", { type: "text/plain" }),
    );
    const why = profilePages.text.documents.refused.notAllowedType;
    await expect.poll(() => document.querySelector("[data-toast-region]")?.textContent).toContain(why);
    await expect.poll(() => notices().map((n) => n.textContent)).toEqual([expect.stringContaining(why)]);
    expect(notices()[0]?.textContent).toContain("notes.txt");
    expect(noticeButton(RETRY)).toBeUndefined();
    await expect.poll(async () => (await waiting(TEST_USER.id)).map((f) => f.name)).toEqual(["bruise.jpg"]);

    noticeButton(DISMISS)?.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(notices).toEqual([]);
    expect(document.activeElement).toBe(rowLink());
  });

  test("one of two files the device can't store: Retry on the row adds that one, once, when there's room", async () => {
    const { device } = await open();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const disk = noRoomFor("rash.jpg");
    await nameIt("Fictional rash");
    await pick(await photo("rash.jpg"));
    await pick(await photo("elbow.jpg"));
    await save();
    await expect.poll(() => noticeButton(RETRY)).toBeDefined();
    expect(notices()).toHaveLength(1);

    noticeButton(RETRY)?.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(disk.refusals).toBe(2);
    // Still failing: the notice stays, and focus is back on its Retry.
    await expect.poll(() => noticeButton(RETRY)?.disabled).toBe(false);
    expect(document.activeElement).toBe(noticeButton(RETRY));

    disk.restore();
    const retry = noticeButton(RETRY);
    retry?.click();
    // The second tap comes before the button is off.
    retry?.click();
    await expect.poll(notices).toEqual([]);
    await expect.poll(() => document.activeElement).toBe(rowLink());
    await device.settle();
    const [symptom, ...more] = await entries(device);
    expect(more).toEqual([]);
    expect((await waiting(TEST_USER.id)).map((f) => [f.name, f.target]).sort()).toEqual([
      ["elbow.jpg", { entryId: symptom?.id }],
      ["rash.jpg", { entryId: symptom?.id }],
    ]);
    logged.mockRestore();
  });

  test.each([
    ["another person", { ...TEST_USER, id: SAM.id, name: "Sam Okafor" }],
    ["the same person, signed in again", { ...TEST_USER }],
  ])("failures that come back once %s has their database open leave nothing", async (_, next) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const entryId = newId();
    const device = await openDevice();
    await device.db.powersync.execute(
      `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at)
       VALUES (?, ?, ?, 'symptom', '2027-06-09T12:00:00.000000Z')`,
      [entryId, TEST_GROUP.id, TEST_RECIPIENT.id],
    );
    const failed = (userId: string) => [...(failedFiles(userId, TEST_GROUP.id, entryId) ?? [])];
    /** A file that can't be read, its reading held until `fail()`. */
    const unreadable = (name: string) => {
      let fail = () => {};
      const held = new Promise<ArrayBuffer>((_resolve, reject) => {
        fail = () => reject(new Error("Fictional unreadable file"));
      });
      const read = vi.fn(() => held);
      const file = Object.assign(new File(["Fictional"], name), { arrayBuffer: read });
      return { file, read, fail };
    };
    const attach = (file: File, id?: string) => attachEntryFile(device.db, TEST_GROUP.id, entryId, file, id);

    const first = unreadable("rash.jpg");
    first.fail();
    await attach(first.file);
    const [[id] = []] = failed(TEST_USER.id);
    expect(id).toBeDefined();

    // A retry and another file, both under way as the session changes.
    const again = unreadable("rash.jpg");
    const other = unreadable("elbow.jpg");
    const running = [attach(again.file, id), attach(other.file)];
    await expect.poll(() => [again.read, other.read].map((r) => r.mock.calls.length)).toEqual([1, 1]);
    await openDevice({ user: next });
    again.fail();
    other.fail();
    await Promise.all(running);
    for (const userId of [TEST_USER.id, next.id]) {
      expect(failed(userId)).toEqual([]);
      expect(await waiting(userId)).toEqual([]);
    }
    logged.mockRestore();
  });

  test("the sheet is closed while the save is still writing: the photo is stored under the symptom", async () => {
    const { device } = await open();
    const { drizzle } = device.db;
    const write = drizzle.transaction.bind(drizzle);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const transaction = vi
      .spyOn(drizzle, "transaction")
      .mockImplementationOnce((...args: Parameters<typeof write>) => held.then(() => write(...args)));
    await nameIt("Fictional rash");
    await pick(await photo("rash.jpg"));
    await submit();
    await expect.poll(() => transaction.mock.calls.length).toBe(1);
    await cancel();
    release();

    await expect.poll(() => entries(device)).toMatchObject([{ kind: "symptom" }]);
    const [symptom] = await entries(device);
    await expect
      .poll(async () => (await waiting(TEST_USER.id)).map((f) => [f.name, f.target]))
      .toEqual([["rash.jpg", { entryId: symptom?.id }]]);
  });

  test("the easy variant takes a photo too", async () => {
    chooseEasyMode();
    const { device } = await open();
    await pick(await photo("arm.jpg"));
    await save();
    const [symptom] = await entries(device);
    expect((await waiting(TEST_USER.id)).map((f) => f.target)).toEqual([{ entryId: symptom?.id }]);
  });
});

/** The form with nothing to close it: after a save it's empty, for the next entry. */
const StaysOpen = () => <EntryForm units={DEFAULT_UNITS} />;

describe("a photo picked while logging anything else", () => {
  const DOSE_PATH = "/app/groups/:groupId/timeline/new/dose";
  const [timeline, ...others] = TIMELINE_ROUTES;
  const ROUTES = [
    { ...timeline!, children: [{ path: DOSE_PATH, module: newDose }, ...(timeline!.children ?? [])] },
    ...others,
  ];
  const openSheet = async (path: string, fixtures: Fixtures = []) => {
    const device = await openTimeline({ route: ROUTES, url: `${TIMELINE_URL}/new/${path}`, fixtures });
    await found(() => sheet()?.querySelector("button[type=submit]"));
    return device;
  };
  const fill = async (field: string, value: string) =>
    userEvent.fill(await found(() => sheet()?.querySelector<HTMLInputElement>(field)), value);
  const ZINC = fx.medication({ name: "Zinc", schedule: { type: "asNeeded" } });

  test.each([
    {
      what: "a vital",
      kind: "vital",
      path: "vital?type=heartRate",
      fixtures: [] as Fixtures,
      type: () => fill('input[inputmode="numeric"]', "72"),
    },
    { what: "a dose", kind: "dose", path: "dose", fixtures: ZINC, type: () => Promise.resolve() },
    {
      what: "a new medication's dose",
      kind: "dose",
      path: "dose",
      fixtures: [] as Fixtures,
      type: () => fill('input[name="name"]', "Ibuprofen"),
    },
  ])("$what: it lands on that entry", async ({ kind, path, fixtures, type }) => {
    const device = await openSheet(path, fixtures);
    await type();
    await pick(await photo("screen.jpg"));
    await save();
    expectNoneKept();
    const [entry] = await device.query<{ id: string }>("SELECT id FROM timeline_entry WHERE kind = ?", [
      kind,
    ]);
    await expect
      .poll(async () => (await waiting(TEST_USER.id)).map((f) => [f.name, f.target]))
      .toEqual([["screen.jpg", { entryId: entry?.id }]]);
  });

  test("an as-needed round offers no picker, nor does food and drink", async () => {
    const aids = medicationPass({ name: "Bedtime aids", timing: JSON.stringify({ type: "asNeeded" }) });
    const slots = [{ passId: aids.id }];
    const balm = fx.medication({ name: "Fictional balm", schedule: { type: "scheduled", slots } });
    await openSheet(`dose?pass=${aids.id}`, [aids, balm]);
    expect(filesField()).toBeNull();
    await cancel();
    await openSheet("nutrition");
    expect(filesField()).toBeNull();
  });
});

test("a double click on Save writes one symptom; a stopped, refused or finished save lets the next through", async () => {
  const hold = holdTimers(SAVED_HOLD_MS);
  const device = await renderWithDevice({
    route: {
      path: "/app/groups/:groupId/timeline/new/:kind",
      module: { default: StaysOpen, clientAction },
    },
    url: `${TIMELINE_URL}/new/symptom`,
    fixtures: [symptomType("Nausea")],
  });
  const name = await found(() => document.querySelector<HTMLInputElement>("input[name=symptomName]"));
  const button = await found(() => name.form?.querySelector<HTMLElement>("button[type=submit]"));
  const saved = async () =>
    (
      await device.query<{ name: string }>(
        "SELECT json_extract(details, '$.name') AS name FROM timeline_entry ORDER BY name",
      )
    ).map((row) => row.name);

  // Stopped by the similar-name check, then refused without a name.
  await userEvent.fill(name, "Nausia");
  await userEvent.click(button);
  await found(() => document.querySelector("[data-symptom-gate]"));
  await userEvent.clear(name);
  await userEvent.click(button);
  await expect.poll(() => name.getAttribute("aria-invalid")).toBe("true");

  for (const symptom of ["Fictional itch", "Fictional rash"]) {
    await userEvent.fill(name, symptom);
    // The second press comes once the first is being written, before the button is off.
    await userEvent.dblClick(button);
    await expect.poll(() => name.value).toBe("");
    hold.run();
  }
  await device.settle();
  expect(await saved()).toEqual(["Fictional itch", "Fictional rash"]);
});
