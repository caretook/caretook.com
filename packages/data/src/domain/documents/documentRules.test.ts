import type { GroupRoleName } from "../../constants/roles";

import { describe, expect, it } from "vitest";
import { GROUP_ROLE_NAMES } from "../../constants/roles";
import {
  DOCUMENT_KINDS,
  DOCUMENT_MIMES,
  GROUP_STORAGE_LIMIT,
  MAX_FILE_BYTES,
  PERSON_STORAGE_LIMIT,
  ENTRY_FILE_KIND,
  audienceChoices,
  audienceIncludes,
  defaultAudienceFor,
  documentVisibleTo,
  fileVisibleTo,
  FILE_AUDIENCES,
} from "./documentRules";

const ALL = ["id", "insurance", "directive", "other"];
const SHARED = ["directive", "other"];

// What each role sees; a role added to the group roles fails until it's listed.
const SEES: Record<GroupRoleName, string[]> = {
  owner: ALL,
  admin: ALL,
  caretaker: ALL,
  viewer: SHARED,
  easy_helper: SHARED,
  easy_viewer: SHARED,
};

describe("documentVisibleTo", () => {
  it("shows writers every kind and the other roles only directives and other", () => {
    for (const role of GROUP_ROLE_NAMES) {
      expect(
        DOCUMENT_KINDS.filter((kind) => documentVisibleTo(kind, role)),
        role,
      ).toEqual(SEES[role]);
    }
  });

  it("shows an entry's files to every member, and a non-member nothing", () => {
    for (const role of GROUP_ROLE_NAMES) expect(documentVisibleTo(ENTRY_FILE_KIND, role), role).toBe(true);
    expect(DOCUMENT_KINDS.filter((kind) => documentVisibleTo(kind, null))).toEqual([]);
    expect(documentVisibleTo(ENTRY_FILE_KIND, null)).toBe(false);
  });
});

// Who each audience lets in; a role added to the group roles fails until it's listed.
const IN: Record<GroupRoleName, string[]> = {
  owner: ["everyone", "writers", "admins"],
  admin: ["everyone", "writers", "admins"],
  caretaker: ["everyone", "writers"],
  viewer: ["everyone"],
  easy_helper: ["everyone"],
  easy_viewer: ["everyone"],
};

describe("audienceIncludes", () => {
  it("lets every member into everyone, writers into writers and managers into admins", () => {
    for (const role of GROUP_ROLE_NAMES) {
      expect(
        FILE_AUDIENCES.filter((audience) => audienceIncludes(audience, role)),
        role,
      ).toEqual(IN[role]);
    }
    expect(FILE_AUDIENCES.filter((audience) => audienceIncludes(audience, null))).toEqual([]);
  });
});

describe("fileVisibleTo", () => {
  it("needs both the kind's rule and the audience", () => {
    expect(fileVisibleTo({ kind: "id", audience: "everyone" }, "viewer")).toBe(false);
    expect(fileVisibleTo({ kind: "directive", audience: "everyone" }, "viewer")).toBe(true);
    expect(fileVisibleTo({ kind: ENTRY_FILE_KIND, audience: "writers" }, "easy_helper")).toBe(false);
    expect(fileVisibleTo({ kind: ENTRY_FILE_KIND, audience: "writers" }, "caretaker")).toBe(true);
  });
});

describe("audienceChoices", () => {
  it("offers the levels the role is in, never everyone on a writers-only kind", () => {
    expect(audienceChoices("other", "caretaker")).toEqual(["everyone", "writers"]);
    expect(audienceChoices("id", "caretaker")).toEqual(["writers"]);
    expect(audienceChoices("id", "admin")).toEqual(["writers", "admins"]);
    expect(audienceChoices("id", "viewer")).toEqual([]);
  });
});

describe("defaultAudienceFor", () => {
  const group = { documentAudience: "writers", entryFileAudience: "writers" } as const;

  it("takes the target's group default when the adder may give it", () => {
    expect(defaultAudienceFor(ENTRY_FILE_KIND, group, "caretaker")).toBe("writers");
    expect(defaultAudienceFor("other", { ...group, documentAudience: "admins" }, "owner")).toBe("admins");
    expect(defaultAudienceFor(ENTRY_FILE_KIND, { ...group, entryFileAudience: "everyone" }, "viewer")).toBe(
      "everyone",
    );
  });

  it("widens to the narrowest level the adder is in", () => {
    expect(defaultAudienceFor(ENTRY_FILE_KIND, group, "easy_helper")).toBe("everyone");
    expect(defaultAudienceFor("other", { ...group, documentAudience: "admins" }, "caretaker")).toBe(
      "writers",
    );
  });

  it("starts a writers-only kind at writers when the group's start is everyone, whoever adds it", () => {
    const open = { ...group, documentAudience: "everyone" } as const;
    for (const role of ["owner", "admin", "caretaker"] as const) {
      for (const kind of ["id", "insurance"] as const) {
        expect(defaultAudienceFor(kind, open, role), `${role} ${kind}`).toBe("writers");
      }
    }
  });

  it("gives no audience to an adder with no choices, never one they aren't in", () => {
    expect(defaultAudienceFor("id", group, "viewer")).toBeNull();
    expect(defaultAudienceFor("other", group, null)).toBeNull();
  });
});

describe("document limits", () => {
  it("are 20 MB a file, 1 GB a group and 2 GB a person", () => {
    const MB = 1024 * 1024;
    expect([MAX_FILE_BYTES, GROUP_STORAGE_LIMIT, PERSON_STORAGE_LIMIT]).toEqual([
      20 * MB,
      1024 * MB,
      2048 * MB,
    ]);
  });

  it("store only JPEG, PNG, WebP and PDF", () => {
    expect([...DOCUMENT_MIMES].sort()).toEqual(
      ["application/pdf", "image/jpeg", "image/png", "image/webp"].sort(),
    );
  });
});
