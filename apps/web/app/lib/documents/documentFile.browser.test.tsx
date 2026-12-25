import { MAX_FILE_BYTES, SEAL_IV_BYTES, SEAL_OVERHEAD, SEAL_TAG_BYTES } from "@caretook/data/domain";
import { describe, expect, test, vi } from "vitest";
import {
  FILE_AAD,
  newFileKey,
  open,
  prepareFile,
  PREVIEW_AAD,
  PREVIEW_MAX_SIDE,
  seal,
  sniffType,
  toBase64Url,
  unwrapFileKey,
  wrapFileKey,
  type PreparedFile,
} from "./documentFile";

const toJpeg = vi.hoisted(() => vi.fn<(asked: { photo: string; maxSide: number }) => Promise<object>>());
// As Capacitor's proxy does, the plugin answers any property, `then` too, so resolving a promise to it hangs.
vi.mock("@capacitor/core", () => ({
  registerPlugin: () =>
    new Proxy({}, { get: (_, name) => (name === "toJpeg" ? toJpeg : () => new Promise(() => undefined)) }),
}));

// The device's file module in real Chromium: its canvas and Web Crypto. Every
// image is drawn here; the PDF is a few bytes written by hand.

const DOC = "0b9c6a52-5d2e-4f43-9a51-1f0c3e7d2a10";
const OTHER_DOC = "7f3e1c0a-2b4d-4e6f-8a9b-0c1d2e3f4a5b";

const drawn = (width: number, height: number, type: string) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas");
  context.fillStyle = "#3a7";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#a37";
  context.fillRect(0, 0, width / 2, height / 2);
  // Encoded at once: toBlob waits for the tab's idle time, a second for each drawing.
  const url = canvas.toDataURL(type);
  if (!url.startsWith(`data:${type};base64,`)) throw new Error(`Could not draw a ${type}`);
  return new Blob([Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0))], { type });
};

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const text = (s: string) => new TextEncoder().encode(s);
const PDF = text("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n");
const HEIC_HEADER = new Uint8Array([0, 0, 0, 0x18, ...text("ftypheic"), 0, 0, 0, 0, ...text("mif1heic")]);

const sizeOf = async (bytes: Uint8Array<ArrayBuffer>) => {
  const image = await createImageBitmap(new Blob([bytes]));
  const size = { width: image.width, height: image.height };
  image.close();
  return size;
};

const prepared = (result: PreparedFile | { refusal: string }) => {
  if ("refusal" in result) throw new Error(`Refused: ${result.refusal}`);
  return result;
};

describe("sniffType", () => {
  test("names each allowed type and HEIC by the first bytes, and refuses anything else", async () => {
    expect(sniffType(await bytesOf(drawn(4, 4, "image/jpeg")))).toBe("image/jpeg");
    expect(sniffType(await bytesOf(drawn(4, 4, "image/png")))).toBe("image/png");
    expect(sniffType(await bytesOf(drawn(4, 4, "image/webp")))).toBe("image/webp");
    expect(sniffType(PDF)).toBe("application/pdf");
    expect(sniffType(HEIC_HEADER)).toBe("image/heic");
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>';
    expect(sniffType(text(svg))).toBeNull();
    // A text file renamed .jpg is refused by its bytes, not its name or type.
    const renamed = new File(["Grandma Edie's shopping list"], "card.jpg", { type: "image/jpeg" });
    expect(sniffType(await bytesOf(renamed))).toBeNull();
    expect(await prepareFile(renamed)).toEqual({ refusal: "notAllowedType" });
  });
});

describe("prepareFile", () => {
  test("a large PNG comes back as a JPEG at most 2000 px, with a preview at most 320 px", async () => {
    const file = prepared(await prepareFile(drawn(3000, 1500, "image/png")));
    expect(file.mime).toBe("image/jpeg");
    expect(sniffType(file.bytes)).toBe("image/jpeg");
    expect(await sizeOf(file.bytes)).toEqual({ width: 2000, height: 1000 });
    expect(file.preview).not.toBeNull();
    const preview = file.preview ?? new Uint8Array();
    expect(sniffType(preview)).toBe("image/jpeg");
    expect(await sizeOf(preview)).toEqual({ width: PREVIEW_MAX_SIDE, height: PREVIEW_MAX_SIDE / 2 });
  });

  test("an image prepares in a tab that never has idle time", async () => {
    const png = drawn(600, 300, "image/png");
    // canvas.toBlob encodes only in the tab's idle time, which a busy tab may lack for a second
    // per call, two per photo: stood in for here by never calling back.
    const starved = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(() => {});
    try {
      expect(prepared(await prepareFile(png)).mime).toBe("image/jpeg");
    } finally {
      starved.mockRestore();
    }
  });

  test("a PDF comes back unchanged with no preview; an over-cap file is too large", async () => {
    const file = prepared(await prepareFile(new Blob([PDF])));
    expect(file).toEqual({ mime: "application/pdf", bytes: PDF, preview: null });
    const big = new Uint8Array(MAX_FILE_BYTES + 1);
    big.set(PDF);
    expect(await prepareFile(new Blob([big]))).toEqual({ refusal: "tooLarge" });
  });

  test("a HEIC the browser can't decode is refused as unsupported, not as a wrong type", async () => {
    expect(await prepareFile(new Blob([HEIC_HEADER]))).toEqual({ refusal: "heicUnsupported" });
  });

  test("a HEIC the page can't decode is decoded by an Android phone, and refused when it can't either", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("BUILD_TARGET", "native");
    vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "android" });
    try {
      const jpeg = toBase64Url(await bytesOf(drawn(800, 400, "image/jpeg")));
      toJpeg.mockResolvedValueOnce({ jpeg });
      const file = prepared(await prepareFile(new Blob([HEIC_HEADER])));
      expect(toJpeg).toHaveBeenCalledExactlyOnceWith({ photo: toBase64Url(HEIC_HEADER), maxSide: 2000 });
      expect(file.mime).toBe("image/jpeg");
      expect(await sizeOf(file.bytes)).toEqual({ width: 800, height: 400 });
      toJpeg.mockResolvedValueOnce({ failed: "unreadable" }).mockRejectedValueOnce(new Error("no plugin"));
      for (const calls of [1, 2]) {
        expect(await prepareFile(new Blob([HEIC_HEADER]))).toEqual({ refusal: "heicUnsupported" });
        expect(warn).toHaveBeenCalledTimes(calls);
      }
    } finally {
      warn.mockRestore();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});

describe("the envelope", () => {
  test("seal then open round-trips; another aad or a flipped byte throws", async () => {
    const key = newFileKey();
    const bytes = text("Grandma Edie's insurance card");
    const sealed = await seal(key, bytes, FILE_AAD(DOC));
    expect(sealed.length).toBe(bytes.length + SEAL_OVERHEAD);
    expect(await open(key, sealed, FILE_AAD(DOC))).toEqual(bytes);
    await expect(open(key, sealed, PREVIEW_AAD(DOC))).rejects.toThrow();
    await expect(open(key, sealed, FILE_AAD(OTHER_DOC))).rejects.toThrow();
    for (const at of [0, sealed.length - 1]) {
      const flipped = sealed.slice();
      flipped[at] = (flipped[at] ?? 0) ^ 1;
      await expect(open(key, flipped, FILE_AAD(DOC))).rejects.toThrow();
    }
    await expect(open(newFileKey(), sealed, FILE_AAD(DOC))).rejects.toThrow();
  });

  test("a sealed blob shorter than the IV plus the tag is refused", async () => {
    const short = new Uint8Array(SEAL_IV_BYTES + SEAL_TAG_BYTES - 1);
    await expect(open(newFileKey(), short, FILE_AAD(DOC))).rejects.toThrow();
  });

  test("a wrapped file key unwraps for its document only", async () => {
    const groupKey = newFileKey();
    const fileKey = newFileKey();
    const wrapped = await wrapFileKey(groupKey, fileKey, DOC);
    expect(wrapped).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await unwrapFileKey(groupKey, wrapped, DOC)).toEqual(fileKey);
    await expect(unwrapFileKey(groupKey, wrapped, OTHER_DOC)).rejects.toThrow();
    await expect(unwrapFileKey(newFileKey(), wrapped, DOC)).rejects.toThrow();
  });
});
