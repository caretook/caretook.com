import type { UsageEvent } from "@caretook/data/domain";

import { usageEventService, usageReportService } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createUser, createWorld, ok } from "../../../data/test/fixtures";
import { clientFor, codeOf } from "../testing";

// `admin.usage.summary` and the report behind it: staff only, people and
// groups counted once over the period and per UTC day, the period's edge,
// pages by screen and Jot's funnel. The events are made up, recorded through
// usageEventService for made-up people; each test reads its own far-off days,
// so other files' events in the same database never land in its period.

const DAY_MS = 24 * 60 * 60 * 1000;

const event = (at: number, set: Partial<UsageEvent> = {}): UsageEvent =>
  ({
    id: randomUUID(),
    name: "page.opened",
    at: new Date(at).toISOString(),
    release: "abc1234",
    fields: { screen: "groups/timeline" },
    ...set,
  }) as UsageEvent;

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

describe("admin.usage.summary", () => {
  it("is for support and admin, for 7, 30 or 90 days only", async () => {
    const member = await createUser("usage-member");
    const support = await createUser("usage-support", "support");
    const admin = await createUser("usage-admin", "admin");

    expect(await codeOf(clientFor(null).admin.usage.summary({ days: 7 }))).toBe("UNAUTHORIZED");
    expect(await codeOf(clientFor(member.ctx.authUser).admin.usage.summary({ days: 7 }))).toBe("FORBIDDEN");
    expect(await usageReportService.summary(member.ctx, { days: 7 })).toMatchObject({
      code: "staff:notAllowed",
    });

    expect((await clientFor(support.ctx.authUser).admin.usage.summary({ days: 7 })).byDay).toHaveLength(7);
    expect((await clientFor(admin.ctx.authUser).admin.usage.summary({ days: 90 })).byDay).toHaveLength(90);
    const fourteen = clientFor(admin.ctx.authUser).admin.usage.summary({ days: 14 as 7 });
    expect(await codeOf(fourteen)).toBe("BAD_REQUEST");
  });
});

describe("admin.usage.database", () => {
  it("is for support and admin, for 7, 30 or 90 days only", async () => {
    const member = await createUser("counts-api-member");
    const support = await createUser("counts-api-support", "support");

    expect(await codeOf(clientFor(null).admin.usage.database({ days: 7 }))).toBe("UNAUTHORIZED");
    expect(await codeOf(clientFor(member.ctx.authUser).admin.usage.database({ days: 7 }))).toBe("FORBIDDEN");
    const counts = await clientFor(support.ctx.authUser).admin.usage.database({ days: 30 });
    expect(counts.accounts.some((a) => a.id === support.user.id)).toBe(true);
    const fourteen = clientFor(support.ctx.authUser).admin.usage.database({ days: 14 as 7 });
    expect(await codeOf(fourteen)).toBe("BAD_REQUEST");
  });
});

describe("usageReportService.summary", () => {
  it("counts people and groups once, per day with zeros, and pages by screen, within the period", async () => {
    const NOW = Date.parse("2040-03-10T12:00:00.000Z");
    const world = await createWorld({ members: ["caretaker"] });
    const support = await createUser("usage-reader", "support");
    const { owner, caretaker } = world.u;
    const groupId = world.groupId;
    const yesterday = NOW - DAY_MS;

    ok(
      await usageEventService.record(owner.ctx, {
        now: NOW,
        events: [
          event(yesterday, { groupId }),
          event(yesterday + 60_000, { groupId, fields: { screen: "groups/todos" } }),
          event(NOW - 8 * DAY_MS, { groupId, fields: { screen: "settings" } }),
        ],
      }),
    );
    ok(
      await usageEventService.record(caretaker.ctx, {
        now: NOW,
        events: [event(yesterday, { groupId }), event(NOW - 60_000, { groupId })],
      }),
    );

    const week = ok(await usageReportService.summary(support.ctx, { days: 7, now: NOW }));
    expect(week).toMatchObject({ activePeople: 2, activeGroups: 1 });
    expect(week.byDay.map((d) => d.day)).toEqual(
      Array.from({ length: 7 }, (_, i) => day(NOW - (6 - i) * DAY_MS)),
    );
    expect(week.byDay.filter((d) => d.people > 0)).toEqual([
      { day: day(yesterday), people: 2, groups: 1 },
      { day: day(NOW), people: 1, groups: 1 },
    ]);
    expect(week.byDay.filter((d) => d.people === 0)).toHaveLength(5);
    expect(week.pages).toEqual([
      { screen: "groups/timeline", count: 3, people: 2 },
      { screen: "groups/todos", count: 1, people: 1 },
    ]);
    expect(week.events).toEqual([{ name: "page.opened", count: 4, people: 2 }]);

    const month = ok(await usageReportService.summary(support.ctx, { days: 30, now: NOW }));
    expect(month.byDay).toHaveLength(30);
    expect(month.byDay.find((d) => d.day === day(NOW - 8 * DAY_MS))).toMatchObject({ people: 1, groups: 1 });
    expect(month.pages).toContainEqual({ screen: "settings", count: 1, people: 1 });
    expect(month.events).toEqual([{ name: "page.opened", count: 5, people: 2 }]);
  });

  it("counts Jot's funnel as recorded", async () => {
    const NOW = Date.parse("2041-07-20T09:00:00.000Z");
    const ana = await createUser("usage-jot");
    const support = await createUser("usage-jot-reader", "support");
    const at = NOW - 60_000;
    const saved = (fields: Partial<Extract<UsageEvent, { name: "jot.saved" }>["fields"]>) =>
      event(at, {
        name: "jot.saved",
        fields: {
          mode: "parsed",
          parts: "one",
          kinds: ["vital"],
          kindChanged: false,
          noteFallback: false,
          seconds: "under5",
          ...fields,
        },
      });
    ok(
      await usageEventService.record(ana.ctx, {
        now: NOW,
        events: [
          saved({}),
          saved({ mode: "plain", kinds: ["note"], noteFallback: true, seconds: "under15" }),
          saved({ kindChanged: true, seconds: "under15" }),
          event(at, { name: "jot.editOpened", fields: { kind: "vital" } }),
          event(at, { name: "jot.command", fields: { command: "day" } }),
          event(at, { name: "jot.abandoned", fields: { mode: "parsed", seconds: "over60" } }),
        ],
      }),
    );

    const report = ok(await usageReportService.summary(support.ctx, { days: 7, now: NOW }));
    expect(report.jot).toEqual({
      saved: 3,
      plain: 1,
      kindChanged: 1,
      noteFallback: 1,
      editOpened: 1,
      commands: 1,
      abandoned: 1,
      seconds: { under5: 1, under15: 2, under60: 0, over60: 0 },
    });
    expect(report.events[0]).toEqual({ name: "jot.saved", count: 3, people: 1 });
  });
});
