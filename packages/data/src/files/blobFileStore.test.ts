import type * as BlobSdk from "@vercel/blob";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { blobOrigins } from "./blobFileStore";
import { asLocalFileStore, fileStore, LINK_SECONDS } from "./fileStore";

// The SDK is stubbed: no test reaches Vercel Blob.
const blob = vi.hoisted(() => {
  class BlobNotFoundError extends Error {}
  return {
    BlobNotFoundError,
    issueSignedToken: vi.fn(),
    presignUrl: vi.fn(),
    get: vi.fn(),
    head: vi.fn(),
    del: vi.fn(),
  };
});
vi.mock("@vercel/blob", () => blob);

const TOKEN = "vercel_blob_rw_AbC123xyz_fictionalsecret";
const deployed = {
  NODE_ENV: "production",
  APP_ENV: "staging",
  BLOB_READ_WRITE_TOKEN: TOKEN,
} as NodeJS.ProcessEnv;
const NOW = new Date("2026-03-01T09:00:00Z").getTime();
const SIGNED = { delegationToken: "d", clientSigningToken: "c", validUntil: NOW + LINK_SECONDS * 1000 };

const store = () => {
  const s = fileStore(deployed);
  if (!s) throw new Error("no store");
  return s;
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  blob.issueSignedToken.mockResolvedValue(SIGNED);
  blob.presignUrl.mockResolvedValue({ presignedUrl: "https://signed.example/link" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("which store", () => {
  it("is Blob deployed with the token, none deployed without it, and the stand-in in dev", () => {
    expect(asLocalFileStore(fileStore(deployed))).toBeNull();
    expect(fileStore(deployed)).not.toBeNull();
    expect(fileStore({ ...deployed, APP_ENV: "production", BLOB_READ_WRITE_TOKEN: " " })).toBeNull();
    expect(
      asLocalFileStore(fileStore({ NODE_ENV: "development", BLOB_READ_WRITE_TOKEN: TOKEN })),
    ).not.toBeNull();
  });
});

describe("reading", () => {
  it("gives the stored bytes from the private store, and null for a missing key", async () => {
    blob.get.mockResolvedValueOnce({ statusCode: 200, stream: new Response(new Uint8Array([1, 2, 3])).body });
    expect(await store().read("k-file")).toEqual(new Uint8Array([1, 2, 3]));
    expect(blob.get).toHaveBeenCalledWith("k-file", { access: "private", token: TOKEN });
    blob.get.mockResolvedValueOnce(null);
    expect(await store().read("k-gone")).toBeNull();
  });
});

describe("Blob links", () => {
  it("signs an upload for that key only, capped at the declared size and type, for the link's lifetime", async () => {
    const link = await store().uploadUrl("k-file", {
      type: "application/octet-stream",
      bytes: 1234,
      expiresIn: LINK_SECONDS,
    });
    const limits = {
      pathname: "k-file",
      validUntil: NOW + LINK_SECONDS * 1000,
      maximumSizeInBytes: 1234,
      allowedContentTypes: ["application/octet-stream"],
    };
    expect(blob.issueSignedToken).toHaveBeenCalledWith({ token: TOKEN, operations: ["put"], ...limits });
    expect(blob.presignUrl).toHaveBeenCalledWith(SIGNED, {
      operation: "put",
      access: "private",
      allowOverwrite: true,
      ...limits,
    });
    expect(link).toEqual({
      url: "https://signed.example/link",
      headers: {
        "x-vercel-blob-access": "private",
        "x-content-type": "application/octet-stream",
        "x-api-version": "13",
      },
    });
  });

  it("signs an upload that may overwrite its own key, so a retried begin can PUT again", async () => {
    // The SDK's own signing builds the URL from a fictional delegation; nothing is sent.
    const real = await vi.importActual<typeof BlobSdk>("@vercel/blob");
    blob.presignUrl.mockImplementation(real.presignUrl);
    const scope = {
      storeId: "AbC123xyz",
      pathname: "k-file",
      operations: ["put"],
      validUntil: NOW + LINK_SECONDS * 1000,
      maximumSizeInBytes: 1234,
      allowedContentTypes: ["application/octet-stream"],
    };
    const payload = Buffer.from(JSON.stringify(scope)).toString("base64url");
    blob.issueSignedToken.mockResolvedValue({ ...SIGNED, delegationToken: `${payload}.fictional` });
    const { url } = await store().uploadUrl("k-file", {
      type: "application/octet-stream",
      bytes: 1234,
      expiresIn: LINK_SECONDS,
    });
    const params = new URL(url).searchParams;
    expect(params.get("pathname")).toBe("k-file");
    expect(params.get("vercel-blob-allow-overwrite")).toBe("true");
  });

  it("signs a download of that key only, for the link's lifetime", async () => {
    expect(await store().downloadUrl("k-file", LINK_SECONDS)).toBe("https://signed.example/link");
    const scope = { pathname: "k-file", validUntil: NOW + LINK_SECONDS * 1000 };
    expect(blob.issueSignedToken).toHaveBeenCalledWith({ token: TOKEN, operations: ["get"], ...scope });
    expect(blob.presignUrl).toHaveBeenCalledWith(SIGNED, { operation: "get", access: "private", ...scope });
  });

  it("heads the stored size, or null when nothing is there", async () => {
    blob.head.mockResolvedValueOnce({ size: 512 });
    expect(await store().head("k-file")).toBe(512);
    expect(blob.head).toHaveBeenCalledWith("k-file", { token: TOKEN });
    blob.head.mockRejectedValueOnce(new blob.BlobNotFoundError());
    expect(await store().head("k-gone")).toBeNull();
    blob.head.mockRejectedValueOnce(new Error("store down"));
    await expect(store().head("k-file")).rejects.toThrow("store down");
  });

  it("removes a key, a missing one included, but not past a failure", async () => {
    blob.del.mockResolvedValueOnce(undefined);
    await store().remove("k-file");
    expect(blob.del).toHaveBeenCalledWith("k-file", { token: TOKEN });
    blob.del.mockRejectedValueOnce(new blob.BlobNotFoundError());
    await expect(store().remove("k-gone")).resolves.toBeUndefined();
    blob.del.mockRejectedValueOnce(new Error("store down"));
    await expect(store().remove("k-file")).rejects.toThrow("store down");
  });
});

describe("blobOrigins", () => {
  it("is empty without the token, else Blob's API and the store's private host", () => {
    expect(blobOrigins({})).toEqual([]);
    expect(blobOrigins({ BLOB_READ_WRITE_TOKEN: TOKEN })).toEqual([
      "https://vercel.com",
      "https://abc123xyz.private.blob.vercel-storage.com",
    ]);
  });

  it("takes Blob's API from either variable the SDK reads, the server-only one first", () => {
    const store = "https://abc123xyz.private.blob.vercel-storage.com";
    const env = {
      BLOB_READ_WRITE_TOKEN: TOKEN,
      NEXT_PUBLIC_VERCEL_BLOB_API_URL: "https://blob-api.example/x",
    };
    expect(blobOrigins(env)).toEqual(["https://blob-api.example", store]);
    expect(blobOrigins({ ...env, VERCEL_BLOB_API_URL: "https://first.example/api" })).toEqual([
      "https://first.example",
      store,
    ]);
  });

  it("says once, without the token, when a token gives no store and so no origins", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const env = { BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_not-a-store_fictionalsecret" };
    expect(blobOrigins(env)).toEqual([]);
    expect(blobOrigins(env)).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("fictionalsecret");
    warn.mockRestore();
  });
});
