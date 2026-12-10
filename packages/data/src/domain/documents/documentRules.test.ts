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
  documentVisibleTo,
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
