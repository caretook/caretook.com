import type { Api } from "../testing";

import { getDb } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createUser } from "../../../data/test/fixtures";
import { clientFor, codeOf, rejection } from "../testing";

// usage.record through the router: a valid batch stored under the caller,
// signed out refused, and a batch holding anything outside the event catalog
// refused whole. The events are made up.

type Batch = Parameters<Api["usage"]["record"]>[0];

// Ahead of any clock: the service stores it at now, so it never ages out.
const AT = "2999-01-01T00:00:00.000Z";

const opened = () => ({
  id: randomUUID(),
  name: "page.opened" as const,
  at: AT,
  release: "abc1234",
  fields: { screen: "groups/timeline" },
});

const rowsOf = (userId: string) =>
  getDb().query.usageEventSchema.findMany({ where: (t, { eq }) => eq(t.userId, userId) });

describe("usage.record", () => {
  it("stores a signed-in caller's batch under them", async () => {
    const me = await createUser("usage-api-sender");
    const events = [opened(), opened()];
    expect(await clientFor(me.ctx.authUser).usage.record({ events })).toEqual({ stored: 2 });
    expect((await rowsOf(me.user.id)).map((r) => r.id).sort()).toEqual(events.map((e) => e.id).sort());
  });

  it("refuses a signed-out caller", async () => {
    expect(await codeOf(clientFor(null).usage.record({ events: [opened()] }))).toBe("UNAUTHORIZED");
  });

  it.each([
    ["an unknown event name", { ...opened(), name: "page.closed" }],
    ["an extra field", { ...opened(), fields: { screen: "groups/timeline", title: "made-up words" } }],
  ])("refuses a batch with %s and stores none of it", async (_case, bad) => {
    const me = await createUser("usage-api-refused");
    const batch = { events: [opened(), bad] } as Batch;
    expect((await rejection(clientFor(me.ctx.authUser).usage.record(batch))).code).toBe("BAD_REQUEST");
    expect(await rowsOf(me.user.id)).toEqual([]);
  });
});
