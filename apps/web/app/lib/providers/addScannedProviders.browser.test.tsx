import type { ScannedContact } from "@caretook/data/domain";
import type { ProviderRow } from "./providers.sync";

import { providerUndoAddManyMetadata } from "@caretook/data/domain";
import { providerPlaceId } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { openDevice } from "../../../test/device";
import { directory, GROUP, MERCY } from "../../routes/app/groups/providers/providerWorld";
import { forbidden, readRows } from "../timeline/timeline.sync";
import { addScannedProviders, providersQuery, removeProviders, toProviders } from "./providers.sync";
import { planScannedContacts } from "./scannedContacts";

// A scanned page's contacts on the test device: every row and link or none, in
// one local transaction with each place before its people, and an Undo that
// takes back what the scan added and nothing else.

const device = (role: "caretaker" | "viewer" = "caretaker") => openDevice({ fixtures: directory(), role });
type Db = Awaited<ReturnType<typeof device>>["db"];
const live = async (db: Db) => toProviders(await readRows<ProviderRow>(db, providersQuery(GROUP)));
const contact = (name: string, more: Partial<ScannedContact> = {}): ScannedContact => ({
  kind: "clinician",
  name,
  specialty: null,
  phone: null,
  phoneLabel: null,
  phone2: null,
  phone2Label: null,
  email: null,
  address: null,
  placeName: null,
  ...more,
});
const PAGE = [
  contact("Dev Okafor, NP", {
    specialty: "Cardiology",
    phone: "555-555-0142",
    placeName: "Mercy General Hospital",
  }),
  contact("Ines Sample, DO", { placeName: "Cedar Example Clinic" }),
  contact("Robin Placeholder, PA-C", { placeName: "Cedar Example Clinic" }),
];
const planFor = async (db: Db, chosen: readonly ScannedContact[]) =>
  planScannedContacts(chosen, await live(db));

describe("addScannedProviders", () => {
  test("adds the contacts and one shared place in one transaction, places first and links last", async () => {
    const { db, queued } = await device();
    const before = (await live(db)).map((one) => one.name);
    const planned = await planFor(db, PAGE);
    const result = await addScannedProviders(db, GROUP, planned);
    if (!result.ok) throw new Error(result.error);
    const now = await live(db);
    expect(
      now
        .map((one) => one.name)
        .filter((name) => !before.includes(name))
        .sort(),
    ).toEqual(["Cedar Example Clinic", "Dev Okafor, NP", "Ines Sample, DO", "Robin Placeholder, PA-C"]);
    const cedar = now.find((one) => one.name === "Cedar Example Clinic")!;
    const at = (name: string) => now.find((one) => one.name === name)?.placeIds;
    expect(at("Dev Okafor, NP")).toEqual([MERCY.id]);
    expect(at("Ines Sample, DO")).toEqual([cedar.id]);
    expect(at("Robin Placeholder, PA-C")).toEqual([cedar.id]);

    // One local transaction, in the order the upload keeps: the place, its people, then who works where.
    const ops = await queued();
    const txs = await db.powersync.getAll<{ tx_id: number }>("SELECT DISTINCT tx_id FROM ps_crud");
    expect(txs).toHaveLength(1);
    expect(ops.map((one) => one.type)).toEqual([
      "provider",
      "provider",
      "provider",
      "provider",
      "provider_place",
      "provider_place",
      "provider_place",
    ]);
    expect(ops[0]?.id).toBe(cedar.id);
  });

  test("adds none when one row is refused, and says which", async () => {
    const { db, queued } = await device();
    const before = (await live(db)).length;
    const plan = await planFor(db, [
      PAGE[0]!,
      contact("Dr. Lark", { phone: "call the front desk" }),
      PAGE[1]!,
    ]);
    expect(await addScannedProviders(db, GROUP, plan)).toMatchObject({ ok: false, row: 1 });
    expect((await live(db)).length).toBe(before);
    expect(await queued()).toEqual([]);
  });

  test("refuses a viewer's", async () => {
    const { db, queued } = await device("viewer");
    expect((await addScannedProviders(db, GROUP, await planFor(db, PAGE))).ok).toBe(false);
    expect(await queued()).toEqual([]);
  });
});

describe("removeProviders", () => {
  test("takes back every contact and the place made for them, and leaves the place that was here", async () => {
    const { db, queued } = await device();
    const before = (await live(db)).map((one) => one.id).sort();
    const plan = await planFor(db, PAGE);
    const result = await addScannedProviders(db, GROUP, plan);
    if (!result.ok) throw new Error(result.error);
    expect((await removeProviders(db, result)).ok).toBe(true);
    // Each person's delete names the place they came with: the server takes any other for a use since.
    const flags = (await queued()).filter((op) => op.type === "provider" && op.data?.deleted_at);
    for (const { providerId, placeId } of plan.links)
      expect(flags.find((op) => op.id === providerId)?.metadata).toBe(
        providerUndoAddManyMetadata(providerPlaceId(providerId, placeId)),
      );
    expect((await live(db)).map((one) => one.id).sort()).toEqual(before);
  });

  test("leaves a contact another caregiver has edited since, and the place they are at, and says so", async () => {
    const { db } = await device();
    const before = (await live(db)).map((one) => one.id);
    const result = await addScannedProviders(db, GROUP, await planFor(db, PAGE));
    if (!result.ok) throw new Error(result.error);
    const ines = (await live(db)).find((one) => one.name === "Ines Sample, DO")!;
    // What a sync brings in between the add and the Undo.
    await db.powersync.execute(
      "UPDATE provider SET specialty = 'Neurology', updated_at = '2026-12-01T10:00:00.000000Z' WHERE id = ?",
      [ines.id],
    );
    expect((await removeProviders(db, result)).ok).toBe(false);
    const left = (await live(db)).filter((one) => !before.includes(one.id)).map((one) => one.name);
    expect(left.sort()).toEqual(["Cedar Example Clinic", "Ines Sample, DO"]);
  });

  test("says a member who may no longer write lacks permission, not that the contacts were used", async () => {
    const { db } = await device();
    const result = await addScannedProviders(db, GROUP, await planFor(db, PAGE));
    if (!result.ok) throw new Error(result.error);
    const count = (await live(db)).length;
    await db.powersync.execute("UPDATE care_group_member SET role = 'viewer' WHERE user_id = ?", [db.userId]);
    expect(await removeProviders(db, result)).toBe(forbidden);
    expect(await live(db)).toHaveLength(count);
  });
});
