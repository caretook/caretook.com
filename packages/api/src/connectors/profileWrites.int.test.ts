import { careGroupService, recipientAllergyService } from "@caretook/data";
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

// The profile writes through /mcp with tokens from the real OAuth dance:
// preferred name and code status, allergies added, edited and removed by the
// ids recipient_profile gives, and "No known allergies" by the service's
// rules. All data is fictional.

const handler = mcpHandler();
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });

/** A tool call that must succeed. */
const write = async (token: string, name: string, args: Record<string, unknown> = {}) => {
  const result = await callTool(handler, token, name, args);
  expect(result.isError, textOf(result)).toBeFalsy();
  return result;
};

type Allergy = { id: string; substance: string; reaction: string | null; severity: string };
type Profile = {
  preferredName: string | null;
  codeStatus: string | null;
  allergies: Allergy[];
  noKnownAllergies: boolean;
};

const world = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  for (const who of [owner, caretaker]) await enablePasswordSignIn(who.user.id);
  const { group, recipient } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
  ok(await careGroupService.update(owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }));
  const connect = async (scope: "read" | "readWrite" = "readWrite") =>
    (await connectAssistant({ email: caretaker.user.email, groupId: group.id, scope })).tokens.access_token;
  const token = await connect();
  const profile = async () => {
    const r = await callTool(handler, token, "recipient_profile");
    return { text: textOf(r), ...(r.structuredContent.recipient as Profile) };
  };
  return { owner, caretaker, group, recipient, connect, token, profile };
};

describe("profile writes", () => {
  it("sets and clears the preferred name and code status, read back through recipient_profile", async () => {
    const w = await world();
    const set = await callTool(handler, w.token, "update_recipient_profile", {
      preferredName: "Patsy",
      codeStatus: "dnr",
    });
    expect(set.isError).toBeFalsy();
    expect(set.structuredContent.url).toBe(`${TEST_ORIGIN}/app/groups/${w.group.id}/profile`);
    expect(await w.profile()).toMatchObject({ preferredName: "Patsy", codeStatus: "dnr" });

    // Left out stays; empty clears.
    await write(w.token, "update_recipient_profile", { codeStatus: "" });
    expect(await w.profile()).toMatchObject({ preferredName: "Patsy", codeStatus: null });
    await write(w.token, "update_recipient_profile", { preferredName: "" });
    expect(await w.profile()).toMatchObject({ preferredName: null });

    const nothing = await callTool(handler, w.token, "update_recipient_profile", {});
    expect(nothing.structuredContent).toMatchObject({ error: { code: "connectorTool:invalid" } });
  });

  it("adds, edits and removes an allergy by the id recipient_profile gives", async () => {
    const w = await world();
    const added = await callTool(handler, w.token, "add_allergy", {
      substance: "Penicillin",
      reaction: "Hives",
      severity: "moderate",
    });
    expect(added.isError).toBeFalsy();

    // The id comes from the read, in its data and in its text.
    const [allergy] = (await w.profile()).allergies;
    expect(allergy).toMatchObject({ substance: "Penicillin", reaction: "Hives", severity: "moderate" });
    expect((await w.profile()).text).toContain(`Penicillin (Hives) [moderate] (id ${allergy!.id})`);

    const edited = await callTool(handler, w.token, "update_allergy", {
      allergyId: allergy!.id,
      severity: "severe",
      reaction: "",
    });
    expect(edited.isError).toBeFalsy();
    expect((await w.profile()).allergies).toEqual([
      { id: allergy!.id, substance: "Penicillin", reaction: null, severity: "severe" },
    ]);

    const removed = await callTool(handler, w.token, "remove_allergy", { allergyId: allergy!.id });
    expect(removed.isError).toBeFalsy();
    expect((await w.profile()).allergies).toEqual([]);

    // Gone is gone: a second remove or edit is the service's not-found.
    for (const [tool, args] of [
      ["remove_allergy", { allergyId: allergy!.id }],
      ["update_allergy", { allergyId: allergy!.id, severity: "mild" }],
    ] as const) {
      const again = await callTool(handler, w.token, tool, args);
      expect(again.structuredContent).toMatchObject({
        error: { code: "recipientAllergyService:notFound" },
      });
    }
  });

  it("refuses another group's allergy, even one in the member's own group there", async () => {
    const w = await world();
    // The caretaker owns a second group, not granted to this connection.
    const { group: own } = await createGroup(w.caretaker);
    const stranger = await createUser("stranger");
    const { group: foreign } = await createGroup(stranger);
    const allergies = [
      {
        ctx: w.caretaker.ctx,
        ...ok(
          await recipientAllergyService.create(w.caretaker.ctx, { groupId: own.id, substance: "Latex" }),
        )!,
      },
      {
        ctx: stranger.ctx,
        ...ok(
          await recipientAllergyService.create(stranger.ctx, { groupId: foreign.id, substance: "Shellfish" }),
        )!,
      },
    ];
    for (const theirs of allergies) {
      for (const [tool, args] of [
        ["update_allergy", { allergyId: theirs.id, severity: "severe" }],
        ["remove_allergy", { allergyId: theirs.id }],
      ] as const) {
        const refused = await callTool(handler, w.token, tool, args);
        expect(refused.structuredContent, tool).toMatchObject({
          error: { code: "recipientAllergyService:notFound" },
        });
      }
      expect(ok(await recipientAllergyService.getById(theirs.ctx, theirs.id))).toMatchObject({
        severity: "unknown",
        deletedAt: null,
      });
    }
  });

  it('records "No known allergies" on an empty list, refuses it with one on file, and an added allergy clears it', async () => {
    const w = await world();
    const marked = await callTool(handler, w.token, "mark_no_known_allergies");
    expect(marked.isError).toBeFalsy();
    expect(await w.profile()).toMatchObject({ allergies: [], noKnownAllergies: true });

    const added = await write(w.token, "add_allergy", { substance: "Peanuts" });
    const refused = await callTool(handler, w.token, "mark_no_known_allergies");
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({
      error: { code: "recipientAllergyService:hasAllergies" },
    });

    // The add cleared the mark: with the allergy gone, the list is unrecorded, not "No known allergies".
    await write(w.token, "remove_allergy", { allergyId: added.structuredContent.allergyId });
    const profile = await w.profile();
    expect(profile).toMatchObject({ allergies: [], noKnownAllergies: false });
    expect(profile.text).toContain("Allergies not recorded.");
  });

  it("isn't for a read grant", async () => {
    const w = await world();
    const reader = await w.connect("read");
    for (const [tool, args] of [
      ["update_recipient_profile", { preferredName: "No Scope" }],
      ["add_allergy", { substance: "No Scope" }],
      ["mark_no_known_allergies", {}],
    ] as const) {
      const refused = await mcpPost(handler, reader, toolRequest(tool, args));
      expect(refused.status).toBe(403);
      expect(refused.headers.get("www-authenticate")).toContain("insufficient_scope");
    }
    expect(await w.profile()).toMatchObject({ preferredName: null, allergies: [], noKnownAllergies: false });
  });
});
