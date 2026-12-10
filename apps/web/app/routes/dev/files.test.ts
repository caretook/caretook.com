import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fileStore } from "@caretook/data";

import { action, loader } from "./files";

// The route against the real local store: links come from its own
// `uploadUrl` and `downloadUrl`, the folder is a temp one.

const ORIGIN = "http://localhost";
const KEY = "doc-key_1";
const BYTES = new Uint8Array([1, 2, 3, 250, 251, 252]);

let dir: string;

const store = () => {
  const made = fileStore();
  if (!made) throw new Error("no store");
  return made;
};

const call = (method: string, link: string, key = KEY, body?: Uint8Array) => {
  const request = new Request(`${ORIGIN}${link}`, {
    method,
    body: body ? new Blob([body as BlobPart]) : undefined,
  });
  const args = { request, params: { key } } as never;
  return method === "GET" ? loader(args) : action(args);
};

const putLink = async () =>
  (await store().uploadUrl(KEY, { type: "application/octet-stream", bytes: BYTES.length, expiresIn: 60 }))
    .url;
const getLink = () => store().downloadUrl(KEY, 60);

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "files-route-"));
  vi.stubEnv("FILES_DIR", dir);
  vi.stubEnv("APP_ENV", "");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  await rm(dir, { recursive: true, force: true });
});

describe("the dev files route", () => {
  it("stores bytes from a good upload link and returns them from a good download link", async () => {
    expect((await call("PUT", await putLink(), KEY, BYTES)).status).toBe(200);
    const got = await call("GET", await getLink());
    expect(got.status).toBe(200);
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(BYTES);
  });

  it("refuses a bad token", async () => {
    const link = (await putLink()).replace(/\?t=.*/, "?t=1.bad");
    expect((await call("PUT", link, KEY, BYTES)).status).toBe(403);
    expect((await call("GET", `/dev/files/${KEY}`)).status).toBe(403);
  });

  it("refuses an expired token", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
    const link = await putLink();
    vi.setSystemTime(new Date("2030-01-01T00:02:00Z"));
    expect((await call("PUT", link, KEY, BYTES)).status).toBe(403);
  });

  it("refuses a download link used for a PUT, and a link for another key", async () => {
    expect((await call("PUT", await getLink(), KEY, BYTES)).status).toBe(403);
    expect((await call("PUT", await putLink(), "other-key", BYTES)).status).toBe(403);
  });

  it("is a 404 with the dev UI off", async () => {
    const put = await putLink();
    const get = await getLink();
    vi.stubEnv("NODE_ENV", "production");
    expect((await call("PUT", put, KEY, BYTES)).status).toBe(404);
    expect((await call("GET", get)).status).toBe(404);
  });
});
