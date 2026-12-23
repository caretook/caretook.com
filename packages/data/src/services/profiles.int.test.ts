import type { ContactPhone, SharedField } from "../db";

import { describe, expect, it, vi } from "vitest";
import { createGroup, createWorld, ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import { isError } from "../errors";
import {
  careGroupMemberModel,
  careRecipientDetailsModel,
  memberContactNoticeModel,
  memberContactShareModel,
  userContactModel,
} from "../models";
import {
  careGroupMemberService,
  careRecipientDetailsService,
  careRecipientService,
  emergencyContactService,
  memberSharingService,
  userContactService,
} from ".";

// Profiles: the recipient's basics and details, the emergency list,
// and members' contact details with the per-group share projection. Each
// test builds its own users and group.

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

const PHONE = { label: "Mobile", number: "(555) 010-1001" };
const GROUP_PHONE = { label: "Mobile", number: "(555) 010-2002" };

const setup = async () => {
  const {
    u: { owner, admin, caretaker, viewer, outsider },
    group,
  } = await createWorld({ extras: ["outsider"] });
  const groupId = group.id;
  const membership = async (userId: string) => {
    const m = ok(
      await careGroupMemberModel.get({
        ...system,
        filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: userId } },
      }),
    );
    if (!m) throw new Error("no membership");
    return m;
  };
  const shareOf = async (userId: string, inGroup = groupId) =>
    ok(
      await memberContactShareModel.get({
        ...system,
        filter: { groupId: { type: "eq", value: inGroup }, userId: { type: "eq", value: userId } },
      }),
    );
  /** What someone ticks for a group to see of their account. */
  const ticked = async (who: { ctx: typeof owner.ctx }, sharedFields: SharedField[], inGroup = groupId) =>
    ok(await memberSharingService.setSharedFields(who.ctx, inGroup, sharedFields));
  /** A member who shares a phone with the group. */
  const sharePhone = async (who: { ctx: typeof owner.ctx }) => {
    ok(await userContactService.update(who.ctx, { phones: [PHONE] }));
    await ticked(who, ["phones"]);
  };
  return { ticked, owner, admin, caretaker, viewer, outsider, groupId, membership, shareOf, sharePhone };
};

describe("the recipient's basics", () => {
  it("are edited by writers and read by everyone", async () => {
    const s = await setup();
    const saved = ok(
      await careRecipientService.updateProfile(s.caretaker.ctx, s.groupId, {
        codeStatus: "dnr",
        bloodType: "O-",
        primaryLanguage: "Tagalog",
        pronouns: "she/her",
        notes: "Uses a walker",
      }),
    );
    expect(saved).toMatchObject({ codeStatus: "dnr", bloodType: "O-", notes: "Uses a walker" });
    const read = ok(
      await careRecipientService.get(s.viewer.ctx, { filter: { groupId: { type: "eq", value: s.groupId } } }),
    );
    expect(read).toMatchObject({ codeStatus: "dnr", primaryLanguage: "Tagalog", pronouns: "she/her" });
  });

  it("refuse viewers and non-members, and bad values", async () => {
    const s = await setup();
    expect(codeOf(await careRecipientService.updateProfile(s.viewer.ctx, s.groupId, { notes: "x" }))).toBe(
      "permissions:unauthorized",
    );
    expect(codeOf(await careRecipientService.updateProfile(s.outsider.ctx, s.groupId, { notes: "x" }))).toBe(
      "careRecipientService:notFound",
    );
    expect(
      codeOf(
        await careRecipientService.updateProfile(s.owner.ctx, s.groupId, {
          bloodType: "Z" as never,
        }),
      ),
    ).toBe("careRecipientService:invalid");
  });
});

describe("the recipient's daily routine", () => {
  const ROUTINE = {
    routineMeals: "Oatmeal at 8, soft foods",
    routineMobility: "Walker indoors, wheelchair outside",
    routineSleep: "Naps after lunch; lights out at 9",
    likes: "Crossword puzzles",
    dislikes: "Loud television",
  };

  it("is saved by writers, kept when left out, and cleared by empty text", async () => {
    const s = await setup();
    const saved = ok(await careRecipientService.updateProfile(s.caretaker.ctx, s.groupId, ROUTINE));
    expect(saved).toMatchObject(ROUTINE);

    const cleared = ok(
      await careRecipientService.updateProfile(s.owner.ctx, s.groupId, {
        likes: "  ",
        notes: "Uses a walker",
      }),
    );
    expect(cleared).toMatchObject({ ...ROUTINE, likes: null, notes: "Uses a walker" });

    const read = ok(
      await careRecipientService.get(s.viewer.ctx, { filter: { groupId: { type: "eq", value: s.groupId } } }),
    );
    expect(read).toMatchObject({ ...ROUTINE, likes: null });
  });

  it("refuses text over 500 characters, and viewers", async () => {
    const s = await setup();
    expect(
      codeOf(await careRecipientService.updateProfile(s.owner.ctx, s.groupId, { dislikes: "x".repeat(501) })),
    ).toBe("careRecipientService:invalid");
    ok(await careRecipientService.updateProfile(s.owner.ctx, s.groupId, { routineSleep: "y".repeat(500) }));
    expect(
      codeOf(await careRecipientService.updateProfile(s.viewer.ctx, s.groupId, { routineMeals: "Toast" })),
    ).toBe("permissions:unauthorized");
  });
});

describe("the recipient's details", () => {
  it("are read and written by owners, admins and caretakers, and not viewers", async () => {
    const s = await setup();
    // Empty before anyone saves.
    expect(ok(await careRecipientDetailsService.get(s.caretaker.ctx, s.groupId))).toMatchObject({
      phones: [],
      insurance: [],
      outsideContacts: [],
    });

    ok(
      await careRecipientDetailsService.update(s.caretaker.ctx, s.groupId, {
        phones: [{ label: "Home", number: "555 010 2231" }],
        email: "edie@example.com",
        insurance: [{ insurer: "Medicare", memberId: "1EG4" }],
      }),
    );
    for (const who of [s.owner, s.admin, s.caretaker]) {
      const details = ok(await careRecipientDetailsService.get(who.ctx, s.groupId));
      expect(details).toMatchObject({ email: "edie@example.com", insurance: [{ insurer: "Medicare" }] });
    }

    expect(codeOf(await careRecipientDetailsService.get(s.viewer.ctx, s.groupId))).toBe(
      "careRecipientDetailsService:notAllowed",
    );
    expect(
      codeOf(
        await careRecipientDetailsService.update(s.viewer.ctx, s.groupId, { email: "else@example.com" }),
      ),
    ).toBe("careRecipientDetailsService:notAllowed");
    // Not even through the model: viewers' scope is `none`.
    expect(
      ok(
        await careRecipientDetailsModel.get({
          ...s.viewer.ctx,
          filter: { groupId: { type: "eq", value: s.groupId } },
        }),
      ),
    ).toBeNull();
  });

  it("keep fields left out, and clear empty ones", async () => {
    const s = await setup();
    ok(
      await careRecipientDetailsService.update(s.owner.ctx, s.groupId, {
        phones: [PHONE],
        email: "edie@example.com",
      }),
    );
    ok(await careRecipientDetailsService.update(s.owner.ctx, s.groupId, { email: "" }));
    expect(ok(await careRecipientDetailsService.get(s.owner.ctx, s.groupId))).toMatchObject({
      phones: [PHONE],
      email: null,
    });
  });

  it("keep both of two first saves made at once", async () => {
    const s = await setup();
    // A row inserted but not committed makes both saves find none and wait
    // to insert; rolled back, the saves are first saves racing each other.
    const gate = await getDb().$client.connect();
    try {
      await gate.query("BEGIN");
      await gate.query(
        `INSERT INTO care_recipient_details (id, group_id, recipient_id, created_by, updated_by)
         SELECT id, group_id, id, created_by, created_by FROM care_recipient WHERE group_id = $1`,
        [s.groupId],
      );
      const saves = Promise.all([
        careRecipientDetailsService.update(s.caretaker.ctx, s.groupId, { phones: [PHONE] }),
        careRecipientDetailsService.update(s.admin.ctx, s.groupId, { email: "edie@example.com" }),
      ]);
      await vi.waitFor(
        async () => {
          const { rowCount } = await getDb().$client.query(
            `SELECT 1 FROM pg_stat_activity
             WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0`,
          );
          expect(rowCount).toBe(2);
        },
        { timeout: 10_000, interval: 10 },
      );
      await gate.query("ROLLBACK");
      for (const saved of await saves) ok(saved);
    } finally {
      await gate.query("ROLLBACK").catch(() => undefined);
      gate.release();
    }
    expect(ok(await careRecipientDetailsService.get(s.owner.ctx, s.groupId))).toMatchObject({
      phones: [PHONE],
      email: "edie@example.com",
    });
  });

  it("answer non-members with not-found and refuse invalid input", async () => {
    const s = await setup();
    expect(codeOf(await careRecipientDetailsService.get(s.outsider.ctx, s.groupId))).toBe(
      "careRecipientService:notFound",
    );
    expect(
      codeOf(
        await careRecipientDetailsService.update(s.outsider.ctx, s.groupId, { email: "else@example.com" }),
      ),
    ).toBe("careRecipientService:notFound");
    expect(
      codeOf(
        await careRecipientDetailsService.update(s.owner.ctx, s.groupId, {
          insurance: [{ insurer: "Medicare", memberId: "" }],
        }),
      ),
    ).toBe("careRecipientDetailsService:invalid");
  });

  it("let only owners and admins change outside contacts, which keep their place on the list", async () => {
    const s = await setup();
    const rosa = { id: crypto.randomUUID(), name: "Rosa", relationship: "Neighbour", phone: "555 010 4410" };
    expect(
      codeOf(await careRecipientDetailsService.updateOutsideContacts(s.caretaker.ctx, s.groupId, [rosa])),
    ).toBe("careRecipientDetailsService:managersOnly");
    expect(
      codeOf(await careRecipientDetailsService.updateOutsideContacts(s.viewer.ctx, s.groupId, [rosa])),
    ).toBe("careRecipientDetailsService:managersOnly");
    ok(await careRecipientDetailsService.updateOutsideContacts(s.admin.ctx, s.groupId, [rosa]));
    ok(await emergencyContactService.setOrder(s.owner.ctx, s.groupId, [{ kind: "outside", id: rosa.id }]));

    const sam = { name: "Sam", phone: "555 010 4411" };
    ok(await careRecipientDetailsService.updateOutsideContacts(s.owner.ctx, s.groupId, [sam, rosa]));
    const details = ok(await careRecipientDetailsService.get(s.owner.ctx, s.groupId));
    expect(details.outsideContacts.map((c) => [c.name, c.emergencyRank])).toEqual([
      ["Sam", null],
      ["Rosa", 1],
    ]);
  });
});

describe("the emergency list", () => {
  it("is ordered across members and outside contacts by owners and admins only", async () => {
    const s = await setup();
    await s.sharePhone(s.caretaker);
    await s.sharePhone(s.viewer);
    const rosa = { id: crypto.randomUUID(), name: "Rosa", phone: "555 010 4410" };
    ok(await careRecipientDetailsService.updateOutsideContacts(s.owner.ctx, s.groupId, [rosa]));

    const order = [
      { kind: "outside" as const, id: rosa.id },
      { kind: "member" as const, userId: s.viewer.user.id },
      { kind: "member" as const, userId: s.caretaker.user.id },
    ];
    for (const who of [s.caretaker, s.viewer]) {
      expect(codeOf(await emergencyContactService.setOrder(who.ctx, s.groupId, order))).toBe(
        "emergencyContactService:notAllowed",
      );
    }
    expect(codeOf(await emergencyContactService.setOrder(s.outsider.ctx, s.groupId, order))).toBe(
      "careGroupService:notFound",
    );

    expect(ok(await emergencyContactService.setOrder(s.admin.ctx, s.groupId, order)).contacts).toEqual(order);
    expect((await s.membership(s.viewer.user.id)).emergencyRank).toBe(2);
    expect((await s.membership(s.caretaker.user.id)).emergencyRank).toBe(3);
    const details = ok(await careRecipientDetailsService.get(s.owner.ctx, s.groupId));
    expect(details.outsideContacts[0]?.emergencyRank).toBe(1);

    // A shorter list takes the rest off, renumbered.
    ok(await emergencyContactService.setOrder(s.owner.ctx, s.groupId, [order[2]!]));
    expect((await s.membership(s.caretaker.user.id)).emergencyRank).toBe(1);
    expect((await s.membership(s.viewer.user.id)).emergencyRank).toBeNull();
  });

  it("only takes members who share a phone, and real outside contacts", async () => {
    const s = await setup();
    ok(await userContactService.update(s.caretaker.ctx, { phones: [PHONE], contactEmail: "c@example.com" }));
    await s.ticked(s.caretaker, ["email"]);
    expect(
      codeOf(
        await emergencyContactService.setOrder(s.owner.ctx, s.groupId, [
          { kind: "member", userId: s.caretaker.user.id },
        ]),
      ),
    ).toBe("emergencyContactService:noPhone");
    expect(
      codeOf(
        await emergencyContactService.setOrder(s.owner.ctx, s.groupId, [
          { kind: "member", userId: s.outsider.user.id },
        ]),
      ),
    ).toBe("emergencyContactService:invalid");
    expect(
      codeOf(
        await emergencyContactService.setOrder(s.owner.ctx, s.groupId, [
          { kind: "outside", id: crypto.randomUUID() },
        ]),
      ),
    ).toBe("emergencyContactService:invalid");
  });

  it("has one primary contact, set by owners and admins, who must share a phone", async () => {
    const s = await setup();
    await s.sharePhone(s.caretaker);
    await s.sharePhone(s.admin);

    expect(
      codeOf(await emergencyContactService.setPrimary(s.caretaker.ctx, s.groupId, s.caretaker.user.id)),
    ).toBe("emergencyContactService:notAllowed");
    expect(codeOf(await emergencyContactService.setPrimary(s.owner.ctx, s.groupId, s.viewer.user.id))).toBe(
      "emergencyContactService:noPhone",
    );

    ok(await emergencyContactService.setPrimary(s.owner.ctx, s.groupId, s.caretaker.user.id));
    ok(await emergencyContactService.setPrimary(s.admin.ctx, s.groupId, s.admin.user.id));
    expect((await s.membership(s.caretaker.user.id)).isPrimaryContact).toBe(false);
    expect((await s.membership(s.admin.user.id)).isPrimaryContact).toBe(true);

    ok(await emergencyContactService.setPrimary(s.owner.ctx, s.groupId, null));
    expect((await s.membership(s.admin.user.id)).isPrimaryContact).toBe(false);
  });

  it("is kept to one primary by the database too", async () => {
    const s = await setup();
    const a = await s.membership(s.caretaker.user.id);
    const b = await s.membership(s.admin.user.id);
    ok(
      await careGroupMemberModel.update({
        ...system,
        filter: { id: { type: "eq", value: a.id } },
        data: { isPrimaryContact: true },
      }),
    );
    const second = await careGroupMemberModel.update({
      ...system,
      filter: { id: { type: "eq", value: b.id } },
      data: { isPrimaryContact: true },
    });
    expect(isError(second)).toBe(true);
  });

  it("drops a member left with no phone in the group (rank and primary), and says so", async () => {
    const s = await setup();
    ok(
      await memberSharingService.updateDetails(s.owner.ctx, s.groupId, s.caretaker.user.id, {
        phones: [PHONE],
      }),
    );
    await s.sharePhone(s.admin);
    const rosa = { id: crypto.randomUUID(), name: "Rosa", phone: "555 010 4410" };
    ok(await careRecipientDetailsService.updateOutsideContacts(s.owner.ctx, s.groupId, [rosa]));
    ok(
      await emergencyContactService.setOrder(s.owner.ctx, s.groupId, [
        { kind: "member", userId: s.caretaker.user.id },
        { kind: "member", userId: s.admin.user.id },
        { kind: "outside", id: rosa.id },
      ]),
    );
    ok(await emergencyContactService.setPrimary(s.owner.ctx, s.groupId, s.caretaker.user.id));

    // The group's own number went, and the account has none to show instead.
    const cleared = ok(
      await memberSharingService.updateDetails(s.owner.ctx, s.groupId, s.caretaker.user.id, { phones: [] }),
    );
    expect(cleared.droppedFromEmergencyList).toBe(true);
    const caretaker = await s.membership(s.caretaker.user.id);
    expect([caretaker.emergencyRank, caretaker.isPrimaryContact]).toEqual([null, false]);
    // Managers' note: when they fell off, until a manager saves the list again.
    expect(caretaker.emergencyDroppedAt).not.toBeNull();
    expect((await s.membership(s.admin.user.id)).emergencyRank).toBe(1);
    expect((await s.membership(s.admin.user.id)).emergencyDroppedAt).toBeNull();
    const details = ok(await careRecipientDetailsService.get(s.owner.ctx, s.groupId));
    expect(details.outsideContacts[0]?.emergencyRank).toBe(2);

    // Clearing the phone itself on the account does the same.
    const emptied = ok(await userContactService.update(s.admin.ctx, { phones: [] }));
    expect(emptied.droppedFromEmergencyLists).toEqual([s.groupId]);
    expect((await s.membership(s.admin.user.id)).emergencyRank).toBeNull();
    expect((await s.membership(s.admin.user.id)).emergencyDroppedAt).not.toBeNull();

    // Saving the list answers the notes.
    ok(await emergencyContactService.setOrder(s.owner.ctx, s.groupId, [{ kind: "outside", id: rosa.id }]));
    for (const who of [s.caretaker, s.admin])
      expect((await s.membership(who.user.id)).emergencyDroppedAt).toBeNull();
  });
});

describe("members' contact details", () => {
  it("are their own: nobody else reads user_contact", async () => {
    const s = await setup();
    ok(await userContactService.update(s.caretaker.ctx, { phones: [PHONE], address: "1 Example Way" }));
    expect(ok(await userContactService.get(s.caretaker.ctx))).toMatchObject({ address: "1 Example Way" });
    expect(ok(await userContactService.get(s.owner.ctx))).toEqual({
      phones: [],
      contactEmail: null,
      address: null,
      agreed: false,
    });
    for (const who of [s.owner, s.viewer]) {
      const rows = ok(await userContactModel.list({ ...who.ctx, filter: {} }));
      expect(rows.data.map((r) => r.userId)).not.toContain(s.caretaker.user.id);
    }
  });

  it("show in a group only what their owner ticked for it, whatever an older app agrees to", async () => {
    const s = await setup();
    const { group: other } = await createGroup(s.owner, [{ user: s.caretaker.user, role: "caretaker" }]);
    const account = { phones: [PHONE], contactEmail: "c@example.com", address: "Old Street" };
    const first = ok(await userContactService.update(s.caretaker.ctx, { ...account, agreed: true }));
    expect(first.agreed).toBe(false);
    expect(await s.shareOf(s.caretaker.user.id)).toBeNull();

    await s.ticked(s.caretaker, ["address"]);
    expect(ok(await userContactService.get(s.caretaker.ctx)).agreed).toBe(true);
    expect(await s.shareOf(s.caretaker.user.id)).toMatchObject({ address: "Old Street", phones: null });
    // A later change follows where it's shown, and shows nothing more.
    ok(await userContactService.update(s.caretaker.ctx, { address: "New Street" }));
    expect(await s.shareOf(s.caretaker.user.id)).toMatchObject({ address: "New Street", phones: null });
    expect(await s.shareOf(s.caretaker.user.id, other.id)).toBeNull();

    await s.ticked(s.caretaker, ["address", "phones"]);
    expect(await s.shareOf(s.caretaker.user.id)).toMatchObject({ phones: [PHONE], email: null });
    expect(await s.shareOf(s.caretaker.user.id, other.id)).toBeNull();
    // Every member reads it, the viewer included; an outsider doesn't.
    const read = async (who: typeof s.viewer) =>
      ok(
        await memberContactShareModel.get({
          ...who.ctx,
          filter: {
            groupId: { type: "eq", value: s.groupId },
            userId: { type: "eq", value: s.caretaker.user.id },
          },
        }),
      );
    expect(await read(s.viewer)).toMatchObject({ phones: [PHONE] });
    expect(await read(s.outsider)).toBeNull();

    // Unticked, it's hidden again; only a member has ticks to set.
    await s.ticked(s.caretaker, []);
    expect(await s.shareOf(s.caretaker.user.id)).toBeNull();
    expect(codeOf(await memberSharingService.setSharedFields(s.outsider.ctx, s.groupId, ["phones"]))).toBe(
      "memberSharingService:notFound",
    );
  });

  it("don't show in a group joined or started later until they're ticked for it", async () => {
    const s = await setup();
    await s.sharePhone(s.caretaker);
    const { group: later } = await createGroup(s.owner, [{ user: s.caretaker.user, role: "caretaker" }]);
    const { group: started } = await createGroup(s.caretaker, []);
    for (const group of [later, started]) expect(await s.shareOf(s.caretaker.user.id, group.id)).toBeNull();
  });

  it("take a member off the emergency list when their phone is unticked", async () => {
    const s = await setup();
    await s.sharePhone(s.caretaker);
    ok(
      await emergencyContactService.setOrder(s.owner.ctx, s.groupId, [
        { kind: "member", userId: s.caretaker.user.id },
      ]),
    );
    expect(await s.ticked(s.caretaker, ["email"])).toMatchObject({ droppedFromEmergencyList: true });
    expect((await s.membership(s.caretaker.user.id)).emergencyRank).toBeNull();
  });

  it("disappear from a group when the member leaves, or is removed", async () => {
    const s = await setup();
    await s.sharePhone(s.caretaker);
    await s.sharePhone(s.viewer);
    expect(await s.shareOf(s.caretaker.user.id)).not.toBeNull();

    ok(await careGroupMemberService.leave(s.caretaker.ctx, s.groupId));
    expect(await s.shareOf(s.caretaker.user.id)).toBeNull();

    const viewer = await s.membership(s.viewer.user.id);
    ok(await careGroupMemberService.remove(s.owner.ctx, viewer.id));
    expect(await s.shareOf(s.viewer.user.id)).toBeNull();
  });

  it("take the group's own with them when the member leaves", async () => {
    const s = await setup();
    const { id } = s.caretaker.user;
    ok(await userContactService.update(s.caretaker.ctx, { phones: [PHONE] }));
    ok(await memberSharingService.updateDetails(s.owner.ctx, s.groupId, id, { phones: [GROUP_PHONE] }));
    const membership = await s.membership(id);
    ok(await careGroupMemberService.leave(s.caretaker.ctx, s.groupId));
    expect(await s.shareOf(id)).toBeNull();
    expect(ok(await memberContactNoticeModel.getById(membership.id, system))).toBeNull();

    ok(
      await careGroupMemberService.create(s.owner.ctx, { groupId: s.groupId, userId: id, role: "caretaker" }),
    );
    expect(await s.membership(id)).toMatchObject({ contactPhones: null, relationship: null });
    expect(await s.shareOf(id)).toBeNull();
  });
});

describe("a member's details for one group", () => {
  const details = (s: Awaited<ReturnType<typeof setup>>, who: { ctx: typeof s.owner.ctx }, input: object) =>
    memberSharingService.updateDetails(who.ctx, s.groupId, s.caretaker.user.id, input);

  it("are written by owners, admins and the member, and win over the account's in that group alone", async () => {
    const s = await setup();
    const { group: other } = await createGroup(s.owner, [{ user: s.caretaker.user, role: "caretaker" }]);
    await s.sharePhone(s.caretaker);
    await s.ticked(s.caretaker, ["phones"], other.id);

    const saved = ok(await details(s, s.owner, { relationship: "Son", phones: [GROUP_PHONE] }));
    expect(saved).toMatchObject({ relationship: "Son", phones: [GROUP_PHONE], email: null });
    expect(await s.shareOf(s.caretaker.user.id)).toMatchObject({ phones: [GROUP_PHONE] });
    expect(await s.shareOf(s.caretaker.user.id, other.id)).toMatchObject({ phones: [PHONE] });
    expect(ok(await userContactService.get(s.caretaker.ctx)).phones).toEqual([PHONE]);

    ok(await details(s, s.admin, { address: "1 Example Way" }));
    ok(await details(s, s.caretaker, { relationship: "Nephew", email: "c@example.com" }));
    expect(await s.membership(s.caretaker.user.id)).toMatchObject({
      relationship: "Nephew",
      contactPhones: [GROUP_PHONE],
      contactEmail: "c@example.com",
      contactAddress: "1 Example Way",
    });

    // Removed, the account's shows again.
    expect(ok(await details(s, s.admin, { phones: [] })).share).toMatchObject({ phones: [PHONE] });
  });

  it("are edited by caretakers but not an admin's, by viewers only their own, and not-found outside the group", async () => {
    const s = await setup();
    const of = (who: { ctx: typeof s.owner.ctx }, userId: string) =>
      memberSharingService.updateDetails(who.ctx, s.groupId, userId, { relationship: "Son" });
    expect(codeOf(await of(s.caretaker, s.viewer.user.id))).toBe("ok");
    expect(codeOf(await of(s.caretaker, s.admin.user.id))).toBe("memberSharingService:notAllowed");
    expect(codeOf(await of(s.viewer, s.owner.user.id))).toBe("memberSharingService:notAllowed");
    expect(codeOf(await of(s.outsider, s.viewer.user.id))).toBe("memberSharingService:notFound");
    expect(codeOf(await of(s.outsider, s.outsider.user.id))).toBe("memberSharingService:notFound");
    expect(codeOf(await of(s.owner, s.outsider.user.id))).toBe("memberSharingService:notFound");
    // Nor around the service.
    expect(
      codeOf(
        await careGroupMemberModel.update({
          ...s.owner.ctx,
          filter: { userId: { type: "eq", value: s.viewer.user.id } },
          data: { contactEmail: "v@example.com" },
        }),
      ),
    ).toBe("permissions:fieldUnauthorized");
  });

  it("make a member with no number of their own an emergency contact", async () => {
    const s = await setup();
    ok(await details(s, s.owner, { phones: [GROUP_PHONE] }));
    ok(
      await emergencyContactService.setOrder(s.owner.ctx, s.groupId, [
        { kind: "member", userId: s.caretaker.user.id },
      ]),
    );
    expect((await s.membership(s.caretaker.user.id)).emergencyRank).toBe(1);
  });
});

describe("a first contact save made while its owner ticks a group to see it", () => {
  it("is shown to that group", async () => {
    const s = await setup();
    const { id } = s.viewer.user;
    // Holding their contact details makes both wait, the tick set but not committed.
    const gate = await getDb().$client.connect();
    const key = `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`;
    try {
      await gate.query("BEGIN");
      await gate.query(key, [`user_contact:${id}`]);
      const both = Promise.all([
        s.ticked(s.viewer, ["phones"]),
        userContactService.update(s.viewer.ctx, { phones: [PHONE] }),
      ]);
      await vi.waitFor(
        async () => {
          const { rowCount } = await getDb().$client.query(
            `SELECT 1 FROM pg_stat_activity
             WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0`,
          );
          expect(rowCount).toBe(2);
        },
        { timeout: 10_000, interval: 10 },
      );
      await gate.query("ROLLBACK");
      for (const done of await both) ok<unknown>(done);
    } finally {
      await gate.query("ROLLBACK").catch(() => undefined);
      gate.release();
    }
    expect(await s.shareOf(id)).toMatchObject({ phones: [PHONE] });
  });
});

describe("the notice that a group detail differs from the account's", () => {
  const start = async () => {
    const s = await setup();
    const { id } = s.caretaker.user;
    const set = async (who: { ctx: typeof s.owner.ctx }, input: object) =>
      ok(await memberSharingService.updateDetails(who.ctx, s.groupId, id, input));
    const open = async (groupId = s.groupId) =>
      ok(await memberSharingService.contactNotices(s.caretaker.ctx, groupId)).map((n) => n.field);
    const answer = async (choice: "account" | "copy" | "leave", groupValue: ContactPhone[] = [GROUP_PHONE]) =>
      ok(
        await memberSharingService.answerContactNotice(s.caretaker.ctx, s.groupId, {
          field: "phones",
          choice,
          groupValue,
        }),
      );
    return { ...s, id, set, open, answer };
  };

  it("opens for someone else's different value, not for the member's own, and tells nobody else", async () => {
    const s = await start();
    ok(await userContactService.update(s.caretaker.ctx, { phones: [PHONE], contactEmail: "c@example.com" }));
    await s.set(s.caretaker, { phones: [GROUP_PHONE] });
    expect(await s.open()).toEqual([]);

    const told = await s.set(s.owner, { phones: [{ label: "Work", number: "555 010 3003" }] });
    expect(ok(await memberSharingService.contactNotices(s.caretaker.ctx, s.groupId))).toEqual([
      { field: "phones", group: [{ label: "Work", number: "555 010 3003" }], account: [PHONE] },
    ]);
    // The owner's own answer and reads say nothing of the hidden account.
    expect(JSON.stringify(told)).not.toContain(PHONE.number);
    expect(Object.keys(told).sort()).toEqual(
      [
        "address",
        "droppedFromEmergencyList",
        "email",
        "groupId",
        "phones",
        "relationship",
        "share",
        "userId",
      ].sort(),
    );
    expect(ok(await memberSharingService.contactNotices(s.owner.ctx, s.groupId))).toEqual([]);
    expect(isError(await memberContactNoticeModel.list({ ...s.owner.ctx, filter: {} }))).toBe(true);

    // The member's own change answers it.
    await s.set(s.caretaker, { phones: [GROUP_PHONE] });
    expect(await s.open()).toEqual([]);
    // A removed value too.
    await s.set(s.admin, { email: "other@example.com" });
    expect(await s.open()).toEqual(["email"]);
    await s.set(s.admin, { email: "" });
    expect(await s.open()).toEqual([]);
  });

  it("doesn't open for an account that was empty or the same then and changed later", async () => {
    const s = await start();
    await s.set(s.owner, { phones: [GROUP_PHONE], email: "C@example.com" });
    ok(await userContactService.update(s.caretaker.ctx, { phones: [PHONE], contactEmail: "c@example.com" }));
    expect(await s.open()).toEqual([]);
    await s.set(s.owner, { email: "c@example.com" });
    ok(await userContactService.update(s.caretaker.ctx, { contactEmail: "new@example.com" }));
    // Saving the same again changes nothing.
    await s.set(s.owner, { phones: [GROUP_PHONE], email: "c@example.com" });
    expect(await s.open()).toEqual([]);
  });

  it("answered with the account's, shows it in this group from then on", async () => {
    const s = await start();
    const { group: other } = await createGroup(s.owner, [{ user: s.caretaker.user, role: "caretaker" }]);
    ok(await userContactService.update(s.caretaker.ctx, { phones: [PHONE], contactEmail: "c@example.com" }));
    await s.set(s.owner, { phones: [GROUP_PHONE] });
    expect(await s.answer("account")).toEqual({ answered: true, notices: [] });
    expect((await s.membership(s.id)).contactPhones).toBeNull();
    expect(await s.shareOf(s.id)).toMatchObject({ phones: [PHONE], email: null });
    expect(await s.shareOf(s.id, other.id)).toBeNull();
  });

  it("answered by copying, changes the account without showing it to a group that couldn't see it", async () => {
    const s = await start();
    const { group: other } = await createGroup(s.owner, [{ user: s.caretaker.user, role: "caretaker" }]);
    const { group: seeing } = await createGroup(s.owner, [{ user: s.caretaker.user, role: "caretaker" }]);
    ok(await userContactService.update(s.caretaker.ctx, { phones: [PHONE] }));
    await s.ticked(s.caretaker, ["phones"], seeing.id);
    await s.set(s.owner, { phones: [GROUP_PHONE] });
    expect((await s.answer("copy")).answered).toBe(true);
    expect(ok(await userContactService.get(s.caretaker.ctx))).toMatchObject({ phones: [GROUP_PHONE] });
    expect(await s.shareOf(s.id, other.id)).toBeNull();
    expect(await s.shareOf(s.id, seeing.id)).toMatchObject({ phones: [GROUP_PHONE] });
  });

  it("left alone, stays closed until someone else changes the group's value again", async () => {
    const s = await start();
    ok(await userContactService.update(s.caretaker.ctx, { phones: [PHONE] }));
    await s.set(s.owner, { phones: [GROUP_PHONE] });
    expect((await s.answer("leave")).answered).toBe(true);
    ok(
      await userContactService.update(s.caretaker.ctx, {
        phones: [{ label: "New", number: "555 010 4004" }],
      }),
    );
    expect(await s.open()).toEqual([]);
    await s.set(s.admin, { phones: [{ label: "Work", number: "555 010 3003" }] });
    expect(await s.open()).toEqual(["phones"]);
  });

  it("settled on the account, stays closed for a later change of the member's own", async () => {
    const s = await start();
    const account = async (phones: ContactPhone[]) =>
      ok(await userContactService.update(s.caretaker.ctx, { phones }));
    for (const settled of [[GROUP_PHONE], []]) {
      await account([PHONE]);
      await s.set(s.owner, { phones: [{ label: "Work", number: "555 010 3003" }] });
      await s.set(s.owner, { phones: [GROUP_PHONE] });
      expect(await s.open()).toEqual(["phones"]);
      await account(settled);
      await account([{ label: "New", number: "555 010 4004" }]);
      expect(await s.open()).toEqual([]);
    }
  });

  it("left alone, stays closed when someone else only rewrites the same number", async () => {
    const s = await start();
    ok(await userContactService.update(s.caretaker.ctx, { phones: [PHONE] }));
    await s.set(s.owner, { phones: [GROUP_PHONE] });
    await s.answer("leave");
    const digits = GROUP_PHONE.number.replace(/\D/g, "");
    await s.set(s.admin, { phones: [{ label: "Work", number: digits }] });
    expect(await s.open()).toEqual([]);
  });

  it("writes nothing for an answer to a value that has changed since", async () => {
    const s = await start();
    ok(await userContactService.update(s.caretaker.ctx, { phones: [PHONE] }));
    await s.set(s.owner, { phones: [{ label: "Work", number: "555 010 3003" }] });
    const stale = await s.answer("copy", [GROUP_PHONE]);
    expect(stale).toMatchObject({ answered: false, notices: [{ group: [{ number: "555 010 3003" }] }] });
    expect(ok(await userContactService.get(s.caretaker.ctx)).phones).toEqual([PHONE]);
    expect(await s.open()).toEqual(["phones"]);
  });
});
