import {
  careGroupService,
  emergencyListService,
  memberSharingService,
  userContactService,
} from "@caretook/data";
import { describe, expect, it } from "vitest";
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
  type ToolResult,
  withoutIds,
} from "./testing";

// The emergency order tools through /mcp with tokens from the real OAuth
// dance: an owner's assistant sets the order (members who share a phone and
// an outside contact) and the primary member, reads show it with no phone
// digits, and the service's rules decide. All data is fictional.

const handler = mcpHandler();
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });

type Entry = { kind: "member" | "outside"; id: string; name: string; primary?: boolean };

const world = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  const viewer = await createUser("viewer");
  const stranger = await createUser("stranger");
  for (const who of [owner, caretaker, viewer]) await enablePasswordSignIn(who.user.id);
  const { group } = await createGroup(owner, [
    { user: caretaker.user, role: "caretaker" },
    { user: viewer.user, role: "viewer" },
  ]);
  ok(await careGroupService.update(owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }));
  // The owner and the caretaker share a phone with the group; the viewer shares nothing.
  for (const [who, number] of [
    [owner, "555-0111"],
    [caretaker, "555-0122"],
  ] as const) {
    ok(await userContactService.update(who.ctx, { phones: [{ label: "Cell", number }] }));
    ok(await memberSharingService.setSharedFields(who.ctx, group.id, ["phones"]));
  }
  const rosa = crypto.randomUUID();
  ok(
    await emergencyListService.addPerson(owner.ctx, group.id, {
      id: rosa,
      name: "Rosa Example",
      relationship: "Neighbor",
      phone: "555-0142",
    }),
  );
  const connect = async (who: typeof owner, scope: "read" | "readWrite" = "readWrite") =>
    (await connectAssistant({ email: who.user.email, groupId: group.id, scope })).tokens.access_token;
  return { owner, caretaker, viewer, stranger, group, rosa, connect };
};

const read = async (token: string) => {
  const r = await callTool(handler, token, "emergency_contacts");
  return { result: r, order: r.structuredContent?.order as Entry[] | undefined };
};
// No seeded phone (555-0111, 555-0122, 555-0142) in any form: UUIDs and the
// origin are stripped first, so a random id or a port can never match, then
// any seeded phone's last four digits or a 555 run fails, so a partial or
// reformatted leak ("0142" alone, "(555) 0111") fails too.
const SEEDED_PHONE_PART = /0111|0122|0142|555/;
const noDigits = (...results: ToolResult[]) => {
  for (const r of results) expect(withoutIds(r)).not.toMatch(SEEDED_PHONE_PART);
};

describe("emergency order tools", () => {
  it("sets an order of members and an outside contact with a primary, and reads it back with no phones", async () => {
    const w = await world();
    const token = await w.connect(w.owner);

    const set = await callTool(handler, token, "set_emergency_contacts", {
      order: [{ member: "caretaker" }, { contactId: w.rosa }, { member: w.owner.user.id }],
      primary: "caretaker",
    });
    expect(set.isError, textOf(set)).toBeFalsy();

    const { result, order } = await read(token);
    expect(order!.map((e) => [e.kind, e.name, e.primary ?? false])).toEqual([
      ["member", "caretaker", true],
      ["outside", "Rosa Example", false],
      ["member", "owner", false],
    ]);
    expect(result.structuredContent.primary).toMatchObject({ id: w.caretaker.user.id });
    expect(textOf(result)).toContain(`${TEST_ORIGIN}${appUrls.profile(w.group.id, "emergency")}`);
    noDigits(set, result);
  });

  it("refuses a member without a shared phone at its index and changes nothing", async () => {
    const w = await world();
    const token = await w.connect(w.owner);
    ok(await callTool(handler, token, "set_emergency_contacts", { order: [{ member: "owner" }] }));

    const refused = await callTool(handler, token, "set_emergency_contacts", {
      order: [{ member: "caretaker" }, { member: "viewer" }],
    });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({ error: { issues: [{ path: "order.1" }] } });
    expect((await read(token)).order!.map((e) => e.name)).toEqual(["owner"]);
  });

  it("refuses a caretaker's set and gives a viewer the whole order with no phones", async () => {
    const w = await world();
    const owner = await w.connect(w.owner);
    ok(
      await callTool(handler, owner, "set_emergency_contacts", {
        order: [{ contactId: w.rosa }, { member: "owner" }, { member: "caretaker" }],
      }),
    );

    const refused = await callTool(handler, await w.connect(w.caretaker), "set_emergency_contacts", {
      order: [{ member: "caretaker" }],
    });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({
      error: { code: "emergencyContactService:notAllowed" },
    });

    const viewer = await read(await w.connect(w.viewer, "read"));
    expect(viewer.result.isError, textOf(viewer.result)).toBeFalsy();
    noDigits(viewer.result);
    expect(viewer.order!.map((e) => [e.kind, e.name])).toEqual([
      ["outside", "Rosa Example"],
      ["member", "owner"],
      ["member", "caretaker"],
    ]);
  });

  it("leaves someone out who list_providers still finds, and puts them back by that id", async () => {
    const w = await world();
    const token = await w.connect(w.owner);
    const set = (order: object[]) => callTool(handler, token, "set_emergency_contacts", { order });
    expect(textOf(await set([{ member: "owner" }]))).not.toContain("Rosa");
    const outside = await callTool(handler, token, "list_outside_contacts");
    expect(outside.structuredContent.contacts).toEqual([]);

    const found = await callTool(handler, token, "list_providers");
    const { id } = (found.structuredContent.providers as { id: string; name: string }[]).find(
      (p) => p.name === "Rosa Example",
    )!;
    const back = await set([{ contactId: id }, { member: "owner" }]);
    expect(back.isError, textOf(back)).toBeFalsy();
    expect((await read(token)).order!.map((e) => e.name)).toEqual(["Rosa Example", "owner"]);
    noDigits(outside, found, back);
  });

  it("refuses a name from another group at its index", async () => {
    const w = await world();
    const token = await w.connect(w.owner);
    // Another group's member, in the same database but not this group.
    await createGroup(w.stranger, []);

    for (const args of [
      { order: [{ member: "owner" }, { member: "stranger" }] },
      { order: [{ member: w.stranger.user.id }] },
    ]) {
      const refused = await callTool(handler, token, "set_emergency_contacts", args);
      expect(refused.isError).toBe(true);
      expect(refused.structuredContent).toMatchObject({
        error: { issues: [{ path: `order.${args.order.length - 1}` }] },
      });
    }
    expect((await read(token)).order!.map((e) => e.name)).toEqual(["Rosa Example"]);
  });
});
