// The sample files' drawer and the uploader's --samples mode: their pure parts, no network.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  DOCUMENT_KINDS,
  DOCUMENT_MIMES,
  ENTRY_FILE_KIND,
} from "../../packages/data/src/domain/documents/documentRules";
import { SAMPLE_FILES } from "../../packages/data/src/db/seeds/sampleFiles";
import { SAMPLES, sampleFile } from "./sample-files.mjs";
import {
  MANIFEST_FILE,
  SAMPLES_MANIFEST_FILE,
  formatSource,
  mergeSamples,
  sampleUploadName,
  samplesSource,
} from "./screenshots-upload.mjs";

const ORIGIN = "https://abc123.public.blob.vercel-storage.com";

/** What the uploader would write for a fake upload of every sample. */
const fakeUpload = (tag) =>
  SAMPLES.map((s) => ({
    name: s.name,
    url: `${ORIGIN}/samples/${s.name}-${tag}.${s.ext}`,
    sha256: tag.repeat(64).slice(0, 64),
    mime: s.mime,
    bytes: 1234,
    kind: s.kind,
    displayName: s.displayName,
    slot: s.slot,
  }));

/** Parses a manifest source back to its entries (the JSON array after the type). */
const parse = (source) => JSON.parse(/readonly SampleFile\[\] = (\[[\s\S]*\]);/.exec(source)[1]);

describe("the samples", () => {
  it("are six, each named once, with a mime the documents accept and a known kind and slot", () => {
    expect(SAMPLES).toHaveLength(6);
    for (const key of ["name", "slot", "displayName"]) {
      expect(new Set(SAMPLES.map((s) => s[key])).size).toBe(SAMPLES.length);
    }
    for (const s of SAMPLES) {
      expect(DOCUMENT_MIMES).toContain(s.mime);
      expect([...DOCUMENT_KINDS, ENTRY_FILE_KIND]).toContain(s.kind);
      expect(s.html).not.toMatch(/Tedder/);
    }
  });
});

describe("the manifest the uploader writes", () => {
  it("parses, names each file once and keeps each mime in DOCUMENT_MIMES", async () => {
    const entries = mergeSamples([], fakeUpload("aaaaaaaa"));
    const back = parse(samplesSource(entries));
    await formatSource(samplesSource(entries), SAMPLES_MANIFEST_FILE);
    expect(back).toEqual(entries);
    expect(new Set(back.map((e) => e.name)).size).toBe(back.length);
    for (const e of back) expect(DOCUMENT_MIMES).toContain(e.mime);
  });

  it("replaces a re-uploaded file's entry, keeps the others, and refuses a file twice", () => {
    const first = fakeUpload("aaaaaaaa");
    const again = fakeUpload("bbbbbbbb").slice(0, 1);
    const merged = mergeSamples(first, again);
    expect(merged).toHaveLength(first.length);
    expect(merged.find((e) => e.name === again[0].name).url).toContain("bbbbbbbb");
    expect(() => mergeSamples([], [...again, ...again])).toThrow(/twice/);
  });

  it("matches the committed (empty) manifest's form, and the default mode's manifest is not the samples'", async () => {
    expect(readFileSync(SAMPLES_MANIFEST_FILE, "utf8")).toBe(
      await formatSource(samplesSource([]), SAMPLES_MANIFEST_FILE),
    );
    expect(SAMPLE_FILES).toEqual([]);
    expect(SAMPLES_MANIFEST_FILE).not.toBe(MANIFEST_FILE);
  });
});

describe("sampleUploadName", () => {
  it("is samples/<name>-<hash>.<ext>, follows the bytes, and refuses a stranger", () => {
    const s = SAMPLES[0];
    const name = sampleUploadName(`/x/${sampleFile(s)}`, new Uint8Array([1]));
    expect(name).toMatch(new RegExp(`^samples/${s.name}-[0-9a-f]{8}\\.${s.ext}$`));
    expect(sampleUploadName(sampleFile(s), new Uint8Array([2]))).not.toBe(name);
    expect(() => sampleUploadName("other.png", new Uint8Array([1]))).toThrow(/not a sample/);
  });
});
