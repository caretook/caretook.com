import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { APP_BUNDLE_ID } from "@caretook/data/push";
import { routeRequest, SHELL_PATH } from "./serviceWorkerRoutes";
import { PLAY_URL } from "./storeLinks";

const PUBLIC = new URL("../../../public/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("site.webmanifest", PUBLIC), "utf8")) as {
  id: string;
  start_url: string;
  scope: string;
  display: string;
  icons: { src: string; sizes: string; type: string }[];
  related_applications: unknown[];
};

describe("the web app manifest", () => {
  it("installs as its own window that opens the app", () => {
    expect(manifest).toMatchObject({ id: "/app", start_url: "/app", scope: "/", display: "standalone" });
  });

  it("has the install icons, and each file exists", () => {
    expect(manifest.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    for (const icon of manifest.icons) expect(existsSync(new URL(`.${icon.src}`, PUBLIC))).toBe(true);
  });

  it("and the Android app each name the other, or Chrome never says the app is installed", () => {
    expect(manifest.related_applications).toEqual([{ platform: "play", url: PLAY_URL, id: APP_BUNDLE_ID }]);
    const android = new URL("../../../android/app/src/main/", import.meta.url);
    const strings = readFileSync(new URL("res/values/strings.xml", android), "utf8");
    const said = /name="asset_statements"[^>]*>([^<]*)</.exec(strings)?.[1]?.replaceAll('\\"', '"') ?? "";
    const sites = (JSON.parse(said) as { target: { site: string } }[]).map(({ target }) => target.site);
    const app = readFileSync(new URL("AndroidManifest.xml", android), "utf8");
    expect(app).toContain('android:resource="@string/asset_statements"');
    // The hosts whose links the app opens (its App Links), no other.
    const hosts = [...app.matchAll(/android:host="([^"]+\.com)"/g)].map(([, host]) => `https://${host}`);
    expect(sites).toEqual(hosts);
    expect(sites).toContain("https://caretook.com");
  });

  it("starts at a URL the service worker answers with the offline shell", () => {
    const origin = "https://caretook.example";
    const url = new URL(manifest.start_url, origin);
    expect(url.pathname).toBe(SHELL_PATH);
    expect(routeRequest({ url, mode: "navigate" }, origin, new Set())).toBe("shell");
  });
});
