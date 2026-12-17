import type * as Data from "~/.server/data";

import { afterEach, describe, expect, it, vi } from "vitest";

import { newError } from "@caretook/data/errors";

import { loader } from "./route";

// The service is faked: its rules have their own integration tests.
const publicBySlug = vi.hoisted(() => vi.fn());
const logoBySlug = vi.hoisted(() => vi.fn());
const logError = vi.hoisted(() => vi.fn());
vi.mock("~/.server/data", async (importOriginal) => {
  const real = await importOriginal<typeof Data>();
  return { ...real, logError, registeredAppService: { publicBySlug, logoBySlug } };
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

const get = (slug: string) => loader({ params: { slug } } as never);

afterEach(() => vi.clearAllMocks());

describe("/accounts/:slug/logo", () => {
  it("serves the logo with its type and a day's cache", async () => {
    publicBySlug.mockResolvedValue({ enabled: true });
    logoBySlug.mockResolvedValue({ bytes: PNG, type: "image/png" });
    const res = await get("harbor-notes");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("public, max-age=86400");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
  });

  it("is a 404 with no logo", async () => {
    publicBySlug.mockResolvedValue({ enabled: true });
    logoBySlug.mockResolvedValue(null);
    expect((await get("harbor-notes")).status).toBe(404);
  });

  it("is a 404 for an unknown slug", async () => {
    publicBySlug.mockResolvedValue(null);
    logoBySlug.mockResolvedValue(null);
    expect((await get("nope")).status).toBe(404);
  });

  it("is a 404 for a turned-off app, even with a logo", async () => {
    publicBySlug.mockResolvedValue({ enabled: false });
    logoBySlug.mockResolvedValue({ bytes: PNG, type: "image/png" });
    expect((await get("harbor-notes")).status).toBe(404);
  });

  it("logs a failed app read and answers 500", async () => {
    publicBySlug.mockResolvedValue(newError({ code: "registeredAppService:disabled" }));
    expect((await get("harbor-notes")).status).toBe(500);
    expect(logError).toHaveBeenCalledOnce();
  });

  it("logs a failed logo read and answers 500", async () => {
    publicBySlug.mockResolvedValue({ enabled: true });
    logoBySlug.mockResolvedValue(newError({ code: "registeredAppService:disabled" }));
    expect((await get("harbor-notes")).status).toBe(500);
    expect(logError).toHaveBeenCalledOnce();
  });
});
