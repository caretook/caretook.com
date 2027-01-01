import { afterEach, describe, expect, it, vi } from "vitest";

import { loader as appleLoader } from "./apple-app-site-association";
import { loader as androidLoader } from "./assetlinks";

// Fictional values: a made-up team id and fingerprints.
const TEAM = "AB12CD34EF";
const PRINT = Array.from({ length: 32 }, (_, i) => (i * 7).toString(16).padStart(2, "0").toUpperCase()).join(
  ":",
);
const OTHER = PRINT.replace(/^00/, "FF");

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the app link files", () => {
  it("names the app and the paths it opens for Apple", async () => {
    vi.stubEnv("APPLE_TEAM_ID", ` ${TEAM} `);
    const response = appleLoader();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    expect(await response.json()).toEqual({
      applinks: {
        details: [
          {
            appIDs: [`${TEAM}.com.caretook.app`],
            components: [
              { "/": "/app" },
              { "/": "/app/*" },
              { "/": "/invite/*" },
              { "/": "/join" },
              { "/": "/join/*" },
              { "/": "/sign-in-link" },
              { "/": "/reset-password" },
            ],
          },
        ],
      },
      webcredentials: { apps: [`${TEAM}.com.caretook.app`] },
    });
  });

  it("names the package and every signing key for Android", async () => {
    vi.stubEnv("ANDROID_CERT_SHA256", `${PRINT.toLowerCase()}, ${OTHER}`);
    const response = androidLoader();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.caretook.app",
          sha256_cert_fingerprints: [PRINT, OTHER],
        },
      },
    ]);
  });

  it("serves Apple's file alone while Android's keys aren't set", () => {
    vi.stubEnv("APPLE_TEAM_ID", TEAM);
    vi.stubEnv("ANDROID_CERT_SHA256", "");
    expect(appleLoader().status).toBe(200);
    expect(androidLoader().status).toBe(404);
  });

  it.each([undefined, "", "abc", "AB12CD34EF1"])("is not found for Apple when the team id is %j", (value) => {
    vi.stubEnv("APPLE_TEAM_ID", value);
    expect(appleLoader().status).toBe(404);
  });

  it.each([undefined, "", "AB:CD", `${PRINT},nope`])(
    "is not found for Android when the keys are %j",
    (value) => {
      vi.stubEnv("ANDROID_CERT_SHA256", value);
      expect(androidLoader().status).toBe(404);
    },
  );
});
