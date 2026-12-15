import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BASICS_GROUP_NAME, BASICS_USERS } from "./basicsGroup";
import { DEV_GROUP_NAME } from "./careGroups";
import { JOINER_NAME } from "./invites";
import { MORE_USERS } from "./moreGroups";
import { ONBOARDING_NAME } from "./onboardingUser";
import { SUPPORT_NAME } from "./staff";
import { USERS } from "./users";

describe("seeded people's names", () => {
  it("never start with 'Dev ', so the sample family looks like people", () => {
    const names = [
      ...USERS.map((user) => user.name),
      ...MORE_USERS.map((user) => user.name),
      ...BASICS_USERS.map((user) => user.name),
      JOINER_NAME,
      SUPPORT_NAME,
      ONBOARDING_NAME,
    ];
    expect(names.filter((name) => name?.startsWith("Dev "))).toEqual([]);
  });
});

describe("the two template groups", () => {
  it("are named for what they show", () => {
    expect(DEV_GROUP_NAME).toBe("All the bells and whistles");
    expect(BASICS_GROUP_NAME).toBe("Just the basics");
  });

  it("carry no replaced name anywhere in the seed's source", () => {
    const old = /Tedder|Calloway|Edith Example|Gus Example|Avery Brooks|Edie's Family/;
    const dir = new URL(".", import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    const hits = files.filter((f) => old.test(readFileSync(new URL(f, dir), "utf8")));
    expect(hits).toEqual([]);
  });
});
