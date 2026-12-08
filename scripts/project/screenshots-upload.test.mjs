// The marketing pictures' uploader (screenshots-upload.mjs): its pure parts, no network.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

import {
  MANIFEST_FILE,
  MAX_BYTES,
  formatManifest,
  manifestSource,
  mergeManifest,
  uploadName,
} from "./screenshots-upload.mjs";

const ORIGIN = "https://abc123.public.blob.vercel-storage.com";
const bytes = (fill, size = 1000) => new Uint8Array(size).fill(fill);

/** The four uploads of one picture, at URLs named by `tag`. */
const four = (name, tag) =>
  ["light", "dark"].flatMap((theme) =>
    [420, 840].map((width) => ({
      name,
      theme,
      width,
      url: `${ORIGIN}/marketing/screenshots/${name}-${theme}-${width}-${tag}.webp`,
    })),
  );

describe("uploadName", () => {
  it("carries the picture, theme and width, and a hash that follows the bytes", () => {
    const name = uploadName("timeline-rows-dark-840.webp", bytes(1));
    expect(name).toMatch(/^marketing\/screenshots\/timeline-rows-dark-840-[0-9a-f]{8}\.webp$/);
    expect(uploadName("/some/dir/timeline-rows-dark-840.webp", bytes(1))).toBe(name);
    expect(uploadName("timeline-rows-dark-840.webp", bytes(2))).not.toBe(name);
  });

  it("refuses a file over 150 KB, and a name that isn't a picture", () => {
    expect(() => uploadName("members-light-420.webp", bytes(0, MAX_BYTES))).not.toThrow();
    expect(() => uploadName("members-light-420.webp", bytes(0, MAX_BYTES + 1))).toThrow(/150 KB/);
    expect(() => uploadName("members-light-640.webp", bytes(0))).toThrow(/not a/);
    expect(() => uploadName("members-sepia-420.webp", bytes(0))).toThrow(/not a/);
  });
});

describe("mergeManifest", () => {
  const old = mergeManifest({}, [...four("members", "aaaa1111"), ...four("vitals", "bbbb2222")], ORIGIN);

  it("replaces the pictures uploaded and keeps the rest", () => {
    const next = mergeManifest(old, four("vitals", "cccc3333"), ORIGIN);
    expect(next.members).toEqual(old.members);
    expect(next.vitals?.dark[840]).toBe(`${ORIGIN}/marketing/screenshots/vitals-dark-840-cccc3333.webp`);
  });

  it("gives the same manifest on a rerun of the same files, in any order", () => {
    const uploads = [...four("vitals", "bbbb2222"), ...four("members", "aaaa1111")];
    expect(JSON.stringify(mergeManifest(old, uploads.reverse(), ORIGIN))).toBe(JSON.stringify(old));
  });

  it("refuses a picture missing a file, and kept pictures on another host", () => {
    expect(() => mergeManifest({}, four("members", "x").slice(1), ORIGIN)).toThrow(/all four/);
    const other = "https://other.example.com";
    const moved = four("live-now", "x").map((u) => ({ ...u, url: u.url.replace(ORIGIN, other) }));
    expect(() => mergeManifest(old, moved, other)).toThrow(/upload every picture again/);
  });
});

describe("manifestSource", () => {
  const dir = mkdtempSync(join(tmpdir(), "screenshots-upload-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("writes a module that reads back as the same manifest and origin", async () => {
    const manifest = mergeManifest(
      {},
      [...four("members", "aaaa1111"), ...four("live-now", "dddd4444")],
      ORIGIN,
    );
    const file = join(dir, "screenshotManifest.ts");
    writeFileSync(file, await formatManifest(manifestSource(manifest)));
    const read = await import(pathToFileURL(file).href);
    expect(read.SCREENSHOT_ORIGIN).toBe(ORIGIN);
    expect(read.SCREENSHOT_MANIFEST).toEqual(manifest);
  });

  it("writes the committed module, byte for byte, from its own manifest", async () => {
    const { SCREENSHOT_MANIFEST } = await import(pathToFileURL(MANIFEST_FILE).href);
    expect(await formatManifest(manifestSource(SCREENSHOT_MANIFEST))).toBe(
      readFileSync(MANIFEST_FILE, "utf8"),
    );
  });
});
