import { describe, expect, it } from "vitest";
import {
  careRecipientDetailsUpdateZSchema,
  careRecipientProfileZSchema,
  emergencyOrder,
  memberDetailsZSchema,
  userContactUpdateZSchema,
} from "../schema";
import { DEV_FAMILY_PROVIDERS } from "./providers";
import { RECIPIENT_BASICS, RECIPIENT_DETAILS, SEED_MEMBERS } from "./profiles";
import {
  accountDetails,
  canBeEmergencyContact,
  groupDetails,
  sharedContact,
} from "../../domain/profiles/profileVisibility";

// Seeds write straight to the tables, skipping the services' validation, so
// check them against the same rules the API enforces.
describe("profile seeds", () => {
  it("are a valid profile and details", () => {
    expect(careRecipientProfileZSchema.safeParse(RECIPIENT_BASICS).success).toBe(true);
    expect(careRecipientDetailsUpdateZSchema.parse(RECIPIENT_DETAILS)).toEqual(RECIPIENT_DETAILS);
  });

  it("are valid member contact details and relationships", () => {
    for (const member of SEED_MEMBERS) {
      expect(userContactUpdateZSchema.parse(member.contact)).toEqual(member.contact);
      const details = { relationship: member.relationship };
      expect(memberDetailsZSchema.parse(details)).toEqual(details);
    }
  });

  it("only put members who share a phone on the emergency list, ranked 1…n", () => {
    for (const member of SEED_MEMBERS.filter((m) => m.emergencyRank !== null || m.isPrimaryContact)) {
      const share = sharedContact({
        account: accountDetails(member.contact),
        sharedFields: member.sharedFields,
        group: groupDetails(null),
        saved: groupDetails(null),
      });
      expect(canBeEmergencyContact(share)).toBe(true);
    }
    expect(SEED_MEMBERS.filter((m) => m.isPrimaryContact)).toHaveLength(1);
    const order = emergencyOrder(
      SEED_MEMBERS.map((m) => ({ userId: m.email, emergencyRank: m.emergencyRank })),
      DEV_FAMILY_PROVIDERS.map((p) => ({
        id: p.key,
        emergencyRank: p.emergencyRank ?? null,
        memberUserId: p.member ?? null,
        deletedAt: null,
        phones: p.phones ?? [],
      })),
    );
    const ranks = [
      ...SEED_MEMBERS.map((m) => m.emergencyRank),
      ...DEV_FAMILY_PROVIDERS.map((p) => p.emergencyRank ?? null),
    ].filter((r) => r !== null);
    expect(ranks.sort()).toEqual(order.map((_, i) => i + 1));
  });
});
