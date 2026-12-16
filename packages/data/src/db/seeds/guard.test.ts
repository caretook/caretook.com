import { describe, expect, it } from "vitest";

import { DEV_SEED_PASSWORD, isPublicSeedEnv, seedRefusal } from "./guard";

const LOCAL = "postgresql://caretook:password@localhost:5434/caretook";
const HOSTED = "postgresql://caretook_migrations:pw@ep-fictional-123.us-east-2.aws.neon.tech/caretook";
const SECRET = "a-long-fictional-staging-password";
const KEY = "a-fictional-invite-link-key";

describe("seedRefusal", () => {
  it("seeds a local database in dev and tests", () => {
    expect(seedRefusal({ marker: null, DATABASE_URL: LOCAL })).toBeNull();
    expect(seedRefusal({ marker: null, NODE_ENV: "test", DATABASE_URL: LOCAL })).toBeNull();
    expect(
      seedRefusal({ marker: null, DATABASE_URL: "postgresql://u:p@127.0.0.1:5435/caretook_test_x" }),
    ).toBeNull();
  });

  it("never seeds production", () => {
    expect(
      seedRefusal({ marker: null, APP_ENV: "production", DATABASE_URL: LOCAL, SEED_USER_PASSWORD: SECRET }),
    ).toBe("db:seed:production");
    expect(seedRefusal({ marker: null, APP_ENV: "production", DATABASE_URL: HOSTED })).toBe(
      "db:seed:production",
    );
    expect(seedRefusal({ marker: null, NODE_ENV: "production", DATABASE_URL: LOCAL })).toBe(
      "db:seed:production",
    );
  });

  it("refuses a hosted database unless it's staging", () => {
    expect(seedRefusal({ marker: null, DATABASE_URL: HOSTED, SEED_USER_PASSWORD: SECRET })).toBe(
      "db:seed:notLocal",
    );
    expect(seedRefusal({ marker: null, DATABASE_URL: "postgresql://u:p@localhost.evil.com/db" })).toBe(
      "db:seed:notLocal",
    );
    expect(seedRefusal({ marker: null })).toBe("db:seed:notLocal");
    expect(
      seedRefusal({
        marker: "staging",
        APP_ENV: "staging",
        DATABASE_URL: HOSTED,
        SEED_USER_PASSWORD: SECRET,
        INVITE_LINK_KEY: KEY,
      }),
    ).toBeNull();
    // Staging builds run with NODE_ENV=production; APP_ENV decides.
    expect(
      seedRefusal({
        marker: "staging",
        APP_ENV: "staging",
        NODE_ENV: "production",
        DATABASE_URL: HOSTED,
        SEED_USER_PASSWORD: SECRET,
        INVITE_LINK_KEY: KEY,
      }),
    ).toBeNull();
  });

  it("needs the server's INVITE_LINK_KEY on staging, so seeded links open there (B-830)", () => {
    const staging = {
      marker: "staging",
      APP_ENV: "staging",
      DATABASE_URL: HOSTED,
      SEED_USER_PASSWORD: SECRET,
    };
    expect(seedRefusal(staging)).toBe("db:seed:linkKey");
    expect(seedRefusal({ ...staging, INVITE_LINK_KEY: " " })).toBe("db:seed:linkKey");
    expect(seedRefusal({ ...staging, INVITE_LINK_KEY: KEY })).toBeNull();
    // Local dev and tests seal with the dev key.
    expect(seedRefusal({ marker: null, DATABASE_URL: LOCAL })).toBeNull();
  });

  it("needs a secret password on staging", () => {
    expect(seedRefusal({ marker: "staging", APP_ENV: "staging", DATABASE_URL: HOSTED })).toBe(
      "db:seed:password",
    );
    expect(
      seedRefusal({ marker: "staging", APP_ENV: "staging", DATABASE_URL: HOSTED, SEED_USER_PASSWORD: " " }),
    ).toBe("db:seed:password");
    expect(
      seedRefusal({
        marker: "staging",
        APP_ENV: "staging",
        DATABASE_URL: HOSTED,
        SEED_USER_PASSWORD: DEV_SEED_PASSWORD,
      }),
    ).toBe("db:seed:password");
  });

  it("follows the database's marker, not the label (B-1173)", () => {
    const staging = {
      APP_ENV: "staging",
      DATABASE_URL: HOSTED,
      SEED_USER_PASSWORD: SECRET,
      INVITE_LINK_KEY: KEY,
    };
    expect(seedRefusal({ ...staging, marker: "production" })).toBe("db:seed:marker");
    expect(seedRefusal({ ...staging, marker: "staging" })).toBeNull();
    expect(seedRefusal({ ...staging, marker: null })).toBe("db:seed:noMarker");
    // A local database with no marker may still be seeded; one marked otherwise may not.
    expect(seedRefusal({ DATABASE_URL: LOCAL, marker: null })).toBeNull();
    expect(seedRefusal({ DATABASE_URL: LOCAL, marker: "local" })).toBeNull();
    expect(seedRefusal({ DATABASE_URL: LOCAL, marker: "staging" })).toBe("db:seed:marker");
    expect(seedRefusal({ DATABASE_URL: LOCAL, marker: "  " })).toBe("db:seed:marker");
  });

  it("refuses an APP_ENV it doesn't know", () => {
    expect(seedRefusal({ marker: null, APP_ENV: "prod", DATABASE_URL: LOCAL })).toBe("db:seed:appEnv");
  });

  it("treats the demo like staging, and production still refuses", () => {
    const demo = { marker: "demo", APP_ENV: "demo", DATABASE_URL: HOSTED, SEED_USER_PASSWORD: SECRET };
    expect(seedRefusal({ ...demo, INVITE_LINK_KEY: KEY })).toBeNull();
    expect(seedRefusal({ ...demo, marker: "staging", INVITE_LINK_KEY: KEY })).toBe("db:seed:marker");
    expect(seedRefusal({ ...demo, marker: null, INVITE_LINK_KEY: KEY })).toBe("db:seed:noMarker");
    expect(seedRefusal({ ...demo, SEED_USER_PASSWORD: DEV_SEED_PASSWORD, INVITE_LINK_KEY: KEY })).toBe(
      "db:seed:password",
    );
    expect(seedRefusal(demo)).toBe("db:seed:linkKey");
    expect(seedRefusal({ ...demo, APP_ENV: "production", INVITE_LINK_KEY: KEY })).toBe("db:seed:production");
  });
});

describe("isPublicSeedEnv", () => {
  it("is true only for staging and demo", () => {
    expect(isPublicSeedEnv("staging")).toBe(true);
    expect(isPublicSeedEnv("demo")).toBe(true);
    expect(isPublicSeedEnv("production")).toBe(false);
    expect(isPublicSeedEnv("")).toBe(false);
    expect(isPublicSeedEnv(undefined)).toBe(false);
  });
});
