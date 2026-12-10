import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { fileStore, localFileStore, verifyLocalToken, writeLocal } from "./fileStore";
import { keyService } from "./keyService";

const env = { NODE_ENV: "test" } as NodeJS.ProcessEnv;
const tokenOf = (url: string) => new URL(url, "http://x").searchParams.get("t");

describe("local file store links", () => {
  it("verifies for its key and method within its window, and no other", async () => {
    const now = new Date("2026-01-01T12:00:00Z").getTime();
    vi.useFakeTimers({ now });
    const store = localFileStore(await mkdtemp(join(tmpdir(), "files-")), env)!;
    const { url } = await store.uploadUrl("abc123", { type: "image/jpeg", bytes: 10, expiresIn: 600 });
    expect(url).toMatch(/^\/dev\/files\/abc123\?t=/);
    const token = tokenOf(url);
    vi.useRealTimers();
    expect(verifyLocalToken(token, "abc123", "PUT", env, now)).toBe(true);
    expect(verifyLocalToken(token, "abc123", "PUT", env, now + 599_000)).toBe(true);
    expect(verifyLocalToken(token, "abc123", "PUT", env, now + 601_000)).toBe(false);
    expect(verifyLocalToken(token, "other", "PUT", env, now)).toBe(false);
    expect(verifyLocalToken(token, "abc123", "GET", env, now)).toBe(false);
    expect(verifyLocalToken("junk", "abc123", "PUT", env, now)).toBe(false);
  });

  it("keeps a stored size until removed, and refuses path keys", async () => {
    const dir = await mkdtemp(join(tmpdir(), "files-"));
    const store = localFileStore(dir, env)!;
    expect(await store.head("k1")).toBeNull();
    await writeLocal(dir, "k1", new Uint8Array(42));
    expect(await store.head("k1")).toBe(42);
    await store.remove("k1");
    expect(await store.head("k1")).toBeNull();
    await expect(store.head("../escape")).rejects.toThrow();
  });
});

describe("key service", () => {
  it("round-trips 32 bytes for its group and throws for another", () => {
    const service = keyService(env)!;
    const key = new Uint8Array(randomBytes(32));
    const wrapped = service.wrap(key, "group-1");
    expect(wrapped).not.toContain(Buffer.from(key).toString("base64url"));
    expect(Array.from(service.unwrap(wrapped, "group-1"))).toEqual(Array.from(key));
    expect(() => service.unwrap(wrapped, "group-2")).toThrow();
  });
});

describe("deployed without a vendor or secret", () => {
  it("has neither a store nor a key service", () => {
    const staging = { NODE_ENV: "production", APP_ENV: "staging" } as NodeJS.ProcessEnv;
    expect(fileStore(staging)).toBeNull();
    expect(keyService(staging)).toBeNull();
  });
});
