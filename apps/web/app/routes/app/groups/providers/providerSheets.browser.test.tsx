import type { Route } from "./+types/route";
import type { DeviceRoute } from "../../../../../test/device";

import { useLayoutEffect } from "react";
import { useNavigate } from "react-router";
import { providerParts, providers as providersText } from "@caretook/data/i18n";
import { buildNoteDoc, noteText } from "@caretook/data/domain";
import { ON_EMERGENCY_LIST_MESSAGE, providerPlaceId } from "@caretook/data/schema";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { openTestDatabase, queuedWrites, syncDown } from "../../../../../test/database";
import { found, waitUntil } from "../../../../../test/found";
import { offered } from "../../../../../test/locators";
import {
  createAndLinkProvider,
  createProvider,
  linkProvider,
  placeHasPeopleRefusal,
  removeProvider,
  updateProvider,
} from "~/lib/providers/providers.sync";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { installTestDatabase, type SyncDb } from "~/lib/sync";
import { textOf } from "~/lib/i18n/text";
import { PHONE_LABELS } from "~/lib/providers/contactActions";
import { specialtySuggestions } from "~/lib/providers/specialties";
import { renderWithDevice } from "../../../../../test/device";
import { flattenFixtures, fx, providerPlace, TEST_USER } from "../../../../../test/fixtures";
import { requiredLabels, saysOptional } from "../../../../../test/required";
import {
  ADD_PROVIDER,
  chooseKind,
  CORNERSTONE,
  directory,
  field,
  fieldErrors,
  fill,
  FORM,
  formButton,
  GROUP,
  kind,
  listNames,
  MERCY,
  openMore,
  PATEL,
  CONTACT_NAMES,
  PICKUP,
  PROVIDER_ROUTES,
  PROVIDERS_URL,
  providerUrl,
  SHEET,
  submit,
  WESTSIDE,
} from "./providerWorld";
import * as providers from "./route";

// The directory's add and edit sheets on the test device (providers.mjs's
// sheet, practice-delete and device steps): Add over the list, validation on
// the fields (at most six phones, a seventh forced in refused), a clinician
// with two phones and a practice saved and queued whole, opening its page
// with Back to the list, edit by deep link, primary and past, delete at once
// with the toast's Undo (its phones and notes back), a practice that
// providers name refusing to go (said in the sheet), and the device module's
// own refusals (a viewer's writes, a symptom link, a bad practice). The
// device is offline throughout, so every save here is an offline write;
// uploading it and another device receiving it are roundtrip.mjs's sync
// matrix (6b); the server's rules are provider.int.test.ts's and
// syncProviders.int.test.ts's.

/** Back (history −1), as the browser's button does. */
let back = () => {};
function BackProbe() {
  const navigate = useNavigate();
  useLayoutEffect(() => {
    back = () => void navigate(-1);
  }, [navigate]);
  return null;
}
function ProvidersWithBack(props: Route.ComponentProps) {
  const List = providers.default;
  return (
    <>
      <BackProbe />
      <List {...props} />
    </>
  );
}
const ROUTES: DeviceRoute[] = [
  { ...PROVIDER_ROUTES[0]!, module: { ...providers, default: ProvidersWithBack } },
  ...PROVIDER_ROUTES.slice(1),
];

const open = (options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({ route: ROUTES, url: PROVIDERS_URL, fixtures: directory(), ...options });

type StoredProvider = {
  id: string;
  type: string;
  name: string;
  specialty: string | null;
  phones: string;
  email: string | null;
  address: string | null;
  website: string | null;
  hours: string | null;
  status: string;
  is_primary: number;
  deleted_at: string | null;
};
const placesOf = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
  (
    await device.query<{ place_id: string }>("SELECT place_id FROM provider_place WHERE provider_id = ?", [
      id,
    ])
  )
    .map((l) => l.place_id)
    .sort();
/** The form's Works at: its search box, and the names chosen. */
const PLACES = () =>
  FORM()?.querySelector<HTMLInputElement>('[data-providers-picker="places"] input[role="combobox"]') ?? null;
const chosenPlaces = () =>
  [...(FORM()?.querySelectorAll('[data-providers-picker="places"] li') ?? [])].map((li) =>
    li.textContent.trim(),
  );
const storedNamed = async (device: Awaited<ReturnType<typeof open>>, name: string) =>
  (await device.query<StoredProvider>("SELECT * FROM provider WHERE name = ?", [name]))[0];
const stored = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
  (await device.query<StoredProvider>("SELECT * FROM provider WHERE id = ?", [id]))[0];

/** A delete's toast, and its Undo. */
const TOAST = (id: string) => document.querySelector<HTMLElement>(`[data-provider-deleted="${id}"]`);
const undoButton = (id: string) =>
  [...(TOAST(id)?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.trim() === "Undo");
/** The sheet's refusal of a delete. */
const REFUSAL = () => document.querySelector<HTMLElement>("[role=dialog] [data-provider-delete-refusal]");
/** The text of the updates this device wrote to a provider's notes, merged. */
const writtenText = async (device: Awaited<ReturnType<typeof open>>, id: string) => {
  const updates = await device.query<{ data: string }>(
    "SELECT data FROM note_update WHERE document_id = ? AND created_by = ?",
    [id, TEST_USER.id],
  );
  return updates.length
    ? noteText(
        buildNoteDoc(
          null,
          updates.map((u) => u.data),
        ),
      )
    : null;
};

/** Databases opened without a screen, closed after each test. */
const bare = new Set<SyncDb>();
/** The device's database for a member with `role` and `fixtures`, installed as the app's, and no screen. */
const openBare = async (role: "owner" | "viewer", fixtures: Parameters<typeof flattenFixtures>[0]) => {
  const db = await openTestDatabase(TEST_USER.id);
  bare.add(db);
  await syncDown(
    db,
    flattenFixtures([
      fx.user({ id: TEST_USER.id, name: TEST_USER.name }),
      fx.group(),
      fx.recipient(),
      fx.member({ userId: TEST_USER.id, role }),
      fixtures,
    ]),
  );
  await installTestDatabase(db);
  return {
    db,
    query: <T,>(sql: string, params: unknown[] = []) => db.powersync.getAll<T>(sql, params),
    queued: () => queuedWrites(db),
  };
};

afterEach(async () => {
  clearRecentActions();
  if (bare.size === 0) return;
  await installTestDatabase(null);
  for (const db of bare) await db.powersync.close();
  bare.clear();
});

/** An error message is there; its words are the schema's. */
const SAYS = expect.stringMatching(/\S/) as unknown as string;

const sheetButton = (name: string) => page.getByRole("dialog").getByRole("button", { name, exact: true });
const addPhone = async () => userEvent.click(await found(() => formButton("Add a phone number")));
const openAdd = async () => {
  await userEvent.click(await found(ADD_PROVIDER));
  await waitUntil(() => !!FORM(), "the add sheet");
};

describe("adding a provider", () => {
  test("Add provider opens the sheet over the list (…/providers/new), as a person whose kind isn't set; only the name is required; Cancel closes onto the list, adding nothing; validation on the fields: name required, email and website shape, at most six phones (Add disabled at six; a seventh forced in is refused); focus on the first", async () => {
    const device = await open({ role: "caretaker" });
    await openAdd();
    expect(device.location()).toBe(`${PROVIDERS_URL}/new`);
    await expect.poll(kind).toBe("person");
    expect(requiredLabels(FORM())).toEqual(["Name"]);
    expect(saysOptional(FORM())).toBe(false);
    await expect.poll(() => field("name")?.getAttribute("aria-required")).toBe("true");
    await userEvent.click(sheetButton("Cancel"));
    await expect.poll(() => !FORM() && device.location()).toBe(PROVIDERS_URL);
    expect(listNames("Current contacts")).toEqual(CONTACT_NAMES);
    expect(await device.queued()).toEqual([]);

    // Validation on the fields: name required, email and website shape, at most six phones (Add disabled at six; a seventh forced in is refused); focus on the first.
    await openAdd();
    await openMore();
    await fill("email", "not-an-email");
    await fill("website", "not a site");
    const add = await found(() => formButton("Add a phone number"));
    // Read before any press: a bare-text button has a see-through border too, coloured on hover, and a disabled one loses its colour.
    expect(getComputedStyle(add).borderTopColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(add.querySelector("svg")).not.toBeNull();
    for (let i = 0; i < 5; i++) await addPhone();
    await expect.poll(() => FORM()?.querySelectorAll('[name="phoneNumber"]').length).toBe(6);
    expect(formButton("Add a phone number")?.disabled).toBe(true);
    expect(add.parentElement?.textContent).toContain("6");

    // A seventh row, as an old or tampered form would send it.
    const li = document.createElement("li");
    li.innerHTML = '<input name="phoneLabel" value="x"><input name="phoneNumber" value="555 0199">';
    FORM()!.querySelector("[data-phones]")!.append(li);
    for (const [i, input] of [
      ...FORM()!.querySelectorAll<HTMLInputElement>('[name="phoneNumber"]'),
    ].entries())
      input.value = `555 01${10 + i}`;

    await userEvent.click(submit());
    await waitUntil(() => !!FORM()?.querySelector('[aria-invalid="true"]'), "the errors");
    expect(fieldErrors()).toMatchObject({ name: SAYS, email: SAYS, website: SAYS, phones: SAYS });
    expect(SHEET()).not.toBeNull();
    await expect.poll(() => (document.activeElement as HTMLInputElement | null)?.name).toBe("name");
    expect(await storedNamed(device, "")).toBeUndefined();
    expect(await device.queued()).toEqual([]);
    await userEvent.click(sheetButton("Cancel"));
    await expect.poll(() => !FORM() && device.location()).toBe(PROVIDERS_URL);
  });

  test("a clinician with two phones and a practice: saving opens the new provider's page, written and queued whole; Back goes to the directory, where it is, not the form; Primary saves with the rest; a phone's label is a usual kind or any words; the specialty datalist follows the type, and any words save", async () => {
    // From Dr. Patel's page to the directory, so Back has somewhere to go.
    const device = await open({ url: providerUrl(PATEL.id) });
    await userEvent.click(page.getByRole("link", { name: "Contacts" }).first());
    await expect.poll(() => device.location()).toBe(PROVIDERS_URL);
    await waitUntil(() => listNames("Current contacts").length > 0);
    await openAdd();

    // The specialty input is linked to a datalist of its type's suggestions, which follow the type.
    const suggestions = () => {
      const id = field("specialty")?.getAttribute("list");
      const list = id ? document.getElementById(id) : null;
      if (!(list instanceof HTMLDataListElement)) return null;
      return [...list.options].map((o) => o.value);
    };
    await openMore();
    await chooseKind("aide");
    await expect.poll(suggestions).toEqual(specialtySuggestions("aide"));
    await chooseKind("clinician");
    // A phone's label is our combo box, open on focus with every usual kind; "cell" finds Mobile (B-3076).
    await addPhone();
    const label = await found(() => field<HTMLInputElement>("phoneLabel", 1));
    await userEvent.click(label);
    await expect.poll(offered).toEqual(PHONE_LABELS);
    await userEvent.type(label, "cell");
    await expect.poll(offered).toEqual(["Mobile"]);
    await userEvent.keyboard("{Escape}");

    await fill("name", "Dr. Nadia Brooks");
    // A value not in the list saves as typed (B-923).
    await fill("specialty", "Sleep medicine (pediatric)");
    expect(suggestions()).not.toContain("Sleep medicine (pediatric)");
    // A usual kind saves as itself whatever its case, other words as typed.
    await fill("phoneNumber", "(555) 010-7700");
    await fill("phoneLabel", "nurse line", 1);
    await fill("phoneNumber", "(555) 010-7701", 1);
    // Two places: one picked, one typed by name, which is saved with her.
    await userEvent.fill(await found(PLACES), "westside");
    await expect.poll(() => offered()[0]).toBe("Westside Family MedicinePrimary care");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await userEvent.fill(await found(PLACES), "Harbor Clinic");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect.poll(chosenPlaces).toEqual(["Westside Family Medicine", "Harbor Clinic (new)"]);
    await fill("email", "brooks@neuro.example");
    await fill("website", "neuro.example");
    await fill("address", "9 Elm Lane\nSpringfield");
    // Primary saves with the rest.
    await userEvent.click(await found(() => field("isPrimary")));
    await userEvent.click(submit());

    // The row is local at once, so its page opens offline.
    await expect.poll(() => storedNamed(device, "Dr. Nadia Brooks")).toBeDefined();
    const row = (await storedNamed(device, "Dr. Nadia Brooks"))!;
    await expect.poll(() => !SHEET() && device.location()).toBe(providerUrl(row.id));
    await expect
      .element(page.getByRole("heading", { level: 1, name: "Dr. Nadia Brooks" }))
      .toBeInTheDocument();
    expect(row).toMatchObject({
      type: "clinician",
      specialty: "Sleep medicine (pediatric)",
      email: "brooks@neuro.example",
      website: "neuro.example",
      address: "9 Elm Lane\nSpringfield",
      status: "current",
      is_primary: 1,
    });
    expect(JSON.parse(row.phones)).toEqual([
      { label: "", number: "(555) 010-7700" },
      { label: "Nurse line", number: "(555) 010-7701" },
    ]);
    const harbor = await storedNamed(device, "Harbor Clinic");
    expect(harbor?.type).toBe("place");
    expect(await placesOf(device, row.id)).toEqual([WESTSIDE.id, harbor?.id].sort());
    // One write, both providers before their links.
    const queued = await device.queued();
    expect(queued.map((w) => [w.op, w.type, w.type === "provider" ? w.id : w.data?.place_id])).toEqual([
      ["PUT", "provider", row.id],
      ["PUT", "provider", harbor?.id],
      ["PUT", "provider_place", WESTSIDE.id],
      ["PUT", "provider_place", harbor?.id],
    ]);

    // The page replaced the sheet's entry: Back is the directory, with no form.
    back();
    await expect.poll(() => device.location()).toBe(PROVIDERS_URL);
    await expect.poll(() => listNames("Current contacts")).toContain("Dr. Nadia Brooks");
    expect(FORM()).toBeNull();
  });

  test("?type=pharmacy starts the form as a pharmacy, its kind in view, with no places", async () => {
    await open({ url: `${PROVIDERS_URL}/new?type=pharmacy` });
    await expect.poll(kind).toBe("pharmacy");
    await expect.element(page.getByRole("combobox", { name: "Kind" })).toBeVisible();
    expect(PLACES()).toBeNull();
  });

  test("what's typed behind More details saves once it's closed; a refused website opens it and takes focus; switching side keeps the name, phone and address, and clears the kind", async () => {
    const device = await open({ url: `${PROVIDERS_URL}/new?tab=places` });
    await expect.poll(kind).toBe("place");
    const toggle = page.getByRole("button", { name: "More details" });
    const website = () => page.getByRole("textbox", { name: "Website" });
    await expect.element(website()).not.toBeInTheDocument();
    await fill("name", "Harbor Lab");
    await fill("phoneNumber", "(555) 010-5000");
    await userEvent.click(toggle);
    await chooseKind("lab");
    await expect.poll(PLACES).not.toBeNull();
    await fill("address", "88 River Rd");
    await fill("hours", "Mon to Fri, 8 to 5");
    await fill("website", "not a site");

    await userEvent.click(page.getByRole("radio", { name: "Person", exact: true }));
    await expect.poll(kind).toBe("person");
    expect(field("hours")).toBeNull();
    expect([field("name")?.value, field("phoneNumber")?.value, field("address")?.value]).toEqual([
      "Harbor Lab",
      "(555) 010-5000",
      "88 River Rd",
    ]);
    await userEvent.click(page.getByRole("radio", { name: "Place", exact: true }));
    await expect.poll(kind).toBe("place");
    await fill("hours", "Mon to Fri, 8 to 5");

    await userEvent.click(toggle);
    await expect.element(website()).not.toBeInTheDocument();
    await userEvent.click(submit());
    await expect.element(website()).toHaveFocus();
    expect(await device.queued()).toEqual([]);
    await fill("website", "harborlab.example");
    await userEvent.click(toggle);
    await userEvent.click(submit());
    await expect.poll(() => storedNamed(device, "Harbor Lab")).toBeDefined();
    expect(await storedNamed(device, "Harbor Lab")).toMatchObject({
      type: "place",
      address: "88 River Rd",
      hours: "Mon to Fri, 8 to 5",
      website: "harborlab.example",
      phones: JSON.stringify([{ label: "", number: "(555) 010-5000" }]),
    });
  });
});

describe("editing a provider", () => {
  test("a person saved by name alone opens as Not set, in words", async () => {
    const DEE = fx.provider({ name: "Dee Marsh", type: "person" });
    await open({ url: `${PROVIDERS_URL}/${DEE.id}/edit`, fixtures: [directory(), DEE] });
    await expect
      .poll(() => field<HTMLSelectElement>("type")?.selectedOptions[0]?.text)
      .toBe(providerParts.text.form.kindNotSet);
    // A person stays a person: no choice of side, and only people's kinds.
    expect(FORM()?.querySelector("[role=radiogroup]")).toBeNull();
    expect([...(field<HTMLSelectElement>("type")?.options ?? [])].map((o) => o.value)).not.toContain(
      "practice",
    );
  });

  const BROOKS_PHONES = [
    { label: "Office", number: "(555) 010-7700" },
    { label: "After hours", number: "(555) 010-7701" },
  ];
  const BROOKS = fx.provider({
    name: "Dr. Nadia Brooks",
    specialty: "Neurology",
    placeIds: [WESTSIDE.id],
    phones: BROOKS_PHONES,
    address: "9 Elm Lane\nSpringfield",
  });

  test("a deep link to …/:id/edit opens the sheet filled in; ticking Past unticks Primary (a past provider is never primary, B-2510): it saves past, not primary, under Past providers", async () => {
    const device = await open({ url: `${PROVIDERS_URL}/${BROOKS.id}/edit`, fixtures: [directory(), BROOKS] });
    await waitUntil(() => !!FORM(), "the edit sheet");
    expect(document.querySelector<HTMLElement>("[role=dialog] :is(h2, h3)")?.textContent).toContain(
      "Dr. Nadia Brooks",
    );
    expect(field("name")?.value).toBe("Dr. Nadia Brooks");
    expect(
      [...(FORM()?.querySelectorAll<HTMLInputElement>('[name="phoneNumber"]') ?? [])].map((i) => i.value),
    ).toEqual(["(555) 010-7700", "(555) 010-7701"]);
    expect(chosenPlaces()).toEqual(["Westside Family Medicine"]);
    expect(field<HTMLTextAreaElement>("address")?.value).toBe("9 Elm Lane\nSpringfield");

    await userEvent.click(await found(() => field("isPrimary")));
    expect(field("isPrimary")?.checked).toBe(true);
    await userEvent.click(await found(() => field("past")));
    expect(field("isPrimary")?.checked).toBe(false);
    await userEvent.click(submit());
    // A deep link closes onto the list.
    await expect.poll(() => !SHEET() && device.location()).toBe(PROVIDERS_URL);
    await expect.poll(async () => (await stored(device, BROOKS.id))?.status).toBe("past");
    expect((await stored(device, BROOKS.id))?.is_primary).toBe(0);
    await expect.poll(() => listNames("Past")).toContain("Dr. Nadia Brooks");
    expect(listNames("Current contacts")).not.toContain("Dr. Nadia Brooks");
  });

  test("a stored usual label, an own one and a blank one open as they are, and saving keeps all three", async () => {
    const phones = [
      { label: "Billing", number: "(555) 010-7800" },
      { label: "Fax", number: "(555) 010-7801" },
      { label: "", number: "(555) 010-7802" },
    ];
    const ORTIZ = fx.provider({ name: "Dr. Lena Ortiz", phones });
    const device = await open({ url: `${PROVIDERS_URL}/${ORTIZ.id}/edit`, fixtures: [directory(), ORTIZ] });
    await waitUntil(() => !!FORM(), "the edit sheet");
    const labels = [...FORM()!.querySelectorAll<HTMLInputElement>('[name="phoneLabel"]')];
    expect(labels.map((l) => l.value)).toEqual(["Billing", "Fax", ""]);

    await fill("specialty", "Billing office");
    await userEvent.click(submit());
    await expect.poll(async () => (await stored(device, ORTIZ.id))?.specialty).toBe("Billing office");
    const saved = await stored(device, ORTIZ.id);
    expect(JSON.parse(saved?.phones ?? "null")).toEqual(phones);
  });

  test("two places, then one, then none: each save writes only what changed, and Undo puts the places back", async () => {
    const device = await open({ fixtures: [directory(), BROOKS] });
    const save = async (placeIds: string[]) =>
      expect((await updateProvider(device.db, BROOKS.id, { placeIds })).ok).toBe(true);
    const links = async () => (await device.queued()).map((w) => [w.op, w.type, w.data?.place_id ?? w.id]);
    await save([WESTSIDE.id, MERCY.id]);
    expect(await placesOf(device, BROOKS.id)).toEqual([WESTSIDE.id, MERCY.id].sort());
    expect(await links()).toEqual([["PUT", "provider_place", MERCY.id]]);
    await save([MERCY.id]);
    expect(await placesOf(device, BROOKS.id)).toEqual([MERCY.id]);
    await save([]);
    expect(await placesOf(device, BROOKS.id)).toEqual([]);
    expect((await links()).slice(1)).toEqual([
      ["DELETE", "provider_place", providerPlaceId(BROOKS.id, WESTSIDE.id)],
      ["DELETE", "provider_place", providerPlaceId(BROOKS.id, MERCY.id)],
    ]);
  });

  test("a place turned into a person can't work at itself: a save refuses it", async () => {
    const device = await openBare("owner", directory());
    const self = await updateProvider(device.db, MERCY.id, { type: "clinician", placeIds: [MERCY.id] });
    expect(self).toMatchObject({ ok: false, issues: [{ path: "placeIds" }] });
    expect(await device.queued()).toEqual([]);
  });

  test("a place linked elsewhere while the sheet is open is kept by a save that changes something else", async () => {
    const device = await open({ url: `${PROVIDERS_URL}/${BROOKS.id}/edit`, fixtures: [directory(), BROOKS] });
    await waitUntil(() => !!FORM(), "the edit sheet");
    await device.sync([providerPlace(BROOKS.id, MERCY.id)]);
    await fill("specialty", "Epilepsy");
    await userEvent.click(submit());
    await expect.poll(async () => (await stored(device, BROOKS.id))?.specialty).toBe("Epilepsy");
    expect(await placesOf(device, BROOKS.id)).toEqual([WESTSIDE.id, MERCY.id].sort());
  });

  test("taking a place off in the sheet saves, and its Undo puts it back", async () => {
    const device = await open({ url: `${PROVIDERS_URL}/${BROOKS.id}/edit`, fixtures: [directory(), BROOKS] });
    await waitUntil(() => !!FORM(), "the edit sheet");
    await userEvent.click(page.getByRole("button", { name: "Remove Westside Family Medicine" }));
    await userEvent.click(submit());
    await expect.poll(() => placesOf(device, BROOKS.id)).toEqual([]);
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(() => placesOf(device, BROOKS.id)).toEqual([WESTSIDE.id]);
  });

  const BROOKS_NOTES = fx.document({
    ownerId: BROOKS.id,
    subject: "provider",
    text: "Bring the seizure diary to every visit.",
  });

  test("Delete goes at once: no dialog, the sheet closes, it leaves the list scrubbed here; the toast's Undo brings it back with its phones and notes", async () => {
    const device = await open({
      url: `${PROVIDERS_URL}/${BROOKS.id}/edit`,
      fixtures: [directory(), BROOKS, BROOKS_NOTES],
    });
    await waitUntil(() => !!FORM());
    await userEvent.click(await found(() => formButton("Delete contact")));
    await expect.poll(() => !SHEET() && device.location()).toBe(PROVIDERS_URL);
    expect(document.querySelector("dialog[open]")).toBeNull();
    await expect.poll(async () => (await stored(device, BROOKS.id))?.deleted_at).not.toBeNull();
    // Scrubbed here as the server scrubs it.
    expect(await stored(device, BROOKS.id)).toMatchObject({ name: "", phones: "[]" });
    await expect.poll(() => listNames("Current contacts")).not.toContain("Dr. Nadia Brooks");
    expect(await device.queued()).toEqual([
      expect.objectContaining({ op: "PATCH", type: "provider", id: BROOKS.id }),
    ]);
    expect((await found(() => TOAST(BROOKS.id))).textContent).toContain(
      textOf(providersText)("sheets.deleted", { name: "Dr. Nadia Brooks" }),
    );

    await userEvent.click(await found(() => undoButton(BROOKS.id)));
    await expect.poll(() => listNames("Current contacts")).toContain("Dr. Nadia Brooks");
    const back = await stored(device, BROOKS.id);
    expect(back).toMatchObject({ name: "Dr. Nadia Brooks", deleted_at: null });
    expect(await placesOf(device, BROOKS.id)).toEqual([WESTSIDE.id]);
    expect(JSON.parse(back?.phones ?? "null")).toEqual(BROOKS_PHONES);
    expect(await writtenText(device, BROOKS.id)).toBe("Bring the seizure diary to every visit.");
    // The restore uploads its words, then the notes' update.
    const queued = await device.queued();
    const restore = queued.findIndex(
      (w) => w.id === BROOKS.id && w.op === "PATCH" && w.data?.deleted_at === null,
    );
    expect(restore).toBeGreaterThan(-1);
    expect(queued[restore]?.data?.name).toBe("Dr. Nadia Brooks");
    const update = queued.findIndex((w) => w.type === "note_update" && w.data?.document_id === BROOKS.id);
    expect(update).toBeGreaterThan(restore);
    await expect.poll(() => TOAST(BROOKS.id)).toBeNull();
  });

  test("a practice a live clinician names: Delete is refused in the sheet, nothing deleted and no Undo; once the clinician moves, it deletes", async () => {
    const PRACTICE = fx.provider({ type: "practice", name: "Lakeview Clinic", specialty: null });
    const LINKED = fx.provider({ name: "Dr. Ivo Lang", placeIds: [PRACTICE.id] });
    const device = await open({
      url: `${PROVIDERS_URL}/${PRACTICE.id}/edit`,
      fixtures: [directory(), PRACTICE, LINKED],
    });
    const refused = await removeProvider(device.db, PRACTICE.id);
    expect(refused).toEqual(placeHasPeopleRefusal(1));

    await waitUntil(() => !!FORM());
    await userEvent.click(await found(() => formButton("Delete contact")));
    await expect.poll(() => REFUSAL()?.textContent).toBe(placeHasPeopleRefusal(1)?.error);
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(FORM()).not.toBeNull();
    expect((await stored(device, PRACTICE.id))?.deleted_at).toBeNull();
    expect(TOAST(PRACTICE.id)).toBeNull();
    expect(await device.queued()).toEqual([]);

    expect((await updateProvider(device.db, LINKED.id, { placeIds: [] })).ok).toBe(true);
    await device.settle();
    await userEvent.click(await found(() => formButton("Delete contact")));
    await expect.poll(async () => (await stored(device, PRACTICE.id))?.deleted_at).not.toBeNull();
    await expect.poll(() => !SHEET() && device.location()).toBe(PROVIDERS_URL);
  });
});

describe("the form on one page", () => {
  const KIM = fx.provider({
    name: "Dr. Mina Kim",
    specialty: "Dermatology",
    phones: [{ label: "Office", number: "(555) 010-8800" }],
    email: "kim@skin.example",
  });
  const openKim = async () => {
    const device = await open({ url: `${PROVIDERS_URL}/${KIM.id}/edit`, fixtures: [directory(), KIM] });
    await waitUntil(() => !!FORM(), "the edit sheet");
    return device;
  };

  /** The fields Tab reaches, in order, from the name to the Delete button. */
  const tabOrder = async () => {
    (await found(() => field("name"))).focus();
    const last = await found(() => formButton("Delete contact"));
    const seen: string[] = [];
    for (let i = 0; i < 30 && document.activeElement !== last; i++) {
      const name = document.activeElement?.getAttribute("name");
      if (name) seen.push(name);
      await userEvent.tab();
    }
    return seen;
  };

  test("a change to Past alone makes the discard prompt ask; Tab moves through every field in order, ending with Primary and Past; Delete isn't beside Save and comes after Tags (B-3095); a refused email saves nothing and takes focus", async () => {
    const device = await openKim();
    await userEvent.click(await found(() => field("past")));
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("heading", { name: "Discard changes?" })).toBeVisible();
    expect(device.location()).toBe(`${PROVIDERS_URL}/${KIM.id}/edit`);
    // Cancelled, and Past unticked again, for the rest.
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    await userEvent.click(await found(() => field("past")));
    expect(await tabOrder()).toEqual([
      "name",
      "type",
      "specialty",
      "phoneLabel",
      "phoneNumber",
      "email",
      "address",
      "website",
      "isPrimary",
      "past",
    ]);
    const remove = formButton("Delete contact")!;
    expect(document.activeElement).toBe(remove);
    expect(submit().element().parentElement?.contains(remove)).toBe(false);
    const tags = document.querySelector("[role=dialog] [data-provider-edit-tags]")!;
    expect(tags.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await fill("email", "not-an-email");
    await userEvent.click(submit());
    await expect.poll(() => (document.activeElement as HTMLInputElement | null)?.name).toBe("email");
    expect(fieldErrors()).toEqual({ email: SAYS });
    expect((await stored(device, KIM.id))?.email).toBe("kim@skin.example");
    expect(await device.queued()).toEqual([]);
  });
});

describe("the device module's refusals", () => {
  test("local writes refuse a symptom link and a practice at a place of its own; linking a pair twice writes one row", async () => {
    const SYMPTOM = fx.symptom({ name: "Dizziness" });
    const device = await openBare("owner", [directory(), SYMPTOM]);
    expect((await linkProvider(device.db, SYMPTOM.id, CORNERSTONE.id)).ok).toBe(false);
    const bad = await createProvider(device.db, GROUP, {
      type: "practice",
      name: "Second clinic",
      placeIds: [CORNERSTONE.id],
    });
    expect(bad.ok).toBe(false);

    expect((await linkProvider(device.db, PICKUP.id, WESTSIDE.id)).ok).toBe(true);
    expect((await linkProvider(device.db, PICKUP.id, WESTSIDE.id)).ok).toBe(true);
    const links = await device.query(
      "SELECT id FROM timeline_entry_provider WHERE entry_id = ? AND provider_id = ?",
      [PICKUP.id, WESTSIDE.id],
    );
    expect(links.length).toBe(1);
    expect((await device.queued()).length).toBe(1);
  });

  test("an emergency contact can't become a place, and nothing is queued; one without a phone isn't on the list", async () => {
    const phones = [{ label: "Mobile", number: "(555) 010-7301" }];
    const listed = fx.provider({ type: "friend", name: "Rosa Lind", phones, emergencyRank: 1 });
    const silent = fx.provider({ type: "friend", name: "Gus Lind", phones: [], emergencyRank: 2 });
    // The form offers a person no place's kind: this is the write's own guard.
    const device = await openBare("owner", [directory(), listed, silent]);
    expect(await updateProvider(device.db, listed.id, { type: "practice" })).toMatchObject({
      ok: false,
      error: ON_EMERGENCY_LIST_MESSAGE,
    });
    expect(await device.queued()).toEqual([]);
    expect(await updateProvider(device.db, silent.id, { type: "practice" })).toMatchObject({ ok: true });
  });

  test("a viewer's device refuses to add, edit, delete, link or create-and-link, and queues nothing", async () => {
    const device = await openBare("viewer", directory());
    expect((await createProvider(device.db, GROUP, { type: "other", name: "Neighbor" })).ok).toBe(false);
    expect((await updateProvider(device.db, PATEL.id, { specialty: "Heart" })).ok).toBe(false);
    expect((await removeProvider(device.db, PATEL.id)).ok).toBe(false);
    expect((await linkProvider(device.db, PICKUP.id, WESTSIDE.id)).ok).toBe(false);
    expect(
      (await createAndLinkProvider(device.db, PICKUP.id, { type: "clinician", name: "Dr. New" })).ok,
    ).toBe(false);
    expect(await device.queued()).toEqual([]);
  });
});
