import { common, profilePages } from "@caretook/data/i18n";
import { DEFAULT_UNITS } from "@caretook/data/schema";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { forgetDeviceFiles, waiting } from "~/lib/documents/deviceFiles";
import { drainOutbox, useWaiting } from "~/lib/documents/uploadOutbox";
import { apiCalls } from "../../../../../../test/api";
import { renderWithDevice } from "../../../../../../test/device";
import { symptomType, TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { documentHandlers, drawnJpeg, newDocumentStore } from "../../profile/documentsWorld";
import { EntryForm } from "../EntryForm";
import { takeFiles } from "../pickedFiles";
import { chooseEasyMode, openTimeline, TIMELINE_URL } from "../timelineWorld";
import { clientAction } from "./route";

// A photo picked while logging a symptom: the symptom saves at once, the photo
// waits on the device under its id and uploads once the symptom is sent. Only
// a symptom takes files. Fictional drawn images only, on the stand-in server.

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
  document.removeEventListener("formdata", notePosted);
  delete (navigator as { onLine?: boolean }).onLine;
  await forgetDeviceFiles();
});

const sheet = () => document.querySelector<HTMLElement>("[data-sheet=panel]");
const filesField = () => sheet()?.querySelector<HTMLElement>("[data-new-entry-files]") ?? null;
const picked = () =>
  [...(filesField()?.querySelectorAll("[data-chip]") ?? [])].map((chip) => chip.textContent);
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

/** Choose `file` in the form's picker. */
const pick = async (file: File) => {
  const field = await found(() => filesField()?.querySelector<HTMLInputElement>("input[type=file]"));
  const chosen = new DataTransfer();
  chosen.items.add(file);
  field.files = chosen.files;
  field.dispatchEvent(new Event("change", { bubbles: true }));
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
const chooseVitals = async () => {
  await userEvent.click(page.getByRole("button", { name: /^Vitals/ }));
  await userEvent.click(page.getByRole("menuitem", { name: "Heart rate" }));
  await expect.poll(filesField).toBeNull();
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
    await pick(await photo("blurred.jpg"));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(page.getByRole("button", { name: common.text.kit.keepEditing }));
    await pick(await photo("swelling.jpg"));
    await userEvent.click(page.getByRole("button", { name: "Remove blurred.jpg" }));
    await expect.poll(picked).toEqual(["swelling.jpg"]);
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

  test("a file of a type that isn't allowed: a toast says why, the symptom and the other file are kept", async () => {
    const { device } = await open();
    await nameIt("Fictional bruise");
    await pick(new File(["Fictional words"], "notes.txt", { type: "text/plain" }));
    await pick(await photo("bruise.jpg"));
    await save();
    await expect
      .poll(() => document.body.textContent)
      .toContain(profilePages.text.documents.refused.notAllowedType);
    expect(await entries(device)).toMatchObject([{ kind: "symptom" }]);
    expect((await waiting(TEST_USER.id)).map((f) => f.name)).toEqual(["bruise.jpg"]);
  });

  test.each([
    ["the sheet is closed", cancel],
    ["Vitals is chosen", chooseVitals],
  ])("%s while the save is still writing: the photo is stored under the symptom", async (_, meanwhile) => {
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
    await meanwhile();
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

  test("Vitals chosen after picking: the field and its photo go, and the vital saves with nothing stored", async () => {
    const { device } = await open();
    await pick(await photo("rash.jpg"));
    await chooseVitals();
    await userEvent.fill(
      await found(() => sheet()?.querySelector<HTMLInputElement>('input[name="vital.0.value"]')),
      "72",
    );
    await save();
    expect(await entries(device)).toMatchObject([{ kind: "vital" }]);
    expect(await waiting(TEST_USER.id)).toEqual([]);
  });
});

/** The form with nothing to close it: after a save it's empty, for the next entry. */
const StaysOpen = () => <EntryForm units={DEFAULT_UNITS} />;

test("a double click on Save writes one symptom; a stopped, refused or finished save lets the next through", async () => {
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
  }
  await device.settle();
  expect(await saved()).toEqual(["Fictional itch", "Fictional rash"]);
});
