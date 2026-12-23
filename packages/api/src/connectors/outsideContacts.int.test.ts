import { careGroupService, emergencyListService, providerService, todoService } from "@caretook/data";
import { beforeAll, describe, expect, it } from "vitest";
// The app's own builders (pure, no React): the link must be the path the app routes.
import { appUrls } from "../../../../apps/web/app/lib/app-shell/appUrls";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import {
  callTool,
  connectAssistant,
  enablePasswordSignIn,
  mcpHandler,
  textOf,
  TEST_ORIGIN,
  withoutIds,
} from "./testing";

// The outside contact tools through /mcp with tokens from the real OAuth
// dance: an owner's assistant adds, changes and removes contacts, reads see
// whether a phone is on file and never the phone, and the service's rules
// (owners and admins write, every member reads) decide. All data is fictional.

const handler = mcpHandler();
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });

type Contact = {
  id: string;
  name: string;
  relationship: string | null;
  emergencyRank: number | null;
  hasPhone: boolean;
};

type User = Awaited<ReturnType<typeof createUser>>;

// The caretaker and viewer are made and given a password once (each a scrypt
// hash, the slow part under load). Each test has its own owner (an owner
// starts only a few groups) and its own group, so no test sees another's
// contacts.
let members: { caretaker: User; viewer: User };
beforeAll(async () => {
  const [caretaker, viewer] = await Promise.all([createUser("caretaker"), createUser("viewer")]);
  await Promise.all([caretaker, viewer].map((who) => enablePasswordSignIn(who.user.id)));
  members = { caretaker, viewer };
});

const world = async () => {
  const { caretaker, viewer } = members;
  const owner = await createUser("owner");
  await enablePasswordSignIn(owner.user.id);
  const { group } = await createGroup(owner, [
    { user: caretaker.user, role: "caretaker" },
    { user: viewer.user, role: "viewer" },
  ]);
  ok(await careGroupService.update(owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }));
  const connect = async (who: User, scope: "read" | "readWrite" = "readWrite") =>
    (await connectAssistant({ email: who.user.email, groupId: group.id, scope })).tokens.access_token;
  const people = async () => ok(await providerService.list(owner.ctx, { groupId: group.id })).data;
  return { owner, caretaker, viewer, group, connect, people };
};

const listed = async (token: string) => {
  const r = await callTool(handler, token, "list_outside_contacts");
  return { result: r, contacts: r.structuredContent.contacts as Contact[] };
};

// Each test still runs one to three whole OAuth dances (a sign-in's scrypt
// check in each) and an owner's hash: past the 5 s default under a loaded
// check, as the other connector files' describes allow for.
describe("outside contact tools", { timeout: 30_000 }, () => {
  it("adds two, changes one's relationship, removes the other, and never shows a phone", async () => {
    const w = await world();
    const token = await w.connect(w.owner);

    const first = await callTool(handler, token, "add_outside_contact", {
      name: "Rosa Example",
      relationship: "Neighbor",
      phone: "555-0142",
    });
    const second = await callTool(handler, token, "add_outside_contact", {
      name: "Lee Sample",
      phone: "555-0187",
    });
    expect(first.isError, textOf(first)).toBeFalsy();
    expect(second.isError, textOf(second)).toBeFalsy();
    const rosa = (first.structuredContent.contact as Contact).id;
    const lee = (second.structuredContent.contact as Contact).id;

    const changed = await callTool(handler, token, "update_outside_contact", {
      id: rosa,
      relationship: "Friend",
    });
    expect(changed.isError, textOf(changed)).toBeFalsy();
    const removed = await callTool(handler, token, "remove_outside_contact", { id: lee });
    expect(removed.isError, textOf(removed)).toBeFalsy();

    const { result, contacts } = await listed(token);
    expect(contacts).toEqual([
      { id: rosa, name: "Rosa Example", relationship: "Friend", emergencyRank: 1, hasPhone: true },
    ]);
    // Any part of a phone fails, however it is written; the random ids are masked first.
    for (const r of [first, second, changed, removed, result])
      expect(withoutIds(r)).not.toMatch(/555|0142|0187/);
    expect(textOf(result)).toContain(`${TEST_ORIGIN}${appUrls.profile(w.group.id, "emergency")}`);
    // The phone is stored, though never read back.
    expect((await w.people()).map((c) => [c.type, c.phones])).toEqual([
      ["person", [{ label: "", number: "555-0142" }]],
    ]);
  });

  it("puts each new one last, and changes nobody else when one is edited", async () => {
    const w = await world();
    const token = await w.connect(w.owner);
    const add = async (name: string, phone: string) => {
      const added = await callTool(handler, token, "add_outside_contact", { name, phone });
      return (added.structuredContent.contact as Contact).id;
    };
    const rosa = await add("Rosa Example", "555-0142");
    const lee = await add("Lee Sample", "555-0187");
    const people = [lee, rosa].map((contactId) => ({ kind: "contact" as const, contactId }));
    ok(await emergencyListService.saveList(w.owner.ctx, w.group.id, { people }));
    await add("Kim Placeholder", "555-0133");

    await callTool(handler, token, "update_outside_contact", {
      id: rosa,
      name: "Rosa Changed",
      phone: "555-0199",
    });
    expect((await listed(token)).contacts.map((c) => [c.name, c.emergencyRank])).toEqual([
      ["Lee Sample", 1],
      ["Rosa Changed", 2],
      ["Kim Placeholder", 3],
    ]);
    const phoneOf = new Map((await w.people()).map((p) => [p.id, p.phones[0]?.number]));
    expect([phoneOf.get(rosa), phoneOf.get(lee)]).toEqual(["555-0199", "555-0187"]);
  });

  it("keeps both contacts when two adds land at once", async () => {
    const w = await world();
    const token = await w.connect(w.owner);
    const results = await Promise.all(
      ["Rosa Example", "Lee Sample"].map((name, i) =>
        callTool(handler, token, "add_outside_contact", { name, phone: `555-01${50 + i}` }),
      ),
    );
    for (const r of results) expect(r.isError, textOf(r)).toBeFalsy();
    const { contacts } = await listed(token);
    expect(contacts.map((c) => c.name).sort()).toEqual(["Lee Sample", "Rosa Example"]);
    expect(contacts.map((c) => c.emergencyRank)).toEqual([1, 2]);
  });

  it("takes one with a todo off the order, and keeps them saved", async () => {
    const w = await world();
    const token = await w.connect(w.owner);
    const added = await callTool(handler, token, "add_outside_contact", {
      name: "Rosa Example",
      phone: "555-0142",
    });
    const { id } = added.structuredContent.contact as Contact;
    ok(
      await todoService.create(w.caretaker.ctx, {
        groupId: w.group.id,
        title: "Water the ferns",
        contactId: id,
      }),
    );
    const removed = await callTool(handler, token, "remove_outside_contact", { id });
    expect(removed.isError, textOf(removed)).toBeFalsy();
    expect((await listed(token)).contacts).toEqual([]);
    expect((await w.people()).map((p) => [p.id, p.emergencyRank])).toEqual([[id, null]]);
    // Off the order, they're nobody these tools change.
    const again = await callTool(handler, token, "remove_outside_contact", { id });
    expect(again.structuredContent).toMatchObject({ error: { issues: [{ path: "id" }] } });
  });

  it("refuses a caretaker's writes, and shows a viewer's assistant who they are with no phone", async () => {
    const w = await world();
    const caretaker = await w.connect(w.caretaker);
    const rosa = { name: "Rosa Example", relationship: "Neighbor", phone: "555-0142" };
    const refused = await callTool(handler, caretaker, "add_outside_contact", rosa);
    expect(refused.structuredContent).toMatchObject({
      error: { code: "emergencyContactService:notAllowed" },
    });
    expect((await listed(caretaker)).contacts).toEqual([]);

    const added = await callTool(handler, await w.connect(w.owner), "add_outside_contact", rosa);
    expect(added.isError, textOf(added)).toBeFalsy();
    const { id } = added.structuredContent.contact as Contact;
    for (const [tool, args] of [
      ["update_outside_contact", { id, name: "Nobody" }],
      ["remove_outside_contact", { id }],
    ] as const)
      expect((await callTool(handler, caretaker, tool, args)).isError, tool).toBe(true);

    const viewer = await listed(await w.connect(w.viewer, "read"));
    expect(viewer.contacts).toEqual([
      { id, name: "Rosa Example", relationship: "Neighbor", emergencyRank: 1, hasPhone: true },
    ]);
    expect(withoutIds(viewer.result)).not.toMatch(/555|0142/);
  });

  it("refuses an unknown id at id, and a bad phone at phone", async () => {
    const w = await world();
    const token = await w.connect(w.owner);
    const id = crypto.randomUUID();
    for (const [tool, args] of [
      ["update_outside_contact", { id, name: "Nobody" }],
      ["remove_outside_contact", { id }],
    ] as const) {
      const refused = await callTool(handler, token, tool, args);
      expect(refused.isError, tool).toBe(true);
      expect(refused.structuredContent).toMatchObject({ error: { issues: [{ path: "id" }] } });
    }
    const bad = await callTool(handler, token, "add_outside_contact", {
      name: "Rosa Example",
      phone: "not a phone",
    });
    expect(bad.isError).toBe(true);
    expect(JSON.stringify(bad.structuredContent)).toContain("phone");
  });
});
