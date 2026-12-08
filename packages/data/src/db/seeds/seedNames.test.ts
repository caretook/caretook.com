import { describe, expect, it } from "vitest";
import { JOINER_NAME } from "./invites";
import { USERS } from "./users";

describe("seeded people's names", () => {
  it("never start with 'Dev ', so the sample family looks like people", () => {
    const names = [...USERS.map((user) => user.name), JOINER_NAME];
    expect(names.filter((name) => name?.startsWith("Dev "))).toEqual([]);
  });
});
