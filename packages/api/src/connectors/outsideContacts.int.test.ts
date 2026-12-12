import { careGroupService, careRecipientDetailsService, emergencyContactService } from "@caretook/data";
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
// (owners and admins write, viewers read nothing) decide. All data is fictional.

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
  return { owner, caretaker, viewer, group, connect };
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
      { id: rosa, name: "Rosa Example", relationship: "Friend", emergencyRank: null, hasPhone: true },
    ]);
    // Any part of a phone fails, however it is written; the random ids are masked first.
    for (const r of [first, second, changed, removed, result])
      expect(withoutIds(r)).not.toMatch(/555|0142|0187/);
    expect(textOf(result)).toContain(`${TEST_ORIGIN}${appUrls.profile(w.group.id, "emergency")}`);
    // The phone is stored, though never read back.
    const stored = ok(await careRecipientDetailsService.get(w.owner.ctx, w.group.id));
    expect(stored.outsideContacts.map((c) => c.phone)).toEqual(["555-0142"]);
  });

  it("keeps an untouched contact's phone and emergency rank when another is edited", async () => {
    const w = await world();
    const token = await w.connect(w.owner);
    const ids: string[] = [];
    for (const [name, phone] of [
      ["Rosa Example", "555-0142"],
      ["Lee Sample", "555-0187"],
    ])
      ids.push(
        (
          (await callTool(handler, token, "add_outside_contact", { name, phone })).structuredContent
            .contact as Contact
        ).id,
      );
    // Rank the first (the emergency order is the service's own).
    ok(await emergencyContactService.setOrder(w.owner.ctx, w.group.id, [{ kind: "outside", id: ids[0]! }]));

    await callTool(handler, token, "update_outside_contact", { id: ids[1]!, name: "Lee Changed" });

    const stored = ok(await careRecipientDetailsService.get(w.owner.ctx, w.group.id));
    const rosa = stored.outsideContacts.find((c) => c.id === ids[0])!;
    expect(rosa).toMatchObject({ phone: "555-0142", emergencyRank: 1 });
    expect((await listed(token)).contacts.map((c) => [c.name, c.emergencyRank])).toEqual([
      ["Rosa Example", 1],
      ["Lee Changed", null],
    ]);
  });

  it("keeps both contacts when two adds land at once, before and after the details row exists", async () => {
    const w = await world();
    const token = await w.connect(w.owner);
    const addBoth = async (a: string, b: string) => {
      const results = await Promise.all(
        [a, b].map((name, i) =>
          callTool(handler, token, "add_outside_contact", { name, phone: `555-01${50 + i}` }),
        ),
      );
      for (const r of results) expect(r.isError, textOf(r)).toBeFalsy();
    };
    await addBoth("Rosa Example", "Lee Sample");
    await addBoth("Kim Placeholder", "Sam Fiction");

    const stored = ok(await careRecipientDetailsService.get(w.owner.ctx, w.group.id));
    expect(stored.outsideContacts.map((c) => c.name).sort()).toEqual([
      "Kim Placeholder",
      "Lee Sample",
      "Rosa Example",
      "Sam Fiction",
    ]);
  });

  it("refuses a caretaker's write and gives a viewer's read nothing", async () => {
    const w = await world();
    const caretaker = await w.connect(w.caretaker);
    const refused = await callTool(handler, caretaker, "add_outside_contact", {
      name: "Rosa Example",
      phone: "555-0142",
    });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({
      error: { code: "careRecipientDetailsService:managersOnly" },
    });
    const empty = await listed(caretaker);
    expect(empty.contacts).toEqual([]);

    // The owner stores one first, so the viewer's empty answer holds something back.
    const owner = await w.connect(w.owner);
    const added = await callTool(handler, owner, "add_outside_contact", {
      name: "Rosa Example",
      phone: "555-0142",
    });
    expect(added.isError, textOf(added)).toBeFalsy();
    expect((await listed(owner)).contacts.map((c) => c.name)).toEqual(["Rosa Example"]);

    const viewer = await listed(await w.connect(w.viewer, "read"));
    expect(viewer.result.isError).toBeFalsy();
    expect(viewer.contacts).toEqual([]);
    expect(JSON.stringify(viewer.result.structuredContent) + textOf(viewer.result)).not.toContain("Rosa");
    // Not "none on file": the viewer's answer differs from an empty list's.
    expect(textOf(viewer.result)).not.toBe(textOf(empty.result));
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
