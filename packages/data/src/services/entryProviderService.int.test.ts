import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { withTransaction } from "../db";
import { entryProviderId } from "../db/schema";
import { entryProviderService, providerService, timelineEntryService } from ".";

// A device's upload is one transaction, so links it carries together were
// stamped with the same now(); they must still read back in the order linked.

describe("entryProviderService: link order", () => {
  it("keeps links written in one transaction in the order they were linked", async () => {
    const { u, group } = await createWorld();
    const ctx = u.caretaker.ctx;
    const entry = ok(
      await timelineEntryService.create(ctx, {
        groupId: group.id,
        kind: "event",
        title: "Clinic visit",
        occurredAt: "2026-11-17T12:00:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    );
    if (!entry) throw new Error("entry not readable");
    const providers = [];
    for (const name of ["Dr. One", "Dr. Two", "Dr. Three", "Dr. Four"]) {
      const provider = ok(await providerService.create(ctx, { groupId: group.id, type: "clinician", name }));
      if (!provider) throw new Error("provider not readable");
      providers.push(provider.id);
    }
    // Linked in descending link-id order, so a tie broken by id reads back reversed.
    const linked = providers
      .map((providerId) => ({ providerId, id: entryProviderId(entry.id, providerId) }))
      .sort((a, b) => b.id.localeCompare(a.id))
      .map((p) => p.providerId);

    ok(
      await withTransaction(async (tx) => {
        for (const providerId of linked) {
          const res = ok(
            await entryProviderService.link(
              { ...ctx, tx },
              { groupId: group.id, entryId: entry.id, providerId },
            ),
          );
          if (!res) throw new Error("link not readable");
        }
        return null;
      }),
    );

    const links = ok(await entryProviderService.listForEntry(u.viewer.ctx, entry.id));
    expect(links.data.map((link) => link.providerId)).toEqual(linked);
  });

  it("keeps a series' links, written in one INSERT, in providerIds' order on every visit", async () => {
    const { u, group } = await createWorld();
    const ctx = u.caretaker.ctx;
    const entryIds = [];
    for (let day = 1; day <= 8; day++) {
      const entry = ok(
        await timelineEntryService.create(ctx, {
          groupId: group.id,
          kind: "event",
          title: "Weekly visit",
          occurredAt: `2026-11-${String(day).padStart(2, "0")}T12:00:00.000Z`,
          timeZone: "America/Los_Angeles",
        }),
      );
      if (!entry) throw new Error("entry not readable");
      entryIds.push(entry.id);
    }
    const providerIds = [];
    for (const name of ["Dr. One", "Dr. Two", "Dr. Three", "Dr. Four", "Dr. Five"]) {
      const provider = ok(await providerService.create(ctx, { groupId: group.id, type: "clinician", name }));
      if (!provider) throw new Error("provider not readable");
      providerIds.push(provider.id);
    }

    ok(await entryProviderService.linkMany(ctx, { groupId: group.id, entryIds, providerIds }));

    for (const entryId of entryIds) {
      const links = ok(await entryProviderService.listForEntry(u.viewer.ctx, entryId));
      expect(links.data.map((link) => link.providerId)).toEqual(providerIds);
    }
  });
});
