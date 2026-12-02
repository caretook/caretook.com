import { describe, expect, it } from "vitest";

import { currentImage, imageRef, playwrightVersion, pullable } from "./chromium-image.mjs";

const base = { repository: "Owner/Repo.com", dockerfile: "FROM x", playwright: "1.2.3", node: "24.0.0" };

/** A registry stub: the token call, then the manifest's status. */
const registry = (manifestStatus, calls = []) => {
  return async (url, init = {}) => {
    calls.push({ url, init });
    if (url.includes("/token?")) return new Response(JSON.stringify({ token: "anon" }), { status: 200 });
    return new Response(null, { status: manifestStatus });
  };
};

describe("the Chromium image", () => {
  it("is named in lower case and tagged by the Playwright version and a hash of its inputs", () => {
    const { name, tag, ref } = imageRef(base);
    expect(name).toBe("owner/repo.com/chromium");
    expect(tag).toMatch(/^1\.2\.3-[0-9a-f]{12}$/);
    expect(ref).toBe(`ghcr.io/owner/repo.com/chromium:${tag}`);
  });

  it.each([
    ["dockerfile", "FROM y"],
    ["playwright", "1.2.4"],
    ["node", "24.0.1"],
  ])("gets a new tag when %s changes", (key, value) => {
    expect(imageRef({ ...base, [key]: value }).tag).not.toBe(imageRef(base).tag);
  });

  it("reads only an exact Playwright pin", () => {
    expect(playwrightVersion({ devDependencies: { playwright: "1.65.1" } })).toBe("1.65.1");
    expect(() => playwrightVersion({ devDependencies: { playwright: "^1.65.1" } })).toThrow();
    expect(() => playwrightVersion({})).toThrow();
  });

  it("names this checkout's image from its Playwright pin", () => {
    const image = currentImage({ GITHUB_REPOSITORY: "caretook/caretook.com" });
    expect(image.ref).toMatch(new RegExp(`^ghcr\\.io/caretook/caretook\\.com/chromium:${image.playwright}-`));
  });

  it("is pullable only when an anonymous token finds its manifest", async () => {
    const calls = [];
    expect(await pullable({ name: "o/r/chromium", tag: "t" }, registry(200, calls))).toBe(true);
    expect(calls[1].url).toBe("https://ghcr.io/v2/o/r/chromium/manifests/t");
    expect(calls[1].init.headers.Authorization).toBe("Bearer anon");
    expect(await pullable({ name: "o/r/chromium", tag: "t" }, registry(404))).toBe(false);
    expect(await pullable({ name: "o/r/chromium", tag: "t" }, () => Promise.reject(new Error("down")))).toBe(
      false,
    );
  });
});
