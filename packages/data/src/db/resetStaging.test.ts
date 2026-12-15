import { describe, expect, it } from "vitest";

import { deleteOrder } from "./deleteOrder";
import { KEPT_TABLES, resetRefusal, wipedTables } from "./resetStaging";
import { APP_APPEND_ONLY_TABLES } from "./roles/rolesSql";

const HOSTED = "postgresql://caretook_app:pw@ep-fictional-123.us-east-2.aws.neon.tech/caretook";
const LOCAL = "postgresql://caretook:password@localhost:5434/caretook";
const SECRET = "a-long-fictional-staging-password";

describe("resetRefusal", () => {
  it("allows only staging with a secret seed password and the link key", () => {
    const staging = {
      marker: "staging",
      APP_ENV: "staging",
      DATABASE_URL: HOSTED,
      SEED_USER_PASSWORD: SECRET,
    };
    expect(resetRefusal({ ...staging, INVITE_LINK_KEY: "a-fictional-invite-link-key" })).toBeNull();
    expect(resetRefusal({ marker: "staging", APP_ENV: "staging", DATABASE_URL: HOSTED })).toBe(
      "db:seed:password",
    );
    // Refused before the wipe, so staging isn't left empty (B-830).
    expect(resetRefusal(staging)).toBe("db:seed:linkKey");
  });

  it("refuses a production marker under a staging label (B-1173)", () => {
    const env = {
      APP_ENV: "staging",
      DATABASE_URL: HOSTED,
      SEED_USER_PASSWORD: SECRET,
      INVITE_LINK_KEY: "k",
    };
    expect(resetRefusal({ ...env, marker: "production" })).toBe("db:seed:marker");
    expect(resetRefusal({ ...env, marker: null })).toBe("db:seed:noMarker");
  });

  it("refuses production, dev and an unset APP_ENV, whatever the database", () => {
    for (const url of [HOSTED, LOCAL]) {
      const env = { marker: "staging", DATABASE_URL: url, SEED_USER_PASSWORD: SECRET };
      expect(resetRefusal({ ...env, APP_ENV: "production" })).toBe("db:reset:notStaging");
      expect(resetRefusal({ ...env, APP_ENV: "development" })).toBe("db:reset:notStaging");
      expect(resetRefusal(env)).toBe("db:reset:notStaging");
    }
  });
});

describe("deleteOrder", () => {
  it("puts a table before every table it references", () => {
    const order = deleteOrder(
      ["care_group", "timeline_entry", "note_update", "care_group_member"],
      [
        { child: "timeline_entry", parent: "care_group" },
        { child: "note_update", parent: "timeline_entry" },
        { child: "care_group_member", parent: "care_group" },
        // A kept table's reference and a self-reference don't hold anything back.
        { child: "session", parent: "care_group" },
        { child: "timeline_entry", parent: "timeline_entry" },
      ],
    );
    expect(order).toEqual(["care_group_member", "note_update", "timeline_entry", "care_group"]);
  });

  it("returns null for a cycle", () => {
    expect(
      deleteOrder(
        ["a", "b"],
        [
          { child: "a", parent: "b" },
          { child: "b", parent: "a" },
        ],
      ),
    ).toBeNull();
  });
});

describe("KEPT_TABLES", () => {
  it("keeps sign-ins and configuration, never care data", () => {
    expect([...KEPT_TABLES].sort()).toEqual(
      [
        "account",
        "app_setting",
        "database_environment",
        "email_suppression",
        "jwks",
        "oauth_resource",
        "session",
        "two_factor",
        "user",
      ].sort(),
    );
  });
});

describe("wipedTables", () => {
  it("empties care data but never a kept or append-only table", () => {
    const tables = ["care_group", "timeline_entry", ...KEPT_TABLES, ...APP_APPEND_ONLY_TABLES];
    expect(wipedTables(tables)).toEqual(["care_group", "timeline_entry"]);
    expect(APP_APPEND_ONLY_TABLES).toContain("admin_audit_log");
  });
});
