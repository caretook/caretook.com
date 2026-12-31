// The marketing pictures' uploader (screenshots-upload.mjs): its pure parts, no network.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

import { SCREENSHOTS, screenshotFrame } from "../../apps/web/app/routes/marketing/site/screenshots";
import {
  MANIFEST_FILE,
  MAX_BYTES,
  MAX_FILM_BYTES,
  PREVIEW_PATH,
  SCREENSHOTS_FILE,
  checkUpload,
  filmUploadName,
  formatManifest,
  manifestSource,
  mergeManifest,
  pictureFrames,
  pictureFile,
  pictureNames,
  pictureOf,
  standInNames,
  uploadName,
  webpSize,
} from "./screenshots-upload.mjs";

const ORIGIN = "https://abc123.public.blob.vercel-storage.com";

/** A WebP's header bytes for the chunk `kind` ("VP8 ", "VP8L", "VP8X") at this size, padded to `size`. */
function webp(kind, width, height, size = 1000, fill = 0) {
  const out = new Uint8Array(size).fill(fill);
  const view = new DataView(out.buffer);
  out.set(
    [..."RIFF"].map((c) => c.charCodeAt(0)),
    0,
  );
  view.setUint32(4, size - 8, true);
  out.set(
    [..."WEBP"].map((c) => c.charCodeAt(0)),
    8,
  );
  out.set(
    [...kind].map((c) => c.charCodeAt(0)),
    12,
  );
  if (kind === "VP8 ") {
    out.set([0x9d, 0x01, 0x2a], 23);
    view.setUint16(26, width, true);
    view.setUint16(28, height, true);
  } else if (kind === "VP8L") {
    out[20] = 0x2f;
    view.setUint32(21, (width - 1) | ((height - 1) << 14), true);
  } else {
    for (let i = 0; i < 3; i++) {
      out[24 + i] = ((width - 1) >> (8 * i)) & 0xff;
      out[27 + i] = ((height - 1) >> (8 * i)) & 0xff;
    }
  }
  return out;
}
/** A lossy WebP of the width the name `-<width>` says (default 840); `fill` varies its bytes. */
const bytes = (fill, size = 1000, width = 840) => webp("VP8 ", width, 1200, size, fill);

/** The four uploads of one picture, at URLs named by `tag`. */
const four = (name, tag, language = "en") =>
  ["light", "dark"].flatMap((theme) =>
    [420, 840].map((width) => ({
      name,
      theme,
      width,
      language,
      url: `${ORIGIN}/marketing/screenshots/${name}-${theme}-${width}${language === "es" ? "-es" : ""}-${tag}.webp`,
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
    expect(() => uploadName("members-light-420.webp", bytes(0, MAX_BYTES, 420))).not.toThrow();
    expect(() => uploadName("members-light-420.webp", bytes(0, MAX_BYTES + 1, 420))).toThrow(/150 KB/);
    expect(() => uploadName("members-light-640.webp", bytes(0))).toThrow(/not a/);
    expect(() => uploadName("members-sepia-420.webp", bytes(0))).toThrow(/not a/);
  });
});

describe("uploadName, language and width", () => {
  it("keeps Spanish in the stored name", () => {
    expect(uploadName("vitals-light-420.es.webp", bytes(1, 1000, 420))).toMatch(
      /^marketing\/screenshots\/vitals-light-420-es-[0-9a-f]{8}\.webp$/,
    );
  });

  it("refuses a file whose pixel width isn't its name's", () => {
    expect(() => uploadName("members-light-840.webp", bytes(0, 1000, 420))).toThrow(/420 px wide/);
  });
});

describe("filmUploadName", () => {
  /** An MP4 of these top-level boxes, each `length` bytes long. */
  const mp4 = (boxes, length = 16) => {
    const out = new Uint8Array(boxes.length * length);
    boxes.forEach((name, i) => {
      new DataView(out.buffer).setUint32(i * length, length);
      out.set(
        [...name].map((c) => c.charCodeAt(0)),
        i * length + 4,
      );
    });
    return out;
  };

  it("carries the width, and a hash that follows the bytes", () => {
    const name = filmUploadName(720, mp4(["ftyp", "moov", "mdat"]));
    expect(name).toMatch(/^marketing\/film\/jot-film-720-[0-9a-f]{8}\.mp4$/);
    expect(filmUploadName(720, mp4(["ftyp", "moov", "free", "mdat"]))).not.toBe(name);
  });

  it("refuses a file that is no MP4, one whose index comes last, and one over 10 MB", () => {
    expect(() => filmUploadName(1080, bytes(1))).toThrow(/not an MP4/);
    expect(() => filmUploadName(1080, mp4(["ftyp", "mdat", "moov"]))).toThrow(/index/);
    expect(() => filmUploadName(1080, mp4(["ftyp", "mdat"]))).toThrow(/index/);
    expect(() => filmUploadName(1080, new Uint8Array(MAX_FILM_BYTES + 1))).toThrow(/over the 10 MB limit/);
  });
});

describe("pictureOf", () => {
  it("reads the English and the Spanish file forms, and refuses others", () => {
    expect(pictureOf("a-b-dark-840.webp")).toEqual({
      name: "a-b",
      theme: "dark",
      width: 840,
      language: "en",
    });
    expect(pictureOf("/x/a-b-dark-420.es.webp")).toEqual({
      name: "a-b",
      theme: "dark",
      width: 420,
      language: "es",
    });
    for (const bad of ["a-dark-640.webp", "a-sepia-420.webp", "a-dark-420.fr.webp", "a-dark-420.es.png"])
      expect(() => pictureOf(bad)).toThrow(/not a/);
  });

  it("reads back every file name the generator writes (pictureFile)", () => {
    for (const language of /** @type {const} */ (["en", "es"]))
      for (const theme of /** @type {const} */ (["light", "dark"]))
        for (const width of /** @type {const} */ ([420, 840])) {
          const picture = { name: "timeline-rows", theme, width, language };
          expect(pictureOf(pictureFile(picture))).toEqual(picture);
        }
    expect(pictureFile({ name: "a", theme: "dark", width: 420, language: "es" })).toBe("a-dark-420.es.webp");
  });
});

describe("webpSize", () => {
  it("reads the width and height of a lossy, a lossless and an extended WebP", () => {
    expect(webpSize(webp("VP8 ", 420, 910))).toEqual({ width: 420, height: 910 });
    expect(webpSize(webp("VP8L", 840, 1820))).toEqual({ width: 840, height: 1820 });
    expect(webpSize(webp("VP8X", 16000, 70000))).toEqual({ width: 16000, height: 70000 });
    expect(() => webpSize(new Uint8Array(40))).toThrow(/not a WebP/);
  });
});

describe("mergeManifest", () => {
  const old = mergeManifest({}, [...four("members", "aaaa1111"), ...four("vitals", "bbbb2222")], ORIGIN);

  it("replaces the pictures uploaded and keeps the rest", () => {
    const next = mergeManifest(old, four("vitals", "cccc3333"), ORIGIN);
    expect(next.members).toEqual(old.members);
    expect(next.vitals?.en?.dark[840]).toBe(`${ORIGIN}/marketing/screenshots/vitals-dark-840-cccc3333.webp`);
  });

  it("gives the same manifest on a rerun of the same files, in any order", () => {
    const uploads = [...four("vitals", "bbbb2222"), ...four("members", "aaaa1111")];
    expect(JSON.stringify(mergeManifest(old, uploads.reverse(), ORIGIN))).toBe(JSON.stringify(old));
  });

  it("adds a Spanish set beside a kept English one, and refuses a language set missing a file", () => {
    const next = mergeManifest(old, four("members", "es001122", "es"), ORIGIN);
    expect(next.members?.en).toEqual(old.members?.en);
    expect(next.members?.es?.light[420]).toBe(
      `${ORIGIN}/marketing/screenshots/members-light-420-es-es001122.webp`,
    );
    expect(next.vitals).toEqual(old.vitals);
    expect(() => mergeManifest(old, four("members", "x", "es").slice(1), ORIGIN)).toThrow(/all four/);
  });

  it("refuses a picture missing a file, and kept pictures on another host", () => {
    expect(() => mergeManifest({}, four("members", "x").slice(1), ORIGIN)).toThrow(/all four/);
    const other = "https://other.example.com";
    const moved = four("live-now", "x").map((u) => ({ ...u, url: u.url.replace(ORIGIN, other) }));
    expect(() => mergeManifest(old, moved, other)).toThrow(/upload every picture again/);
  });
});

describe("a preview", () => {
  const old = mergeManifest({}, [...four("members", "aaaa1111"), ...four("vitals", "bbbb2222")], ORIGIN);
  const preview = (name, language = "en") =>
    four(name, "x", language).map((u) => ({ ...u, url: PREVIEW_PATH + pictureFile(u) }));
  const previewed = mergeManifest(old, preview("easy-list"), ORIGIN);

  it("merges beside uploaded pictures, which keep their host, and an upload replaces it", () => {
    expect(previewed.members).toEqual(old.members);
    expect(previewed["easy-list"]?.en?.dark[840]).toBe("/picture-preview/easy-list-dark-840.webp");
    expect(manifestSource(previewed, null)).toContain(`SCREENSHOT_ORIGIN: string | null = "${ORIGIN}"`);
    const uploaded = mergeManifest(previewed, four("easy-list", "cccc3333"), ORIGIN);
    expect(manifestSource(uploaded, null)).not.toContain(PREVIEW_PATH);
  });

  it("left behind by an upload, in one language even, is refused by name", () => {
    expect(() => checkUpload(previewed, four("vitals", "x"), [])).toThrow(/easy-list \(en\)/);
    expect(() => checkUpload(previewed, four("easy-list", "x"), [])).not.toThrow();
    const both = mergeManifest(previewed, preview("easy-list", "es"), ORIGIN);
    expect(() => checkUpload(both, four("easy-list", "x"), [])).toThrow(/easy-list \(es\)/);
  });

  it("aside, a stand-in is never uploaded, and the entries say which are", () => {
    expect(() => checkUpload(old, four("vitals", "x"), ["vitals", "todos"])).toThrow(/^vitals: a stand-in/);
    expect(() => checkUpload(old, four("vitals", "x"), ["todos"])).not.toThrow();
    const entries = Object.entries(SCREENSHOTS).filter(([, shot]) => "standIn" in shot);
    expect(standInNames(readFileSync(SCREENSHOTS_FILE, "utf8"))).toEqual(entries.map(([name]) => name));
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
    const film = { 1080: `${ORIGIN}/marketing/film/a.mp4`, 720: `${ORIGIN}/marketing/film/b.mp4` };
    const file = join(dir, "screenshotManifest.ts");
    writeFileSync(file, await formatManifest(manifestSource(manifest, film)));
    const read = await import(pathToFileURL(file).href);
    expect(read.SCREENSHOT_ORIGIN).toBe(ORIGIN);
    expect(read.SCREENSHOT_MANIFEST).toEqual(manifest);
    expect(read.HOME_FILM).toEqual(film);
  });

  // The security policy allows one host: a film on another would be blocked.
  it("refuses a film on another host than the pictures", () => {
    const manifest = mergeManifest({}, four("members", "aaaa1111"), ORIGIN);
    const elsewhere = "https://other.example.com/a.mp4";
    expect(() => manifestSource(manifest, { 1080: elsewhere, 720: elsewhere })).toThrow(/more than one host/);
  });

  it("writes the committed module, byte for byte, from its own manifest", async () => {
    const { SCREENSHOT_MANIFEST, HOME_FILM } = await import(pathToFileURL(MANIFEST_FILE).href);
    expect(await formatManifest(manifestSource(SCREENSHOT_MANIFEST, HOME_FILM))).toBe(
      readFileSync(MANIFEST_FILE, "utf8"),
    );
  });
});

describe("the picture names", () => {
  it("are SCREENSHOTS' keys, read from the source without loading it", () => {
    expect(pictureNames(readFileSync(SCREENSHOTS_FILE, "utf8"))).toEqual(Object.keys(SCREENSHOTS));
  });

  // The generator opens each picture's device from these: a misread frame shoots it at the wrong size.
  it("have the frames screenshotFrame gives, read from the source", () => {
    const names = /** @type {(keyof typeof SCREENSHOTS)[]} */ (Object.keys(SCREENSHOTS));
    expect(pictureFrames(readFileSync(SCREENSHOTS_FILE, "utf8"))).toEqual(
      Object.fromEntries(names.map((name) => [name, screenshotFrame(name)])),
    );
  });

  // The empty --dir means nothing could upload even if the name check broke.
  it("refuse an unknown --only under plain node, before any token or module error", () => {
    const dir = mkdtempSync(join(tmpdir(), "screenshots-upload-run-"));
    try {
      const env = { ...process.env };
      delete env.BLOB_READ_WRITE_TOKEN;
      const run = spawnSync(
        process.execPath,
        [
          fileURLToPath(new URL("./screenshots-upload.mjs", import.meta.url)),
          "--only",
          "no-such-picture",
          "--dir",
          dir,
        ],
        { encoding: "utf8", env },
      );
      expect(run.status).not.toBe(0);
      expect(run.stderr).toContain("--only names no picture: no-such-picture");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
