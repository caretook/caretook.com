import { describe, expect, it } from "vitest";
import { JOINER_NAME } from "./invites";
import { MORE_USERS } from "./moreGroups";
import { ONBOARDING_NAME } from "./onboardingUser";
import { SUPPORT_NAME } from "./staff";
import { TEDDER_USERS } from "./tedderFamily";
import { USERS } from "./users";

describe("seeded people's names", () => {
  it("never start with 'Dev ', so the sample family looks like people", () => {
    const names = [
      ...USERS.map((user) => user.name),
      ...MORE_USERS.map((user) => user.name),
      ...TEDDER_USERS.map((user) => user.name),
      JOINER_NAME,
      SUPPORT_NAME,
      ONBOARDING_NAME,
    ];
    expect(names.filter((name) => name?.startsWith("Dev "))).toEqual([]);
  });
});
