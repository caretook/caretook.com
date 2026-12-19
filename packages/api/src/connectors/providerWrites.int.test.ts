import { careGroupService, providerService } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import {
  callTool,
  connectAssistant,
  enablePasswordSignIn,
  mcpHandler,
  mcpPost,
  textOf,
  TEST_ORIGIN,
  toolRequest,
} from "./testing";

// update_provider and remove_provider through /mcp with tokens from the real
// OAuth dance: edits read back through list_providers, an "other" contact's
// answer without phones or address, a soft delete leaving the directory, and
// the grant's and the group's limits. All data is fictional.

const handler = mcpHandler();
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });

type Listed = { id: string; name: string; phones: { number: string }[]; address: string | null };

const world = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  for (const who of [owner, caretaker]) await enablePasswordSignIn(who.user.id);
  const { group } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
  // The caretaker's other group: its provider is never this connection's to change.
  const { group: other } = await createGroup(caretaker);
  ok(await careGroupService.update(owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }));
  const add = (groupId: string, data: { type: "clinician" | "practice" | "other"; name: string }) =>
    providerService.create(owner.ctx, { groupId, ...data }).then((p) => ok(p)!);
  const clinician = await add(group.id, { type: "clinician", name: "Dr. Example Fern" });
  const aide = await add(group.id, { type: "other", name: "Sam Sample" });
  const elsewhere = ok(
    await providerService.create(caretaker.ctx, {
      groupId: other.id,
      type: "clinician",
      name: "Dr. Elsewhere",
    }),
  )!;
  const connect = async (scope: "read" | "readWrite" = "readWrite") =>
    (await connectAssistant({ email: caretaker.user.email, groupId: group.id, scope })).tokens.access_token;
  return { owner, caretaker, group, clinician, aide, elsewhere, connect };
};

const listed = async (token: string) =>
  (await callTool(handler, token, "list_providers")).structuredContent.providers as Listed[];

describe("a past provider", () => {
  const statusOf = async (token: string, id: unknown) => {
    const all = (await callTool(handler, token, "list_providers", { includePast: true })).structuredContent
      .providers as { id: string; status: string; primary: boolean }[];
    return all.find((p) => p.id === id);
  };

  it("is added as past, else current, and an add never changes one already there", async () => {
    const w = await world();
    const token = await w.connect();
    const past = await callTool(handler, token, "add_provider", { name: "Dr. Gone Sample", status: "past" });
    expect(textOf(past)).toContain("past provider");
    expect((await statusOf(token, past.structuredContent.providerId))?.status).toBe("past");
    expect((await listed(token)).map((p) => p.id)).not.toContain(past.structuredContent.providerId);

    const plain = await callTool(handler, token, "add_provider", { name: "Dr. Here Sample" });
    expect((await statusOf(token, plain.structuredContent.providerId))?.status).toBe("current");

    const again = await callTool(handler, token, "add_provider", {
      name: "Dr. Example Fern",
      status: "past",
    });
    expect(again.structuredContent).toMatchObject({ providerId: w.clinician.id, alreadyThere: true });
    expect((await statusOf(token, w.clinician.id))?.status).toBe("current");
  });

  it("is marked past, losing primary, and current again", async () => {
    const w = await world();
    ok(await providerService.update(w.owner.ctx, w.clinician.id, { isPrimary: true }));
    const token = await w.connect();
    for (const status of ["past", "current"] as const) {
      const updated = await callTool(handler, token, "update_provider", {
        providerId: w.clinician.id,
        status,
      });
      expect(updated.structuredContent).toMatchObject({ changed: ["status"] });
      expect(await statusOf(token, w.clinician.id)).toMatchObject({ status, primary: false });
    }
  });

  it("comes in through an import", async () => {
    const w = await world();
    const token = await w.connect();
    const imported = await callTool(handler, token, "import_records", {
      records: [{ kind: "provider", externalId: "log-1", name: "Dr. Imported Sample", status: "past" }],
    });
    expect(imported.isError).toBeFalsy();
    const all = (await callTool(handler, token, "list_providers", { includePast: true })).structuredContent
      .providers as { name: string; status: string }[];
    expect(all.find((p) => p.name === "Dr. Imported Sample")?.status).toBe("past");
  });
});

describe("update_provider and remove_provider", () => {
  it("updates a clinician's name and phone, and list_providers reads them back", async () => {
    const w = await world();
    const token = await w.connect();
    const updated = await callTool(handler, token, "update_provider", {
      providerId: w.clinician.id,
      name: "Dr. Example Fernwood",
      phones: [{ number: "555-0177", label: "Office" }],
    });
    expect(updated.isError).toBeFalsy();
    expect(updated.structuredContent).toMatchObject({ changed: ["name", "phones"] });
    expect(textOf(updated)).toContain("555-0177");
    expect(textOf(updated)).toContain(`${TEST_ORIGIN}/app/groups/${w.group.id}/providers/${w.clinician.id}`);

    expect((await listed(token)).find((p) => p.id === w.clinician.id)).toMatchObject({
      name: "Dr. Example Fernwood",
      phones: [{ number: "555-0177", label: "Office" }],
    });
  });

  it("answers an other contact's update without the phone or address it saved", async () => {
    const w = await world();
    const token = await w.connect();
    const updated = await callTool(handler, token, "update_provider", {
      providerId: w.aide.id,
      specialty: "Home health aide",
      phones: [{ number: "555-0199" }],
      address: "12 Example Lane",
    });
    expect(updated.isError).toBeFalsy();
    expect(textOf(updated)).not.toMatch(/555-0199|Example Lane/);
    expect(updated.structuredContent).toMatchObject({ provider: { phones: [], address: null } });
    expect(JSON.stringify(updated.structuredContent)).not.toMatch(/555-0199|Example Lane/);

    const stored = ok(await providerService.getById(w.owner.ctx, w.aide.id))!;
    expect(stored).toMatchObject({ specialty: "Home health aide", address: "12 Example Lane" });
  });

  it("removes a provider: gone from list_providers, kept as a soft delete", async () => {
    const w = await world();
    const token = await w.connect();
    const removed = await callTool(handler, token, "remove_provider", { providerId: w.clinician.id });
    expect(removed.isError).toBeFalsy();
    expect(textOf(removed)).toContain(`${TEST_ORIGIN}/app/groups/${w.group.id}/providers`);

    expect((await listed(token)).map((p) => p.id)).not.toContain(w.clinician.id);
    const kept = ok(await providerService.getById(w.owner.ctx, w.clinician.id, { includeDeleted: true }));
    expect(kept?.deletedAt).toBeTruthy();

    const again = await callTool(handler, token, "update_provider", {
      providerId: w.clinician.id,
      name: "Back",
    });
    expect(again.structuredContent).toMatchObject({ error: { code: "providerService:notFound" } });
  });

  it("refuses another group's provider, even one the member may change in the app", async () => {
    const w = await world();
    const token = await w.connect();
    for (const [tool, args] of [
      ["update_provider", { providerId: w.elsewhere.id, name: "Dr. Moved" }],
      ["remove_provider", { providerId: w.elsewhere.id }],
    ] as const) {
      const refused = await callTool(handler, token, tool, args);
      expect(refused.isError).toBe(true);
      expect(refused.structuredContent).toMatchObject({ error: { code: "providerService:notFound" } });
    }
    expect(ok(await providerService.getById(w.caretaker.ctx, w.elsewhere.id))).toMatchObject({
      name: "Dr. Elsewhere",
      deletedAt: null,
    });
  });

  it("isn't for a read grant", async () => {
    const w = await world();
    const reader = await w.connect("read");
    for (const [tool, args] of [
      ["update_provider", { providerId: w.clinician.id, name: "Dr. No Scope" }],
      ["remove_provider", { providerId: w.clinician.id }],
    ] as const) {
      const refused = await mcpPost(handler, reader, toolRequest(tool, args));
      expect(refused.status).toBe(403);
      expect(refused.headers.get("www-authenticate")).toContain("insufficient_scope");
    }
    expect(ok(await providerService.getById(w.owner.ctx, w.clinician.id))).toMatchObject({
      name: "Dr. Example Fern",
    });
  });
});
