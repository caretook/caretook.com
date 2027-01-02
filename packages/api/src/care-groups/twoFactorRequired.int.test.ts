import type { GroupRoleName } from "@caretook/data";
import type { Api } from "../testing";

import {
  accessCodeService,
  appSettingSchema,
  appSettingService,
  careGroupInviteService,
  careGroupService,
  connectorGrantService,
  getDb,
  symptomTypeService,
  userService,
} from "@caretook/data";
import { setBackgroundRunner } from "@caretook/notifications";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, createWorld, ok, system } from "../../../data/test/fixtures";
import { connectAssistant, enablePasswordSignIn } from "../connectors/testing";
import { clientFor, codesOf, outcomes, putOp, sqliteTime } from "../testing";

// Two-factor sign-in required of a group's owners and admins: which of their
// actions wait for it, and everything that never does. Every test puts the
// setting back. All data is fictional.

const HOUR = 60 * 60 * 1000;
const REFUSED = "FORBIDDEN:twoFactor:required";

const setRequiredFrom = async (ms: number) => {
  await clearRequiredFrom();
  const value = new Date(Date.now() + ms).toISOString();
  await getDb().insert(appSettingSchema).values({ key: "security.twoFactorRequiredFrom", value });
  appSettingService.clearSettingsCache();
};
const clearRequiredFrom = async () => {
  await getDb().delete(appSettingSchema);
  appSettingService.clearSettingsCache();
};
const required = () => setRequiredFrom(-HOUR);

const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(async () => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
  setBackgroundRunner(null);
});
afterEach(clearRequiredFrom);

const newAddress = () => `tf-${randomUUID().slice(0, 8)}@example.com`;

type Person = Awaited<ReturnType<typeof createUser>>;

/** The router as `person` holding `role` in `groupId` (null: in no group). */
const apiAs = (person: Person, groupId: string, role: GroupRoleName | null, twoFactorEnabled = false) =>
  clientFor({ ...person.ctx.authUser, groupRoles: role ? { [groupId]: role } : {}, twoFactorEnabled });

const world = async () => {
  const w = await createWorld({ members: ["admin", "caretaker", "viewer"], extras: ["outsider"] });
  const api = (who: "owner" | "admin" | "caretaker" | "viewer", opts: { twoFactor?: boolean } = {}) =>
    apiAs(w.u[who], w.groupId, who, opts.twoFactor);
  return { ...w, api };
};
type W = Awaited<ReturnType<typeof world>>;

const emailInvite = async (w: W) =>
  ok(
    await careGroupInviteService.createEmail(w.u.owner.ctx, {
      groupId: w.groupId,
      email: newAddress(),
      role: "caretaker",
      attested: true,
    }),
  );
const linkInvite = async (w: W) =>
  ok(await careGroupInviteService.createLink(w.u.owner.ctx, { groupId: w.groupId, role: "viewer" }));

/** The outsider's waiting request to join, through a link. */
const joinRequest = async (w: W) => {
  const { token } = await linkInvite(w);
  await enablePasswordSignIn(w.u.outsider.user.id);
  const api = apiAs(w.u.outsider, w.groupId, null);
  await api.invite.accept({ token, consent: true, legal: true });
  const [request] = await api.joinRequest.mine();
  return { id: request!.id };
};

/** Turns the owners' Assistants switch on, and connects the caretaker's. */
const caretakersGrant = async (w: W) => {
  const filter = { id: { type: "eq" as const, value: w.groupId } };
  ok(await careGroupService.update(w.u.owner.ctx, { filter, data: { connectorsEnabled: true } }));
  await enablePasswordSignIn(w.u.caretaker.user.id);
  await connectAssistant({ email: w.u.caretaker.user.email, groupId: w.groupId });
  const [grant] = ok(await connectorGrantService.listMine(w.u.caretaker.ctx));
  return { grantId: grant!.id };
};

type Waits = {
  /** Sets the action up, and answers how to take it. */
  prepare: (w: W) => Promise<(api: Api) => Promise<unknown>>;
  /** An admin's answer once nothing waits (default "ok"). */
  admin?: string;
  /** A caretaker's answer, date or none (default the ordinary 403). */
  caretaker?: string;
};

const now =
  (act: (api: Api, w: W) => Promise<unknown>) =>
  (w: W): Promise<(api: Api) => Promise<unknown>> =>
    Promise.resolve((api: Api) => act(api, w));

/** An invite a caretaker can't see is a 404 to them. */
const UNSEEN = "NOT_FOUND:careGroupInviteService:notFound";
const OWNER_ONLY = "FORBIDDEN:careGroupService:ownerOnly";
const OWNER_ONLY_ASSISTANTS = "FORBIDDEN:careGroupService:connectorsOwnerOnly";
const OWNER_ONLY_DETAILS = "FORBIDDEN:calendarSettingService:detailsOwnerOnly";

/** Every manager action that waits, by its path. */
const WAITS: Record<string, Waits> = {
  "careGroup.update (name)": {
    prepare: now((api, w) => api.careGroup.update({ groupId: w.groupId, name: "Renamed" })),
  },
  "careGroup.update (easy tiles)": {
    prepare: now((api, w) => api.careGroup.update({ groupId: w.groupId, easyTiles: { mode: "fixed" } })),
  },
  "careGroup.update (Assistants)": {
    prepare: now((api, w) => api.careGroup.update({ groupId: w.groupId, connectorsEnabled: true })),
    admin: OWNER_ONLY_ASSISTANTS,
    caretaker: OWNER_ONLY_ASSISTANTS,
  },
  "booklet.sheetChoice": {
    prepare: now((api, w) => api.booklet.sheetChoice({ groupId: w.groupId })),
    caretaker: "FORBIDDEN:permissions:unauthorized",
  },
  "booklet.saveSheetChoice": {
    prepare: now((api, w) => api.booklet.saveSheetChoice({ groupId: w.groupId, choice: null })),
    caretaker: "FORBIDDEN:permissions:unauthorized",
  },
  "careGroup.changeRole": {
    prepare: now((api, w) =>
      api.careGroup.changeRole({ groupId: w.groupId, userId: w.u.viewer.user.id, role: "caretaker" }),
    ),
  },
  "careGroup.removeMember": {
    prepare: now((api, w) => api.careGroup.removeMember({ groupId: w.groupId, userId: w.u.viewer.user.id })),
  },
  "careGroup.delete": {
    prepare: now((api, w) => api.careGroup.delete({ groupId: w.groupId, confirmName: w.group.name })),
    admin: OWNER_ONLY,
    caretaker: OWNER_ONLY,
  },
  "invite.createEmail": {
    prepare: now((api, w) =>
      api.invite.createEmail({ groupId: w.groupId, email: newAddress(), role: "viewer", attested: true }),
    ),
  },
  "invite.resend": {
    prepare: async (w) => {
      const { id } = (await emailInvite(w)).invite;
      return (api) => api.invite.resend({ id });
    },
    caretaker: UNSEEN,
  },
  "invite.revoke": {
    prepare: async (w) => {
      const { id } = (await emailInvite(w)).invite;
      return (api) => api.invite.revoke({ id });
    },
    caretaker: UNSEEN,
  },
  "invite.createLink": {
    prepare: now((api, w) => api.invite.createLink({ groupId: w.groupId, role: "viewer" })),
  },
  "invite.copyLink": {
    prepare: async (w) => {
      const { id } = (await linkInvite(w)).invite;
      return (api) => api.invite.copyLink({ id });
    },
    caretaker: UNSEEN,
  },
  "joinRequest.approve": {
    prepare: async (w) => {
      const request = await joinRequest(w);
      return (api) => api.joinRequest.approve(request);
    },
    caretaker: "FORBIDDEN:joinRequestService:notAllowed",
  },
  "joinRequest.decline": {
    prepare: async (w) => {
      const request = await joinRequest(w);
      return (api) => api.joinRequest.decline(request);
    },
    caretaker: "FORBIDDEN:joinRequestService:notAllowed",
  },
  "calendars.group.setDetailsAllowed": {
    prepare: now((api, w) => api.calendars.group.setDetailsAllowed({ groupId: w.groupId, allowed: false })),
    admin: OWNER_ONLY_DETAILS,
    caretaker: OWNER_ONLY_DETAILS,
  },
};

describe.each(Object.entries(WAITS))("%s", (_path, { prepare, admin = "ok", caretaker = "FORBIDDEN:" }) => {
  it.each([
    ["owner", "ok"],
    ["admin", admin],
  ] as const)("waits for an %s's two-factor once it's required", async (who, answer) => {
    const w = await world();
    const act = await prepare(w);
    await required();
    expect(await codesOf(act(w.api(who)))).toBe(REFUSED);
    // Refused before anything happened: the same action then goes through.
    expect(await codesOf(act(w.api(who, { twoFactor: true })))).toBe(answer);
  });

  it.each([
    ["owner", "ok"],
    ["admin", admin],
  ] as const)("passes an %s before the date", async (who, answer) => {
    const w = await world();
    const act = await prepare(w);
    await setRequiredFrom(HOUR);
    expect(await codesOf(act(w.api(who)))).toBe(answer);
  });

  it("answers a caretaker as ever", async () => {
    const w = await world();
    const act = await prepare(w);
    expect(await codesOf(act(w.api("caretaker")))).toBe(caretaker);
    await required();
    expect(await codesOf(act(w.api("caretaker")))).toBe(caretaker);
  });
});

describe("careGroup.create", () => {
  const create = (api: Api) =>
    api.careGroup.create({ recipientName: "Edith Example", timeZone: "America/Los_Angeles" });

  it.each(["owner", "caretaker", null] as const)("waits for someone who is %s of a group", async (role) => {
    const me = await createUser("tf-starter");
    const api = (on: boolean) => apiAs(me, randomUUID(), role, on);
    await setRequiredFrom(HOUR);
    expect(await codesOf(create(api(false)))).toBe("ok");
    await required();
    expect(await codesOf(create(api(false)))).toBe(REFUSED);
    expect(await codesOf(create(api(true)))).toBe("ok");
  });

  it("never holds up signing up with an access code", async () => {
    const staff = await createUser("tf-codes", "admin");
    const { code } = ok(
      await accessCodeService.create(staff.ctx, {
        label: "Two-factor test",
        expiresInDays: 7,
        maxUses: 1,
      }),
    );
    await required();
    const email = newAddress();
    const signedUp = await clientFor(null).accessCode.signUp({
      code,
      name: "New Person",
      email,
      password: "a long enough passphrase",
      group: { recipientName: "Edith Example", timeZone: "America/Los_Angeles" },
      legal: true,
    });
    expect(signedUp).toEqual({ email, verified: false });
    const user = ok(await userService.getWhole(system, { filter: { email: { type: "eq", value: email } } }));
    const groups = ok(await careGroupService.list({ authUser: { id: user!.id, roleNames: ["member"] } }));
    expect(groups.data).toHaveLength(1);
  });
});

describe("what never waits for an owner or admin without two-factor", () => {
  it("leaving a group, however the id is written", async () => {
    const w = await world();
    const second = await createUser("tf-owner2");
    const { group } = await createGroup(w.u.owner, [{ user: second.user, role: "owner" }]);
    await required();
    const leave = (api: Api, groupId: string, userId: string) =>
      codesOf(api.careGroup.removeMember({ groupId, userId }));
    expect(await leave(w.api("admin"), w.groupId, w.u.admin.user.id.toUpperCase())).toBe("ok");
    expect(await leave(apiAs(second, group.id, "owner"), group.id, second.user.id)).toBe("ok");
    expect(await leave(w.api("caretaker"), w.groupId, w.u.caretaker.user.id)).toBe("ok");
  });

  it("accepting an invite (as an owner too), and asking to join by link", async () => {
    const w = await world();
    const { u, groupId } = w;
    const joiner = await createUser("tf-joiner");
    const asker = await createUser("tf-asker");
    for (const { user } of [joiner, asker]) await enablePasswordSignIn(user.id);
    const invite = { groupId, email: joiner.user.email, role: "owner" as const, attested: true };
    const { token } = ok(await careGroupInviteService.createEmail(u.owner.ctx, invite));
    const link = await linkInvite(w);
    await required();
    // Each already owns another group, so they're a manager without it.
    const accept = (who: Person, of: string) =>
      apiAs(who, randomUUID(), "owner").invite.accept({ token: of, consent: true, legal: true });
    expect(await accept(joiner, token)).toMatchObject({ status: "joined", role: "owner" });
    expect(await accept(asker, link.token)).toMatchObject({ status: "requested" });
  });

  it.each(["owner", "admin"] as const)("an %s's account: blockers, export and deleting it", async (who) => {
    const w = await world();
    await required();
    const api = w.api(who);
    const blockers = who === "owner" ? [w.groupId] : [];
    expect((await api.account.deleteBlockers()).map((b) => b.id)).toEqual(blockers);
    expect(await codesOf(api.account.export())).toBe("ok");
    const answer = await codesOf(api.account.delete({ confirmEmail: w.u[who].user.email }));
    expect(answer).toBe(who === "owner" ? "CONFLICT:accountDeletionService:lastOwner" : "ok");
  });

  it.each(["owner", "admin"] as const)("an %s's timeline, by upload and by call", async (who) => {
    const w = await world();
    await required();
    const entry = {
      group_id: w.groupId,
      recipient_id: w.recipient.id,
      kind: "note",
      title: "Slept well",
      occurred_at: sqliteTime(-60_000),
      time_zone: "America/Los_Angeles",
      deleted_at: null,
    };
    expect(await outcomes(w.api(who), [putOp("timeline_entry", randomUUID(), entry)])).toEqual(["applied"]);
    expect(await codesOf(w.api(who).timeline.list({ groupId: w.groupId }))).toBe("ok");
  });

  it.each(["owner", "admin"] as const)(
    "an %s's edits to the recipient's profile and contacts",
    async (who) => {
      const { api, groupId } = await world();
      await required();
      const { careGroup } = api(who);
      expect(await careGroup.updateRecipient({ groupId, preferredName: "Patty" })).toMatchObject({
        preferredName: "Patty",
      });
      expect(await codesOf(careGroup.updateRecipientDetails({ groupId, email: "pat@example.com" }))).toBe(
        "ok",
      );
      expect(await codesOf(careGroup.saveEmergencyList({ groupId, people: [] }))).toBe("ok");
    },
  );

  it("the symptom list: archiving and merging", async () => {
    const { api, groupId, u } = await world();
    const [one, two, three] = ok(await symptomTypeService.list(u.owner.ctx, { groupId })).data;
    await required();
    const { symptomTypes } = api("owner").timeline;
    expect(await codesOf(symptomTypes.replace({ groupId, id: one!.id, replacementId: two!.id }))).toBe("ok");
    expect(await codesOf(api("admin").timeline.symptomTypes.archive({ groupId, id: three!.id }))).toBe("ok");
    expect(await codesOf(symptomTypes.unarchive({ groupId, id: three!.id }))).toBe("ok");
  });

  it.each(["owner", "admin"] as const)("an %s disconnecting someone's assistant", async (who) => {
    const w = await world();
    const grant = await caretakersGrant(w);
    await required();
    expect(await codesOf(w.api(who).connector.revoke(grant))).toBe("ok");
    expect(ok(await connectorGrantService.listMine(w.u.caretaker.ctx))).toEqual([]);
  });

  it.each(["owner", "admin"] as const)("an %s's reading and own settings", async (who) => {
    const w = await world();
    await required();
    const { invite, joinRequest, careGroup, calendars } = w.api(who);
    const { groupId } = w;
    expect(await codesOf(careGroup.listMine())).toBe("ok");
    expect(await codesOf(careGroup.members({ groupId }))).toBe("ok");
    expect(await codesOf(careGroup.memberStatuses({ groupId }))).toBe("ok");
    expect(await codesOf(invite.listForGroup({ groupId }))).toBe("ok");
    expect(await codesOf(invite.listLinks({ groupId }))).toBe("ok");
    expect(await codesOf(invite.options({ groupId }))).toBe("ok");
    expect(await codesOf(joinRequest.list({ groupId }))).toBe("ok");
    expect(await codesOf(calendars.settings.update({ groupId, detailsConsent: false }))).toBe("ok");
    expect(
      await codesOf(
        careGroup.updateMemberDetails({ groupId, userId: w.u.viewer.user.id, relationship: "Sibling" }),
      ),
    ).toBe("ok");
  });
});
