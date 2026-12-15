import type { AuthUser } from "@caretook/data";
import type { IpLimits, UserLimits } from "../rateLimit";

import { describe, expect, it, vi } from "vitest";
import { acceptedOAuthScopes, connectChoices, connectMember, joinedNames } from "./connect";

const ALL = ["group:read", "group:write", "offline_access"];

describe("the consent page's scopes", () => {
  it("accept only scopes the assistant asked for", () => {
    expect(acceptedOAuthScopes("readWrite", ALL)).toEqual(ALL);
    expect(acceptedOAuthScopes("read", ALL)).toEqual(["group:read", "offline_access"]);
    expect(acceptedOAuthScopes("readWrite", ["group:read"])).toEqual(["group:read"]);
  });

  it("offer a writer both, unless the group is read only, and then name the owner", () => {
    for (const role of ["owner", "admin", "caretaker"] as const) {
      expect(connectChoices(role, false, ALL)).toEqual({
        scopes: ["read", "readWrite"],
        readOnlyByOwner: false,
      });
      expect(connectChoices(role, true, ALL)).toEqual({ scopes: ["read"], readOnlyByOwner: true });
    }
  });

  it("don't blame the owner when the role or the client is why it can only read", () => {
    expect(connectChoices("viewer", true, ALL)).toEqual({ scopes: ["read"], readOnlyByOwner: false });
    expect(connectChoices("caretaker", true, ["group:read"])).toEqual({
      scopes: ["read"],
      readOnlyByOwner: false,
    });
  });
});

describe("connectMember", () => {
  const member = {
    id: "00000000-0000-4000-8000-000000000001",
    email: "robin@example.com",
  } as unknown as AuthUser;
  const request = () =>
    new Request("https://caretook.test/connect?client_id=x", {
      headers: { "x-forwarded-for": "203.0.113.9" },
    });
  const ipLimits = (wait: number | null = null): IpLimits => ({ hit: vi.fn(() => Promise.resolve(wait)) });
  const userLimits = (wait: number | null = null): UserLimits => ({
    hit: vi.fn(() => Promise.resolve(wait)),
  });

  it("returns the member under the limits, counted on both", async () => {
    const ip = ipLimits();
    const user = userLimits();
    const result = await connectMember(request(), {
      getAuthUser: () => Promise.resolve(member),
      ipLimits: ip,
      userLimits: user,
    });
    expect(result).toBe(member);
    expect(ip.hit).toHaveBeenCalledWith("signedInCeiling", expect.anything(), "/connect");
    expect(user.hit).toHaveBeenCalledWith("default", member.id);
  });

  it("returns null when signed out, with no per-user count", async () => {
    const user = userLimits();
    const result = await connectMember(request(), {
      getAuthUser: () => Promise.resolve(null),
      ipLimits: ipLimits(),
      userLimits: user,
    });
    expect(result).toBeNull();
    expect(user.hit).not.toHaveBeenCalled();
  });

  it("past the IP limit answers 429 with retry-after and never reads the session", async () => {
    const getAuthUser = vi.fn(() => Promise.resolve(member));
    const result = await connectMember(request(), {
      getAuthUser,
      ipLimits: ipLimits(60),
      userLimits: userLimits(),
    });
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(429);
    expect((result as Response).headers.get("retry-after")).toBe("60");
    expect(getAuthUser).not.toHaveBeenCalled();
  });

  it("past the user limit answers 429", async () => {
    const result = await connectMember(request(), {
      getAuthUser: () => Promise.resolve(member),
      ipLimits: ipLimits(),
      userLimits: userLimits(60),
    });
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(429);
    expect((result as Response).headers.get("retry-after")).toBe("60");
  });
});

describe("the success step's group names", () => {
  it("join one, two or three names as a sentence does", () => {
    expect(joinedNames(["Maple House"])).toBe("Maple House");
    expect(joinedNames(["Maple House", "Birch House"])).toBe("Maple House and Birch House");
    expect(joinedNames(["A", "B", "C"])).toBe("A, B and C");
  });
});
