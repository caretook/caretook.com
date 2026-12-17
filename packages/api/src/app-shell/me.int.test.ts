import type { UserPreferences } from "@caretook/data";

import { getDb, userService } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { clientFor } from "../testing";

const GROUP_A = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8d0a01";
const GROUP_B = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8d0a02";

/** One save per field, so a lost update shows up as a field gone. */
const SAVES: UserPreferences[] = [
  { timelineView: "cards" },
  { daySummary: "off" },
  { easyMode: "easy" },
  { units: { temperature: "c" } },
  { units: { weight: "kg" } },
  { setupDismissed: [GROUP_A] },
  { setupDismissed: [GROUP_B] },
  { groupSetup: { [GROUP_A]: { opened: true } } },
  { groupSetup: { [GROUP_A]: { retired: ["help"] } } },
];

const expectAllKept = (preferences: UserPreferences) => {
  expect(preferences).toMatchObject({
    timelineView: "cards",
    daySummary: "off",
    easyMode: "easy",
    units: { temperature: "c", weight: "kg" },
  });
  expect([...(preferences.setupDismissed ?? [])].sort()).toEqual([GROUP_A, GROUP_B]);
  expect(preferences.groupSetup).toEqual({ [GROUP_A]: { opened: true, retired: ["help"] } });
};

describe("me.setAvatar", () => {
  it("sets and clears only your own choice", async () => {
    const mine = await createUser("avatar-mine");
    const other = await createUser("avatar-other");
    const api = clientFor(mine.ctx.authUser);

    expect((await api.me.setAvatar({ color: "jade", icon: "bird" })).avatar).toEqual({
      color: "jade",
      icon: "bird",
    });
    expect((await api.me.get()).avatar).toEqual({ color: "jade", icon: "bird" });
    expect((await clientFor(other.ctx.authUser).me.get()).avatar).toEqual({ color: null, icon: null });

    await api.me.setAvatar({ color: null, icon: null });
    expect((await api.me.get()).avatar).toEqual({ color: null, icon: null });
  });

  it.each([
    ["an unknown color", { color: "red", icon: null }],
    ["an unknown icon", { color: null, icon: "pill" }],
    ["a URL", { color: null, icon: "https://example.com/me.png" }],
    ["another user's id", { color: null, icon: null, userId: GROUP_A }],
  ])("refuses %s", async (_name, input) => {
    const { ctx } = await createUser(`avatar-bad-${_name.replace(/\W/g, "")}`);
    const api = clientFor(ctx.authUser);
    await expect(api.me.setAvatar(input as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await api.me.get()).avatar).toEqual({ color: null, icon: null });
  });

  it("is refused by the database too", async () => {
    const { ctx } = await createUser("avatar-db");
    const set = (column: "avatar_color" | "avatar_icon") =>
      getDb().$client.query(`UPDATE "user" SET ${column} = 'nope' WHERE id = $1`, [ctx.authUser.id]);
    await expect(set("avatar_color")).rejects.toThrow();
    await expect(set("avatar_icon")).rejects.toThrow();
  });

  it("shows a co-member both ids, and never their email or preferences", async () => {
    const owner = await createUser("avatar-owner");
    const viewer = await createUser("avatar-viewer");
    await createGroup(owner, [{ user: viewer.user, role: "viewer" }]);
    await clientFor(owner.ctx.authUser).me.setAvatar({ color: "sky", icon: "cat" });
    const seen = ok(await userService.getById(viewer.ctx, owner.user.id));
    expect(seen).toEqual({
      id: owner.user.id,
      name: owner.user.name,
      image: null,
      avatarColor: "sky",
      avatarIcon: "cat",
      publicOnly: true,
    });
  });

  it("leaves every other table in the publication", async () => {
    const { rows } = await getDb().$client.query<{ tablename: string }>(
      `SELECT tablename FROM pg_publication_tables WHERE pubname = 'powersync'`,
    );
    const tables = rows.map((r) => r.tablename);
    expect(tables).toEqual(
      expect.arrayContaining([
        "public_profile",
        "care_group",
        "care_group_member",
        "timeline_entry",
        "todo",
        "provider",
      ]),
    );
    expect(tables).not.toContain("user");
  });
});

describe("me.setName", () => {
  it("saves the name trimmed", async () => {
    const { ctx } = await createUser("name-trim");
    const api = clientFor(ctx.authUser);
    expect(await api.me.setName({ name: "  Robin Example  " })).toEqual({ name: "Robin Example" });
    expect((await api.me.get()).name).toBe("Robin Example");
  });

  it.each([
    ["an empty name", ""],
    ["a blank name", "   "],
    ["101 characters", "a".repeat(101)],
  ])("refuses %s", async (label, name) => {
    const { ctx, user } = await createUser(`name-bad-${label.replace(/\W/g, "")}`);
    const api = clientFor(ctx.authUser);
    await expect(api.me.setName({ name })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await api.me.get()).name).toBe(user.name);
  });

  it("changes only the caller's row", async () => {
    const mine = await createUser("name-mine");
    const other = await createUser("name-other");
    await clientFor(mine.ctx.authUser).me.setName({ name: "Casey Example", userId: other.user.id } as never);
    expect((await clientFor(mine.ctx.authUser).me.get()).name).toBe("Casey Example");
    expect((await clientFor(other.ctx.authUser).me.get()).name).toBe(other.user.name);
  });

  it("shows the new name to a co-member", async () => {
    const owner = await createUser("name-owner");
    const viewer = await createUser("name-viewer");
    await createGroup(owner, [{ user: viewer.user, role: "viewer" }]);
    await clientFor(owner.ctx.authUser).me.setName({ name: "Avery Example" });
    const seen = ok(await userService.getById(viewer.ctx, owner.user.id));
    expect(seen).toMatchObject({ id: owner.user.id, name: "Avery Example", publicOnly: true });
  });
});

describe("me.updatePreferences, the setup record", () => {
  it("returns a saved record from me.get, and a save for another group keeps the first", async () => {
    const { ctx } = await createUser("group-setup");
    const api = clientFor(ctx.authUser);
    expect((await api.me.get()).groupSetup).toEqual({});

    await api.me.updatePreferences({ groupSetup: { [GROUP_A]: { opened: true } } });
    expect((await api.me.get()).groupSetup).toEqual({ [GROUP_A]: { opened: true } });

    await api.me.updatePreferences({ groupSetup: { [GROUP_B]: { retired: ["entry"] } } });
    await api.me.updatePreferences({ groupSetup: { [GROUP_A]: { retired: ["help"] } } });
    await api.me.updatePreferences({ timelineView: "cards" });
    expect((await api.me.get()).groupSetup).toEqual({
      [GROUP_A]: { opened: true, retired: ["help"] },
      [GROUP_B]: { retired: ["entry"] },
    });
  });

  it.each(["invite", "connect", "contact"] as const)("returns a saved retirement of %s", async (nudge) => {
    const { ctx } = await createUser(`group-setup-${nudge}`);
    const api = clientFor(ctx.authUser);
    await api.me.updatePreferences({ groupSetup: { [GROUP_A]: { retired: [nudge] } } });
    expect((await api.me.get()).groupSetup).toEqual({ [GROUP_A]: { retired: [nudge] } });
  });

  it.each([
    ["an unknown nudge", { [GROUP_A]: { retired: ["tour"] } }],
    ["a key that isn't a group id", { "not-a-group": { opened: true } }],
    ["an unset opened", { [GROUP_A]: { opened: false } }],
    ["an unknown field", { [GROUP_A]: { dismissed: true } }],
  ])("refuses %s, keeping what was saved", async (name, groupSetup) => {
    const { ctx } = await createUser(`group-setup-bad-${name.replace(/\W/g, "")}`);
    const api = clientFor(ctx.authUser);
    await api.me.updatePreferences({ groupSetup: { [GROUP_B]: { opened: true } } });
    await expect(api.me.updatePreferences({ groupSetup } as never)).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect((await api.me.get()).groupSetup).toEqual({ [GROUP_B]: { opened: true } });
  });
});

describe("me.updatePreferences, the install tip", () => {
  it("returns a saved never from me.get, through later saves, and only to its own account", async () => {
    const mine = await createUser("install-tip");
    const other = await createUser("install-tip-other");
    const api = clientFor(mine.ctx.authUser);
    expect((await api.me.get()).installTip).toBeUndefined();

    expect((await api.me.updatePreferences({ installTip: "never" })).installTip).toBe("never");
    expect((await api.me.get()).installTip).toBe("never");

    expect((await api.me.updatePreferences({ timelineView: "cards" })).installTip).toBe("never");
    expect((await api.me.get()).installTip).toBe("never");
    expect((await clientFor(other.ctx.authUser).me.get()).installTip).toBeUndefined();
  });
});

describe("me.get, whether you have contact details", () => {
  const none = { phones: [], contactEmail: null, address: null };

  it.each([
    ["a phone", { phones: [{ label: "Mobile", number: "555 010 7731" }] }, "7731"],
    ["an email", { contactEmail: "reach.me@example.com" }, "reach.me"],
    ["an address", { address: "7 Check Lane" }, "Check Lane"],
  ])(
    "says yes with only %s, never its value, to its own account alone, and no once cleared",
    async (...row) => {
      const [name, details, value] = row;
      const mine = await createUser(`has-contact-${name.replace(/\W/g, "")}`);
      const other = await createUser("has-contact-other");
      const api = clientFor(mine.ctx.authUser);
      expect((await api.me.get()).hasContactDetails).toBe(false);

      expect((await api.me.updateContact(details)).hasContactDetails).toBe(true);
      const me = await api.me.get();
      expect(me.hasContactDetails).toBe(true);
      expect(JSON.stringify(me)).not.toContain(value);
      expect((await clientFor(other.ctx.authUser).me.get()).hasContactDetails).toBe(false);

      expect((await api.me.updateContact(none)).hasContactDetails).toBe(false);
      expect((await api.me.get()).hasContactDetails).toBe(false);
    },
  );

  it("can't be set as a preference", async () => {
    const { ctx } = await createUser("has-contact-set");
    const api = clientFor(ctx.authUser);
    await expect(api.me.updatePreferences({ hasContactDetails: true } as never)).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    const me = await api.me.get();
    expect(me.hasContactDetails).toBe(false);
    expect(me.preferences).toEqual({});
  });
});

describe("me.updatePreferences at the same moment", () => {
  it("keeps every change on a first save", async () => {
    const { ctx } = await createUser("first-save");
    const api = clientFor(ctx.authUser);
    await Promise.all(SAVES.map((save) => api.me.updatePreferences(save)));
    expectAllKept((await api.me.get()).preferences);
  });

  it("keeps every change on a row that already has preferences, and what it had", async () => {
    const { ctx } = await createUser("existing");
    const api = clientFor(ctx.authUser);
    await api.me.updatePreferences({ units: { glucose: "mmol/L" } });
    await Promise.all(SAVES.map((save) => api.me.updatePreferences(save)));
    const { preferences } = await api.me.get();
    expectAllKept(preferences);
    expect(preferences.units?.glucose).toBe("mmol/L");
  });
});
