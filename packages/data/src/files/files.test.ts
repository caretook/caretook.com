import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { fileStore, localFileStore, verifyLocalToken, writeLocal } from "./fileStore";
import { EncryptCommand } from "@aws-sdk/client-kms";
import { keyService, kmsKeyService, kmsRegion, type KmsClient } from "./keyService";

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
  it("round-trips 32 bytes for its group and throws for another", async () => {
    const service = keyService(env)!;
    const key = new Uint8Array(randomBytes(32));
    const wrapped = await service.wrap(key, "group-1");
    expect(wrapped).not.toContain(Buffer.from(key).toString("base64url"));
    expect(Array.from(await service.unwrap(wrapped, "group-1"))).toEqual(Array.from(key));
    await expect(service.unwrap(wrapped, "group-2")).rejects.toThrow();
  });
});

const KEY_ARN = "arn:aws:kms:us-west-2:111122223333:key/00000000-0000-4000-8000-000000000001";

/** A stand-in for KMS: a ciphertext opens only under the key and context it was made with. */
const fakeKms = (): KmsClient => {
  const sealed = new Map<string, { plain: Uint8Array; keyId?: string; context: string }>();
  return {
    send: (command) => {
      if (command instanceof EncryptCommand) {
        const { Plaintext, KeyId, EncryptionContext } = command.input;
        const blob = new Uint8Array(randomBytes(48));
        sealed.set(Buffer.from(blob).toString("hex"), {
          plain: Plaintext!,
          keyId: KeyId,
          context: JSON.stringify(EncryptionContext),
        });
        return Promise.resolve({ CiphertextBlob: blob, KeyId });
      }
      const { CiphertextBlob, KeyId, EncryptionContext } = command.input;
      const found = sealed.get(Buffer.from(CiphertextBlob!).toString("hex"));
      if (!found || found.keyId !== KeyId || found.context !== JSON.stringify(EncryptionContext))
        return Promise.reject(new Error("InvalidCiphertextException"));
      return Promise.resolve({ Plaintext: found.plain, KeyId });
    },
  };
};

describe("KMS key service", () => {
  it("wraps and unwraps through KMS with the group as context, and refuses another group", async () => {
    const service = kmsKeyService({ client: fakeKms(), keyId: KEY_ARN });
    const key = new Uint8Array(randomBytes(32));
    const wrapped = await service.wrap(key, "group-1");
    expect(Array.from(await service.unwrap(wrapped, "group-1"))).toEqual(Array.from(key));
    await expect(service.unwrap(wrapped, "group-2")).rejects.toThrow();
  });
});

describe("deployed", () => {
  const staging = { NODE_ENV: "production", APP_ENV: "staging", FILES_MASTER_KEY: "a-secret" };
  const both = { FILES_KMS_KEY_ARN: KEY_ARN, FILES_AWS_ROLE_ARN: "arn:aws:iam::111122223333:role/files" };

  it("uses KMS with both settings, and has no key service with either missing", () => {
    expect(keyService({ ...staging, ...both })).not.toBeNull();
    expect(keyService({ ...staging, FILES_KMS_KEY_ARN: KEY_ARN })).toBeNull();
    expect(keyService({ ...staging, FILES_AWS_ROLE_ARN: both.FILES_AWS_ROLE_ARN })).toBeNull();
  });

  it("logs a key ARN it can't read once, without its value, and has no key service", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const bad = { ...staging, ...both, FILES_KMS_KEY_ARN: "kms-key-typo" };
    expect(keyService(bad)).toBeNull();
    expect(keyService(bad)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("kms-key-typo");
    warn.mockRestore();
  });

  it("reads the region from the key ARN", () => {
    expect(kmsRegion(KEY_ARN)).toBe("us-west-2");
    expect(kmsRegion("not-an-arn")).toBeNull();
  });

  it("has no store without a vendor", () => {
    expect(fileStore({ NODE_ENV: "production", APP_ENV: "staging" })).toBeNull();
  });
});
