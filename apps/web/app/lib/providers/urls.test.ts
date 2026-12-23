import { describe, expect, it } from "vitest";
import { appUrls } from "../app-shell/appUrls";
import { contactsAddress } from "./urls";

describe("appUrls: providers", () => {
  it("carries the directory's search, in any form, and drops empty values", () => {
    expect(appUrls.providers("g", "?q=cardio&type=clinician")).toBe(
      "/app/groups/g/contacts?q=cardio&type=clinician",
    );
    expect(appUrls.providers("g", { q: "", past: "1" })).toBe("/app/groups/g/contacts?past=1");
    expect(appUrls.editProvider("g", "p 1", { q: "cardio" })).toBe(
      "/app/groups/g/contacts/p%201/edit?q=cardio",
    );
  });

  it("encodes a provider's id", () => {
    expect(appUrls.provider("g", "a/b")).toBe("/app/groups/g/contacts/a%2Fb");
  });

  it("sets a new provider's type over the list's type filter and on its own tab, keeping the rest, and drops an unknown type", () => {
    expect(appUrls.newProvider("g", { type: "practice", search: "?q=west&type=clinician&past=1" })).toBe(
      "/app/groups/g/contacts/new?q=west&type=practice&past=1&tab=places",
    );
    expect(appUrls.newProvider("g", { search: "?q=west&type=clinician" })).toBe(
      "/app/groups/g/contacts/new?q=west&type=clinician",
    );
    expect(appUrls.newProvider("g", { type: "aide", search: "?tab=places" })).toBe(
      "/app/groups/g/contacts/new?type=aide",
    );
    // @ts-expect-error: only provider types.
    expect(appUrls.newProvider("g", { type: "bogus" })).toBe("/app/groups/g/contacts/new");
  });
});

describe("contactsAddress", () => {
  const moved = (path: string, hash?: string) => contactsAddress(new URL(path, "https://example.test"), hash);

  it.each([
    ["/app/groups/g/providers?q=cardio&tab=places", "/app/groups/g/contacts?q=cardio&tab=places"],
    ["/app/groups/g/providers/", "/app/groups/g/contacts/"],
    ["/app/groups/g/providers/new?type=pharmacy", "/app/groups/g/contacts/new?type=pharmacy"],
    ["/app/groups/g/providers/import", "/app/groups/g/contacts/import"],
    ["/app/groups/g/providers/p%201/edit?q=a", "/app/groups/g/contacts/p%201/edit?q=a"],
    ["/app/groups/g/providers/p1/files/d1", "/app/groups/g/contacts/p1/files/d1"],
    ["/app/groups/g/setup/providers", "/app/groups/g/setup/contacts"],
  ])("moves %s", (old, now) => expect(moved(old)).toBe(now));

  it("keeps the hash, and an id or a search that says providers", () => {
    expect(moved("/app/groups/g/providers/p1", "#notes")).toBe("/app/groups/g/contacts/p1#notes");
    expect(moved("/app/groups/providers/providers/providers?q=/providers")).toBe(
      "/app/groups/providers/contacts/providers?q=/providers",
    );
  });
});
