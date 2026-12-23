import type { ProviderCreateInput, ProviderUpdateInput, Tx } from "../db";

import { describe, expect, it, vi } from "vitest";
import { createGroup, createUser, createWorld, ok, system } from "../../test/fixtures";
import { getDb, withTransaction } from "../db";
import { entryMemberId, memberContactId } from "../db/schema";
import { isError } from "../errors";
import { providers } from "../i18n";
import { serverWords } from "../i18n/server";
import { careGroupMemberModel, memberContactShareModel, providerModel, userModel } from "../models";
import {
  accountDeletionService,
  appointmentSeriesService,
  careGroupMemberService,
  contactMemberService,
  entryMemberService,
  entryNeedService,
  memberSharingService,
  providerService,
  seriesRoleService,
  timelineEntryService,
  todoService,
  userContactService,
} from ".";

// A saved person linked to a member: who may link, what the group then sees
// of the member, and what leaving, joining again and deleting the account do.

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
const mobile = (number: string) => [{ label: "Mobile", number }];
const SAVED = mobile("(555) 010-7001");
const OWN = mobile("(555) 010-7002");
const ACCOUNT = mobile("(555) 010-7003");

/** What `second` answers when it starts, and waits, while `first` is done but not committed. */
const waiting = async (first: (tx: Tx) => Promise<unknown>, second: () => Promise<unknown>) => {
  const { result } = ok(
    await withTransaction(async (tx) => {
      ok<unknown>(await first(tx));
      const result = second();
      await vi.waitFor(
        async () => {
          const { rowCount } = await getDb().$client.query(
            `SELECT 1 FROM pg_stat_activity
             WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0`,
          );
          expect(rowCount).toBe(1);
        },
        { timeout: 10_000, interval: 10 },
      );
      return { result };
    }),
  );
  return codeOf(await result);
};

const setup = async () => {
  const w = await createWorld({ extras: ["outsider"] });
  const { groupId } = w;
  const save = async (input: Partial<ProviderCreateInput> = {}, inGroup = groupId) => {
    const row = ok(
      await providerService.create(system, {
        groupId: inGroup,
        type: "friend",
        name: "Dee W.",
        phones: SAVED,
        ...input,
      }),
    );
    if (!row) throw new Error("no contact");
    return row.id;
  };
  const link = (contactId: string, who = w.u.viewer, by = w.u.admin) =>
    contactMemberService.link(by.ctx, { groupId, contactId, userId: who.user.id });
  const unlink = (contactId: string, by = w.u.admin) =>
    contactMemberService.unlink(by.ctx, { groupId, contactId });
  const seen = async (who = w.u.viewer) => {
    const share = ok(
      await memberContactShareModel.get({
        ...system,
        filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: who.user.id } },
      }),
    );
    return share && { phones: share.phones, email: share.email, address: share.address };
  };
  const contact = async (id: string) => ok(await providerModel.getById(id, system));
  return { ...w, save, link, unlink, seen, contact };
};

describe("linking a saved person to a member", () => {
  it("fills only what the group didn't see, and unlinking gives back what was there", async () => {
    const s = await setup();
    const dee = await s.save({ email: "dee@example.com" });
    const { viewer } = s.u;
    ok(await memberSharingService.updateDetails(s.u.owner.ctx, s.groupId, viewer.user.id, { phones: OWN }));
    const before = await s.seen();

    ok(await s.link(dee));
    expect(await s.seen()).toEqual({ phones: OWN, email: "dee@example.com", address: null });
    // Again: the same answer, nothing changed.
    ok(await s.link(dee));

    ok(await s.unlink(dee));
    expect(await s.seen()).toEqual(before);
    expect(await s.contact(dee)).toMatchObject({ memberUserId: null, phones: SAVED });
  });

  it("is refused to a caretaker, and for a place, a deleted, a linked and another group's contact", async () => {
    const s = await setup();
    const { caretaker, viewer, outsider, owner } = s.u;
    const dee = await s.save();
    expect(codeOf(await s.link(dee, viewer, caretaker))).toBe("contactMemberService:notAllowed");
    expect(codeOf(await s.link(dee, viewer, outsider))).toBe("contactMemberService:notFound");
    expect(codeOf(await s.link(dee, outsider))).toBe("contactMemberService:notMember");
    expect(codeOf(await s.link(await s.save({ type: "practice" })))).toBe("contactMemberService:notPerson");

    const gone = await s.save();
    ok(await providerService.remove(owner.ctx, gone));
    expect(codeOf(await s.link(gone))).toBe("contactMemberService:contactNotFound");
    const { group: other } = await createGroup(owner);
    expect(codeOf(await s.link(await s.save({}, other.id)))).toBe("contactMemberService:contactNotFound");

    ok(await s.link(dee, caretaker));
    expect(codeOf(await s.link(dee, viewer))).toBe("contactMemberService:taken");
    expect(codeOf(await s.unlink(dee, caretaker))).toBe("contactMemberService:notAllowed");
    // Deleting it would drop what the member was given.
    expect(codeOf(await providerService.remove(owner.ctx, dee))).toBe("providerService:linkedToMember");
    expect(codeOf(await providerService.removeMany(owner.ctx, s.groupId, [dee]))).toBe(
      "providerService:linkedToMember",
    );
  });

  it("tells the member, and nobody else, of a detail that differs from their account's", async () => {
    const s = await setup();
    const { viewer, admin } = s.u;
    ok(await userContactService.update(viewer.ctx, { phones: ACCOUNT }));
    ok(await s.link(await s.save()));
    const notices = ok(await memberSharingService.contactNotices(viewer.ctx, s.groupId));
    expect(notices).toEqual([{ field: "phones", group: SAVED, account: ACCOUNT }]);
    expect(ok(await memberSharingService.contactNotices(admin.ctx, s.groupId))).toEqual([]);

    // Their account's, here: it wins over the saved one from now on.
    ok(
      await memberSharingService.answerContactNotice(viewer.ctx, s.groupId, {
        field: "phones",
        choice: "account",
        groupValue: SAVED,
      }),
    );
    expect((await s.seen())?.phones).toEqual(ACCOUNT);
    expect(ok(await memberSharingService.contactNotices(viewer.ctx, s.groupId))).toEqual([]);
  });

  it("clears a detail on the contact when it's cleared for the member, and edits follow", async () => {
    const s = await setup();
    const { viewer, owner } = s.u;
    const dee = await s.save({ email: "dee@example.com" });
    ok(await s.link(dee));
    ok(await providerService.update(owner.ctx, dee, { email: "dee.w@example.com" }));
    expect((await s.seen())?.email).toBe("dee.w@example.com");

    const saved = ok(
      await memberSharingService.updateDetails(viewer.ctx, s.groupId, viewer.user.id, { phones: [] }),
    );
    expect(saved).toMatchObject({ phones: null, email: "dee.w@example.com" });
    expect(await s.contact(dee)).toMatchObject({ phones: [], email: "dee.w@example.com" });
    expect((await s.seen())?.phones).toBeNull();
  });

  it("tells the member when someone's edit of the contact makes it differ, only of what changed, and never of their own", async () => {
    const s = await setup();
    const { viewer, owner } = s.u;
    ok(await userContactService.update(viewer.ctx, { phones: ACCOUNT, contactEmail: "me@example.com" }));
    const dee = await s.save();
    ok(await s.link(dee));
    const open = async () =>
      ok(await memberSharingService.contactNotices(viewer.ctx, s.groupId)).map((n) => n.field);
    const answer = { field: "phones", choice: "leave", groupValue: SAVED } as const;
    ok(await memberSharingService.answerContactNotice(viewer.ctx, s.groupId, answer));
    expect(await open()).toEqual([]);

    ok(await providerService.update(owner.ctx, dee, { email: "dee@example.com", phones: SAVED }));
    expect(await open()).toEqual(["email"]);
    // An answer they gave stands until that number changes too.
    ok(await providerService.update(owner.ctx, dee, { phones: OWN }));
    expect(await open()).toEqual(["phones", "email"]);
  });

  it("follows the link's rules in an edit that was waiting while it was linked", async () => {
    const s = await setup();
    const { viewer, owner, admin } = s.u;
    ok(await userContactService.update(viewer.ctx, { phones: SAVED }));
    const during = async (contactId: string, edit: ProviderUpdateInput) =>
      waiting(
        (tx) =>
          contactMemberService.link(
            { ...admin.ctx, tx },
            { groupId: s.groupId, contactId, userId: viewer.user.id },
          ),
        () => providerService.update(owner.ctx, contactId, edit),
      );
    const open = async () =>
      ok(await memberSharingService.contactNotices(viewer.ctx, s.groupId)).map((n) => n.field);

    const dee = await s.save();
    expect(await during(dee, { type: "practice" })).toBe("providerService:linkedToMember");
    expect(await open()).toEqual([]);
    ok(await s.unlink(dee));
    expect(await during(dee, { phones: OWN })).toBe("ok");
    expect(await open()).toEqual(["phones"]);
    expect((await s.seen())?.phones).toEqual(OWN);
  });

  it("never gets back what was cleared or added while an edit of something else waited", async () => {
    const s = await setup();
    const { viewer, owner } = s.u;
    const dee = await s.save({ email: "dee@example.com", address: "1 Elm St" });
    ok(await s.link(dee));
    const rename = (id: string) => () => providerService.update(owner.ctx, id, { name: "Dee Renamed" });
    const cleared = { name: "Dee Renamed", phones: [], email: null, address: null, memberUserId: null };
    expect(
      await waiting(
        (tx) => accountDeletionService.deleteAccount(tx, { userId: viewer.user.id, actorId: viewer.user.id }),
        rename(dee),
      ),
    ).toBe("ok");
    expect(await s.contact(dee)).toMatchObject(cleared);

    // One linked to nobody keeps a phone given meanwhile.
    const gus = await s.save({ phones: [] });
    expect(
      await waiting((tx) => providerService.update({ ...owner.ctx, tx }, gus, { phones: OWN }), rename(gus)),
    ).toBe("ok");
    expect(await s.contact(gus)).toMatchObject({ name: "Dee Renamed", phones: OWN });
  });

  it("leaves no hours on a place that became a person while an edit of them waited", async () => {
    const s = await setup();
    const { owner } = s.u;
    const clinic = await s.save({ type: "practice", hours: "9 to 5" });
    expect(
      await waiting(
        (tx) => providerService.update({ ...owner.ctx, tx }, clinic, { type: "person" }),
        () => providerService.update(owner.ctx, clinic, { hours: "10 to 4" }),
      ),
    ).toBe("ok");
    expect(await s.contact(clinic)).toMatchObject({ type: "person", hours: null });
  });

  it("isn't linked by an admin removed or demoted while it waited", async () => {
    const s = await setup();
    const { admin, owner } = s.u;
    const dee = await s.save();
    const members = ok(
      await careGroupMemberModel.list({
        ...system,
        filter: { groupId: { type: "eq", value: s.groupId }, userId: { type: "eq", value: admin.user.id } },
      }),
    );
    const { id } = members.data[0]!;
    const demote = (tx: Tx) =>
      careGroupMemberService.updateRole({ ...owner.ctx, tx }, { id, role: "caretaker" });
    expect(await waiting(demote, () => s.link(dee))).toBe("contactMemberService:notAllowed");
    expect((await s.contact(dee))?.memberUserId).toBeNull();
  });

  it("can't become a place while linked", async () => {
    const s = await setup();
    const dee = await s.save();
    ok(await s.link(dee));
    const change = () => providerService.update(s.u.owner.ctx, dee, { type: "practice" });
    expect(codeOf(await change())).toBe("providerService:linkedToMember");
    ok(await s.unlink(dee));
    ok(await change());
  });

  it("keeps a contact who is an admin from a caretaker's edit", async () => {
    const s = await setup();
    const dee = await s.save();
    ok(await s.link(dee, s.u.admin));
    expect(codeOf(await providerService.update(s.u.caretaker.ctx, dee, { phones: OWN }))).toBe(
      "permissions:unauthorized",
    );
    ok(await s.unlink(dee));
    ok(await providerService.update(s.u.caretaker.ctx, dee, { phones: OWN }));
  });
});

describe("what a saved person linked to a member has", () => {
  it("is the member's to tick, steps and all, and to claim; unlinking gives it back", async () => {
    const s = await setup();
    const { owner, viewer } = s.u;
    const dee = await s.save();
    const make = async (title: string, parentId?: string) =>
      ok(await todoService.create(owner.ctx, { groupId: s.groupId, title, contactId: dee, parentId }))!.id;
    const [parent, other] = [await make("Pack for the stay"), await make("Water the ferns")];
    const step = await make("Pack the slippers", parent);
    expect(codeOf(await todoService.complete(viewer.ctx, step))).not.toBe("ok");
    ok(await s.link(dee));

    // Theirs already: nothing is written.
    expect(ok(await todoService.claim(viewer.ctx, other))).toMatchObject({ contactId: dee, claimed: false });
    ok(await todoService.complete(viewer.ctx, step));
    expect(ok(await todoService.complete(viewer.ctx, parent))).toMatchObject({ doneBy: viewer.user.id });

    ok(await s.unlink(dee));
    expect(codeOf(await todoService.complete(viewer.ctx, other))).not.toBe("ok");
    expect(ok(await todoService.getById(owner.ctx, other))).toMatchObject({
      assigneeId: null,
      contactId: dee,
    });
  });

  it("counts as the member's when they take a role they have, on one visit or every one", async () => {
    const s = await setup();
    const { owner, viewer, caretaker } = s.u;
    const { groupId } = s;
    const dee = await s.save();
    const series = ok(
      await appointmentSeriesService.create(owner.ctx, {
        groupId,
        kind: "event",
        rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TU",
        startsOn: "2027-11-16",
        startTime: "09:00",
        timeZone: "America/Los_Angeles",
        title: "Dialysis",
        durationMinutes: 240,
        toppedUpThrough: "2027-11-16",
      }),
    );
    const visit = ok(
      await timelineEntryService.create(owner.ctx, {
        groupId,
        kind: "event",
        title: "Eye exam",
        occurredAt: "2027-11-17T18:00:00.000Z",
        timeZone: "America/Los_Angeles",
      } as never),
    )!;
    const on = { groupId, seriesId: series.id, role: "driver" as const };
    ok(await seriesRoleService.needEveryVisit(owner.ctx, on));
    ok(await seriesRoleService.putOnEveryVisit(owner.ctx, { ...on, contactId: dee }));
    const here = { groupId, entryId: visit.id, role: "driver" as const };
    ok(await entryNeedService.need(owner.ctx, here));
    ok(await entryMemberService.link(owner.ctx, { ...here, contactId: dee }));
    const claim = (who: typeof viewer) =>
      entryMemberService.claim(who.ctx, { ...here, id: entryMemberId(visit.id, "driver", who.user.id) });
    const everyVisit = (who: typeof viewer) =>
      seriesRoleService.putOnEveryVisit(who.ctx, { ...on, userId: who.user.id });
    expect(codeOf(await claim(viewer))).toBe("entryMemberService:taken");
    expect(codeOf(await everyVisit(viewer))).toBe("seriesRoleService:taken");

    ok(await s.link(dee));
    expect(ok(await claim(viewer))).toMatchObject({ contactId: dee, userId: null });
    expect(ok(await everyVisit(viewer))).toMatchObject({ contactId: dee, userId: null });
    expect(codeOf(await claim(caretaker))).toBe("entryMemberService:taken");
    expect(codeOf(await everyVisit(caretaker))).toBe("seriesRoleService:taken");

    ok(await s.unlink(dee));
    expect(codeOf(await claim(viewer))).toBe("entryMemberService:taken");
    expect(codeOf(await everyVisit(viewer))).toBe("seriesRoleService:taken");
  });
});

describe("a linked member who goes", () => {
  it("leaves the contact as it was saved, and is linked again on joining again", async () => {
    const s = await setup();
    const { viewer, caretaker } = s.u;
    const dee = await s.save();
    ok(await s.link(dee));
    ok(await careGroupMemberService.leave(viewer.ctx, s.groupId));
    expect(await s.contact(dee)).toMatchObject({ phones: SAVED, memberUserId: viewer.user.id });
    expect(await s.seen()).toBeNull();

    ok(
      await careGroupMemberService.create(system, {
        groupId: s.groupId,
        userId: viewer.user.id,
        role: "viewer",
      }),
    );
    expect((await s.seen())?.phones).toEqual(SAVED);

    // Someone who left may be linked to another member.
    ok(await careGroupMemberService.leave(viewer.ctx, s.groupId));
    ok(await s.link(dee, caretaker));
    expect((await s.seen(caretaker))?.phones).toEqual(SAVED);
  });

  it("shows the group what an edit under way as they join again saves, not what it replaces", async () => {
    const s = await setup();
    const { viewer, owner } = s.u;
    const dee = await s.save();
    ok(await s.link(dee));
    ok(await careGroupMemberService.leave(viewer.ctx, s.groupId));
    const membership = { groupId: s.groupId, userId: viewer.user.id, role: "viewer" as const };
    expect(
      await waiting(
        (tx) => providerService.update({ ...owner.ctx, tx }, dee, { phones: OWN }),
        () => careGroupMemberService.create(system, membership),
      ),
    ).toBe("ok");
    expect((await s.seen())?.phones).toEqual(OWN);
  });

  it("clears how to reach them when the account goes, in a group left earlier too", async () => {
    const s = await setup();
    const { viewer } = s.u;
    const second = await createUser("second");
    const { group: left } = await createGroup(second, [{ user: viewer.user, role: "viewer" }]);
    const details = {
      phones: SAVED,
      email: "dee@example.com",
      address: "1 Example Way",
      specialty: "Friend",
    };
    const here = await s.save(details);
    const there = await s.save(details, left.id);
    ok(await s.link(here));
    ok(
      await contactMemberService.link(second.ctx, {
        groupId: left.id,
        contactId: there,
        userId: viewer.user.id,
      }),
    );
    ok(await careGroupMemberService.leave(viewer.ctx, left.id));

    ok(
      await withTransaction((tx) =>
        accountDeletionService.deleteAccount(tx, { userId: viewer.user.id, actorId: viewer.user.id }),
      ),
    );
    for (const id of [here, there])
      expect(await s.contact(id)).toMatchObject({
        name: "Dee W.",
        specialty: "Friend",
        phones: [],
        email: null,
        address: null,
        memberUserId: null,
      });
  });

  it("takes their name off a contact the app made for them, in their language, and keeps one the group saved", async () => {
    const s = await setup();
    const { viewer, owner } = s.u;
    const saved = await s.save();
    ok(await s.link(saved));
    const id = memberContactId(s.groupId, viewer.user.id);
    const put = { id, groupId: s.groupId, type: "person" as const, name: "Vi Viewer" };
    ok(await providerService.upsert(owner.ctx, { ...put, memberUserId: viewer.user.id }));
    ok(
      await userModel.update({
        ...system,
        filter: { id: { type: "eq", value: viewer.user.id } },
        data: { preferences: { language: "es" } },
      }),
    );
    ok(
      await withTransaction((tx) =>
        accountDeletionService.deleteAccount(tx, { userId: viewer.user.id, actorId: viewer.user.id }),
      ),
    );
    const words = serverWords("es").of(providers)("linked.formerMember");
    expect(await s.contact(id)).toMatchObject({ name: words, memberUserId: null });
    expect(words).not.toBe("Former member");
    expect(await s.contact(saved)).toMatchObject({ name: "Dee W." });
  });
});
