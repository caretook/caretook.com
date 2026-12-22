import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { isDeployedEnv } from "../utils/deployedEnvs";
import { linkSubkey } from "../utils/linkToken";
import { blobFileStore } from "./blobFileStore";

// The store for encrypted file bytes (server only). Storage keys are random
// ids, never names or kinds. Deployed (staging, production) it is a private
// Vercel Blob store (`blobFileStore`), or none without its token. Elsewhere
// (dev, tests, CI) it is the local stand-in: bytes in a folder, reached
// through short-lived signed links on `/dev/files/<key>`.

/** Where the device PUTs bytes: the link, and the headers the PUT must carry. */
export type UploadLink = { url: string; headers: Record<string, string> };

export type FileStore = {
  /** A link the device PUTs the bytes to. */
  uploadUrl: (
    key: string,
    options: { type: string; bytes: number; expiresIn: number },
  ) => Promise<UploadLink>;
  /** A link the device GETs the bytes from. */
  downloadUrl: (key: string, expiresIn: number) => Promise<string>;
  /** The stored size in bytes, or null when nothing is stored under `key`. */
  head: (key: string) => Promise<number | null>;
  /** The stored (sealed) bytes, or null when nothing is stored under `key`. */
  read: (key: string) => Promise<Uint8Array<ArrayBuffer> | null>;
  remove: (key: string) => Promise<void>;
};

/** The stand-in: a store that also knows its folder, for the dev route. */
export type LocalFileStore = FileStore & { dir: string };

/** How long a link lasts, in seconds. */
export const LINK_SECONDS = 600;

const KEY_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;
const DEV_PURPOSE = "dev-files";

const pathFor = (dir: string, key: string) => {
  if (!KEY_PATTERN.test(key)) throw new Error("Invalid file key");
  return join(dir, key);
};

const mac = (secret: Buffer, key: string, method: string, expires: number) =>
  createHmac("sha256", secret).update(`${key}\n${method.toUpperCase()}\n${expires}`).digest("base64url");

const secretFor = (env: NodeJS.ProcessEnv) => linkSubkey(DEV_PURPOSE, env);

/** A link token: `<expiry in seconds>.<HMAC-SHA256 of key, method and expiry>`. */
const signToken = (secret: Buffer, key: string, method: string, expiresIn: number, now: number) => {
  const expires = Math.floor(now / 1000) + Math.ceil(expiresIn);
  return `${expires}.${mac(secret, key, method, expires)}`;
};

/** Whether `token` is valid for `key` and `method` now (right key, right method, not expired). */
export const verifyLocalToken = (
  token: string | null | undefined,
  key: string,
  method: string,
  env: NodeJS.ProcessEnv = process.env,
  now: number = Date.now(),
) => {
  const secret = secretFor(env);
  if (!secret || !token) return false;
  const [expiresText, given, ...rest] = token.split(".");
  const expires = Number(expiresText);
  if (rest.length || !given || !Number.isInteger(expires) || expires * 1000 < now) return false;
  const expected = Buffer.from(mac(secret, key, method, expires));
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

/** The bytes stored under `key` in `dir`, or null. */
export const readLocal = async (dir: string, key: string) => {
  try {
    return new Uint8Array(await readFile(pathFor(dir, key)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
};

export const writeLocal = async (dir: string, key: string, bytes: Uint8Array) => {
  const path = pathFor(dir, key);
  await mkdir(dir, { recursive: true });
  await writeFile(path, bytes);
};

/** The local stand-in over `dir`; null where links can't be signed. */
export const localFileStore = (dir: string, env: NodeJS.ProcessEnv = process.env): LocalFileStore | null => {
  const secret = secretFor(env);
  if (!secret) return null;
  const link = (key: string, method: string, expiresIn: number) => {
    pathFor(dir, key);
    return `/dev/files/${key}?t=${signToken(secret, key, method, expiresIn, Date.now())}`;
  };
  return {
    dir,
    uploadUrl: (key, { expiresIn }) => Promise.resolve({ url: link(key, "PUT", expiresIn), headers: {} }),
    downloadUrl: (key, expiresIn) => Promise.resolve(link(key, "GET", expiresIn)),
    head: async (key) => {
      try {
        return (await stat(pathFor(dir, key))).size;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    read: (key) => readLocal(dir, key),
    remove: async (key) => {
      await rm(pathFor(dir, key), { force: true });
    },
  };
};

/** The configured store: Blob when deployed with its token, none deployed without it, else the stand-in. */
export const fileStore = (env: NodeJS.ProcessEnv = process.env): FileStore | null => {
  if (isDeployedEnv(env.APP_ENV)) {
    const token = env.BLOB_READ_WRITE_TOKEN?.trim();
    return token ? blobFileStore(token) : null;
  }
  return localFileStore(env.FILES_DIR?.trim() || join(tmpdir(), "caretook-files"), env);
};

/** The store as the local stand-in, or null when it is another kind (or none). */
export const asLocalFileStore = (store: FileStore | null): LocalFileStore | null =>
  store && "dir" in store ? (store as LocalFileStore) : null;
