import { careRecipientHomeAddressModel, careRecipientHomeModel, careRecipientModel } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok, system } from "../../../data/test/fixtures";
import { clientFor, rejection } from "../testing";

// Profiles through the API: status codes, and what each procedure
// returns. Each test makes its own users and group.

const setup = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  const viewer = await createUser("viewer");
  const easyHelper = await createUser("easy-helper");
  const outsider = await createUser("outsider");
  const { group } = await createGroup(owner, [
    { user: caretaker.user, role: "caretaker" },
    { user: viewer.user, role: "viewer" },
    { user: easyHelper.user, role: "easy_helper" },
  ]);
  return {
    groupId: group.id,
    owner: { ...owner, api: clientFor(owner.ctx.authUser) },
    caretaker: { ...caretaker, api: clientFor(caretaker.ctx.authUser) },
    viewer: { ...viewer, api: clientFor(viewer.ctx.authUser) },
    easyHelper: { ...easyHelper, api: clientFor(easyHelper.ctx.authUser) },
    outsider: { ...outsider, api: clientFor(outsider.ctx.authUser) },
  };
};

const PHONE = { label: "Mobile", number: "(555) 010-1001" };

describe("careGroup.updateRecipient and recipient", () => {
  it("save and return the basics and the note", async () => {
    const s = await setup();
    const saved = await s.caretaker.api.careGroup.updateRecipient({
      groupId: s.groupId,
      codeStatus: "fullCode",
      bloodType: "A+",
      notes: " Hard of hearing ",
    });
    expect(saved).toMatchObject({ codeStatus: "fullCode", bloodType: "A+", notes: "Hard of hearing" });
    expect(await s.viewer.api.careGroup.recipient({ groupId: s.groupId })).toMatchObject({
      codeStatus: "fullCode",
      notes: "Hard of hearing",
    });
  });

  it("refuse an unknown code status by field", async () => {
    const s = await setup();
    const error = await rejection(
      s.owner.api.careGroup.updateRecipient({ groupId: s.groupId, codeStatus: "maybe" as never }),
    );
    expect(error.code).toBe("BAD_REQUEST");
    expect(JSON.stringify(error.data?.issues)).toContain("codeStatus");
  });
});

describe("careGroup.recipientDetails", () => {
  it("is for writers: a viewer gets a 403, a non-member a 404", async () => {
    const s = await setup();
    const saved = await s.caretaker.api.careGroup.updateRecipientDetails({
      groupId: s.groupId,
      phones: [{ label: "Home", number: "555 010 2231" }],
      insurance: [{ insurer: "Medicare", memberId: "1EG4", rank: "primary" }],
    });
    expect(saved).toMatchObject({ phones: [{ number: "555 010 2231" }], insurance: [{ memberId: "1EG4" }] });
    expect(await s.owner.api.careGroup.recipientDetails({ groupId: s.groupId })).toEqual(saved);
    expect(Object.keys(saved)).not.toContain("createdBy");

    expect((await rejection(s.viewer.api.careGroup.recipientDetails({ groupId: s.groupId }))).code).toBe(
      "FORBIDDEN",
    );
    expect(
      (await rejection(s.viewer.api.careGroup.updateRecipientDetails({ groupId: s.groupId, email: null })))
        .code,
    ).toBe("FORBIDDEN");
    expect((await rejection(s.outsider.api.careGroup.recipientDetails({ groupId: s.groupId }))).code).toBe(
      "NOT_FOUND",
    );
  });

  it("names the field of an invalid plan", async () => {
    const s = await setup();
    const error = await rejection(
      s.owner.api.careGroup.updateRecipientDetails({
        groupId: s.groupId,
        insurance: [{ insurer: "", memberId: "1" }],
      }),
    );
    expect(error.code).toBe("BAD_REQUEST");
    expect(JSON.stringify(error.data?.issues)).toContain("insurer");
  });
});

describe("careGroup.saveRecipientHome", () => {
  /** The stored home, address and zone, as the system reads them. */
  const stored = async (groupId: string) => {
    const filter = { groupId: { type: "eq", value: groupId } } as const;
    const home = ok(await careRecipientHomeModel.get({ ...system, filter }));
    const address = ok(await careRecipientHomeAddressModel.get({ ...system, filter }));
    const recipient = ok(await careRecipientModel.get({ ...system, filter }));
    return {
      home: home && { city: home.city, state: home.state },
      address: address && { street: address.street, zip: address.zip },
      timeZone: recipient?.timeZone,
    };
  };

  it("makes the home on a writer's first save and sets the zone; then changes only what's given, and empty text clears", async () => {
    const s = await setup();
    const { groupId } = s;
    const first = { home: { city: "Springfield", state: "CO" }, address: null, timeZone: "America/Denver" };
    expect(
      await s.caretaker.api.careGroup.saveRecipientHome({
        groupId,
        city: " Springfield ",
        state: "CO",
        timeZone: "America/Denver",
      }),
    ).toEqual(first);
    expect(await stored(groupId)).toEqual(first);

    const second = { ...first, home: { city: "Shelbyville", state: "CO" } };
    expect(await s.owner.api.careGroup.saveRecipientHome({ groupId, city: "Shelbyville" })).toEqual(second);
    expect(await stored(groupId)).toEqual(second);

    await s.caretaker.api.careGroup.saveRecipientHome({ groupId, state: " " });
    expect(await stored(groupId)).toEqual({ ...second, home: { city: "Shelbyville", state: null } });
  });

  it("makes the home and its address on a first save of a street alone; a later city leaves them, and empty text clears", async () => {
    const s = await setup();
    const { groupId } = s;
    const { timeZone } = await stored(groupId);
    const street = "Maple House, Room 12\n100 Example St";
    const first = { home: { city: null, state: null }, address: { street, zip: null }, timeZone };
    expect(await s.caretaker.api.careGroup.saveRecipientHome({ groupId, street: ` ${street} ` })).toEqual(
      first,
    );
    expect(await stored(groupId)).toEqual(first);

    await s.owner.api.careGroup.saveRecipientHome({ groupId, zip: "97477" });
    const third = {
      home: { city: "Springfield", state: null },
      address: { street, zip: "97477" },
      timeZone,
    };
    expect(await s.owner.api.careGroup.saveRecipientHome({ groupId, city: "Springfield" })).toEqual(third);
    expect(await stored(groupId)).toEqual(third);

    const cleared = { ...third, address: { street: null, zip: "97477" } };
    expect(await s.caretaker.api.careGroup.saveRecipientHome({ groupId, street: " " })).toEqual(cleared);
    expect(await stored(groupId)).toEqual(cleared);
  });

  it("refuses a viewer, an easy role and a bad zone, changing nothing", async () => {
    const s = await setup();
    const { groupId } = s;
    await s.owner.api.careGroup.saveRecipientHome({ groupId, street: "100 Example St", zip: "97477" });
    const before = await stored(groupId);
    const home = { groupId, city: "Springfield", state: "CO", street: "200 Example St", zip: "80000" };

    for (const reader of [s.viewer, s.easyHelper]) {
      const refused = await rejection(
        reader.api.careGroup.saveRecipientHome({ ...home, timeZone: "America/Denver" }),
      );
      expect(refused.code).toBe("FORBIDDEN");
      expect(refused.data?.code).toBe("permissions:unauthorized");
    }
    expect(await stored(groupId)).toEqual(before);

    const invalid = await rejection(
      s.owner.api.careGroup.saveRecipientHome({ ...home, timeZone: "Mars/Olympus" }),
    );
    expect(invalid.code).toBe("BAD_REQUEST");
    expect(await stored(groupId)).toEqual(before);
  });
});

describe("emergency contacts", () => {
  it("are set by owners (outside contacts, order, primary), and refused to caretakers", async () => {
    const s = await setup();
    await s.owner.api.careGroup.updateMemberDetails({
      groupId: s.groupId,
      userId: s.caretaker.user.id,
      phones: [PHONE],
    });

    const withRosa = await s.owner.api.careGroup.updateOutsideContacts({
      groupId: s.groupId,
      contacts: [{ name: "Rosa", phone: "555 010 4410" }],
    });
    const rosaId = withRosa.outsideContacts.map((c) => (c as { id: string }).id)[0]!;
    const contacts = [
      { kind: "member" as const, userId: s.caretaker.user.id },
      { kind: "outside" as const, id: rosaId },
    ];
    expect(await s.owner.api.careGroup.setEmergencyContacts({ groupId: s.groupId, contacts })).toEqual({
      contacts,
      primaryUserId: null,
    });
    expect(
      await s.owner.api.careGroup.setPrimaryContact({ groupId: s.groupId, userId: s.caretaker.user.id }),
    ).toEqual({ contacts, primaryUserId: s.caretaker.user.id });

    expect(
      (await rejection(s.caretaker.api.careGroup.setEmergencyContacts({ groupId: s.groupId, contacts })))
        .code,
    ).toBe("FORBIDDEN");
    expect(
      (await rejection(s.caretaker.api.careGroup.updateOutsideContacts({ groupId: s.groupId, contacts: [] })))
        .code,
    ).toBe("FORBIDDEN");
    expect(
      (await rejection(s.outsider.api.careGroup.setPrimaryContact({ groupId: s.groupId, userId: null })))
        .code,
    ).toBe("NOT_FOUND");
  });

  it("refuse a member who shares no phone with a 409", async () => {
    const s = await setup();
    const error = await rejection(
      s.owner.api.careGroup.setPrimaryContact({ groupId: s.groupId, userId: s.viewer.user.id }),
    );
    expect(error.code).toBe("CONFLICT");
  });
});

describe("members' contact details", () => {
  it("stay private until ticked for a group, whatever an older app agrees to, and never return a sign-in email", async () => {
    const s = await setup();
    const { api } = s.caretaker;
    const none = { phones: [], contactEmail: null, address: null, agreed: false };
    expect(await api.me.contact()).toEqual(none);
    const saved = await api.me.updateContact({
      phones: [PHONE],
      contactEmail: "c@example.com",
      agreed: true,
    });
    expect(saved).toMatchObject({ phones: [PHONE], agreed: false, droppedFromEmergencyLists: [] });
    const target = { groupId: s.groupId, userId: s.caretaker.user.id };
    const shown = async () =>
      (await s.owner.api.careGroup.updateMemberDetails({ ...target, relationship: "Aide" })).share;
    expect(await shown()).toBeNull();
    await api.careGroup.setSharedDetails({ groupId: s.groupId, fields: ["phones"] });
    expect(await shown()).toMatchObject({ phones: [PHONE], email: null });
    expect(await api.me.contact()).toMatchObject({ contactEmail: "c@example.com", agreed: true });
    const members = await s.viewer.api.careGroup.members({ groupId: s.groupId });
    expect(JSON.stringify(members)).not.toContain("@example.com");
  });

  it("are entered for a group by an owner, answered by the member, and refused to others", async () => {
    const s = await setup();
    const groupPhone = { label: "Mobile", number: "(555) 010-2002" };
    const target = { groupId: s.groupId, userId: s.caretaker.user.id };
    await s.caretaker.api.me.updateContact({ phones: [PHONE] });
    const details = await s.owner.api.careGroup.updateMemberDetails({
      ...target,
      relationship: "Nephew",
      phones: [groupPhone],
    });
    expect(details).toMatchObject({ relationship: "Nephew", share: { phones: [groupPhone] } });
    expect(JSON.stringify(details)).not.toContain(s.caretaker.user.email);

    expect(await s.caretaker.api.me.contactNotices({ groupId: s.groupId })).toEqual([
      { field: "phones", group: [groupPhone], account: [PHONE] },
    ]);
    expect(
      await s.caretaker.api.me.answerContactNotice({
        groupId: s.groupId,
        field: "phones",
        choice: "leave",
        groupValue: [groupPhone],
      }),
    ).toEqual({ answered: true, notices: [] });

    const refusal = async (api: typeof s.viewer.api) =>
      (await rejection(api.careGroup.updateMemberDetails({ ...target, relationship: "Son" }))).code;
    expect(await refusal(s.viewer.api)).toBe("FORBIDDEN");
    expect(await refusal(s.outsider.api)).toBe("NOT_FOUND");
    expect((await rejection(s.outsider.api.me.contactNotices({ groupId: s.groupId }))).code).toBe(
      "NOT_FOUND",
    );
  });
});
