import { careGroupService, providerService } from "@caretook/data";
import { describe, expect, it } from "vitest";
// The app's own builders (pure, no React): the links must be the paths the app routes.
import { appUrls } from "../../../../apps/web/app/lib/app-shell/appUrls";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import {
  callTool,
  connectAssistant,
  enablePasswordSignIn,
  mcpHandler,
  mcpPost,
  textOf,
  TEST_ORIGIN,
  toolRequest,
} from "./testing";

// list_care_periods, add_care_period, update_care_period and
// remove_care_period through /mcp with tokens from the real OAuth dance: the
// track's ends and current period, a correction moving a start, a soft
// delete, the service's refusals under the tool's field names and the
// grant's and the group's limits. All data is fictional.

const handler = mcpHandler();
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

type Listed = {
  id: string;
  type: string;
  placeName: string | null;
  startedAt: string;
  endedAt: string | null;
  current: boolean;
};

const world = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  for (const who of [owner, caretaker]) await enablePasswordSignIn(who.user.id);
  const { group } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
  // The caretaker's other group: its provider is never this group's place.
  const { group: other } = await createGroup(caretaker);
  ok(await careGroupService.update(owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }));
  const hospital = ok(
    await providerService.create(owner.ctx, { groupId: group.id, type: "practice", name: "Mercy General" }),
  )!;
  const elsewhere = ok(
    await providerService.create(caretaker.ctx, { groupId: other.id, type: "practice", name: "Elsewhere" }),
  )!;
  const connect = async (scope: "read" | "readWrite" = "readWrite") =>
    (await connectAssistant({ email: caretaker.user.email, groupId: group.id, scope })).tokens.access_token;
  return { owner, caretaker, group, other, hospital, elsewhere, connect };
};

const listed = async (token: string) =>
  (await callTool(handler, token, "list_care_periods")).structuredContent.periods as Listed[];

const at = (iso: string) => new Date(iso).getTime();

describe("care period tools", () => {
  it("a hospital period after home ends home there and is current; a correction and a delete follow", async () => {
    const w = await world();
    const token = await w.connect();
    const empty = await callTool(handler, token, "list_care_periods");
    expect(empty.structuredContent.periods).toEqual([]);

    const home = await callTool(handler, token, "add_care_period", {
      type: "home",
      startedOn: daysAgo(60).toISOString().slice(0, 10),
    });
    expect(home.isError).toBeFalsy();
    expect(textOf(home)).toContain(
      `${TEST_ORIGIN}${appUrls.period(w.group.id, home.structuredContent.period.id)}`,
    );
    const hospitalStart = daysAgo(3).toISOString();
    const admitted = await callTool(handler, token, "add_care_period", {
      type: "hospital",
      placeProviderId: w.hospital.id,
      placeDetail: "Room 318, bed A",
      startedAt: hospitalStart,
    });
    expect(admitted.isError).toBeFalsy();
    const homeId = home.structuredContent.period.id as string;
    const hospitalId = admitted.structuredContent.period.id as string;

    let periods = await listed(token);
    expect(periods.map((p) => p.id)).toEqual([hospitalId, homeId]);
    expect(periods[0]).toMatchObject({
      type: "hospital",
      placeName: "Mercy General",
      placeDetail: "Room 318, bed A",
      current: true,
      endedAt: null,
    });
    expect(periods[1]).toMatchObject({ type: "home", current: false });
    expect(at(periods[1]!.endedAt!)).toBe(at(periods[0]!.startedAt));
    expect(at(periods[0]!.startedAt)).toBe(at(hospitalStart));

    // A correction moves the start and the list follows (home's end moves with it).
    const moved = daysAgo(5).toISOString();
    const updated = await callTool(handler, token, "update_care_period", {
      periodId: hospitalId,
      startedAt: moved,
    });
    expect(updated.isError).toBeFalsy();
    expect(updated.structuredContent).toMatchObject({ changed: ["startedAt"] });
    periods = await listed(token);
    expect(at(periods[0]!.startedAt)).toBe(at(moved));
    expect(at(periods[1]!.endedAt!)).toBe(at(moved));

    // A remove leaves home current, the period kept as a soft delete.
    const removed = await callTool(handler, token, "remove_care_period", { periodId: hospitalId });
    expect(removed.isError).toBeFalsy();
    periods = await listed(token);
    expect(periods).toMatchObject([{ id: homeId, current: true, endedAt: null }]);
  });

  it("refuses a future start and another group's provider as the place, naming the input", async () => {
    const w = await world();
    const token = await w.connect();
    const future = await callTool(handler, token, "add_care_period", {
      type: "hospital",
      startedAt: new Date(Date.now() + 3 * DAY).toISOString(),
    });
    expect(future.isError).toBe(true);
    expect(future.structuredContent).toMatchObject({
      error: { code: "carePeriodService:futureStart", issues: [{ path: "startedAt" }] },
    });
    const futureDay = await callTool(handler, token, "add_care_period", {
      type: "hospital",
      startedOn: daysAgo(-3).toISOString().slice(0, 10),
    });
    expect(futureDay.structuredContent).toMatchObject({ error: { issues: [{ path: "startedOn" }] } });

    const place = await callTool(handler, token, "add_care_period", {
      type: "hospital",
      placeProviderId: w.elsewhere.id,
      startedAt: daysAgo(1).toISOString(),
    });
    expect(place.isError).toBe(true);
    expect(place.structuredContent).toMatchObject({
      error: { code: "carePeriodService:badPlace", issues: [{ path: "placeProviderId" }] },
    });
    expect(await listed(token)).toEqual([]);
  });

  it("refuses another group's period id", async () => {
    const w = await world();
    const token = await w.connect();
    const mine = await callTool(handler, token, "add_care_period", { type: "home", startedOn: "2026-01-01" });
    expect(mine.isError).toBeFalsy();
    // The caretaker's other group has a period the caretaker may change in the app.
    const otherToken = (
      await connectAssistant({ email: w.caretaker.user.email, groupId: w.other.id, scope: "readWrite" })
    ).tokens.access_token;
    ok(
      await careGroupService.update(w.caretaker.ctx, {
        filter: byId(w.other.id),
        data: { connectorsEnabled: true },
      }),
    );
    const theirs = await callTool(handler, otherToken, "add_care_period", {
      type: "rehab",
      startedOn: "2026-01-01",
    });
    expect(theirs.isError).toBeFalsy();
    const elsewhereId = theirs.structuredContent.period.id as string;

    for (const [tool, args] of [
      ["update_care_period", { periodId: elsewhereId, type: "home" }],
      ["remove_care_period", { periodId: elsewhereId }],
    ] as const) {
      const refused = await callTool(handler, token, tool, args);
      expect(refused.isError).toBe(true);
      expect(refused.structuredContent).toMatchObject({ error: { code: "carePeriodService:notFound" } });
    }
    const stillThere = (await callTool(handler, otherToken, "list_care_periods")).structuredContent
      .periods as Listed[];
    expect(stillThere).toMatchObject([{ id: elsewhereId, type: "rehab" }]);
  });

  it("a read grant lists but can't add, update or remove", async () => {
    const w = await world();
    const writer = await w.connect();
    const added = await callTool(handler, writer, "add_care_period", {
      type: "home",
      startedOn: "2026-01-01",
    });
    const reader = await w.connect("read");
    expect(await listed(reader)).toMatchObject([{ id: added.structuredContent.period.id }]);
    for (const [tool, args] of [
      ["add_care_period", { type: "hospital", startedAt: daysAgo(1).toISOString() }],
      ["update_care_period", { periodId: added.structuredContent.period.id, type: "rehab" }],
      ["remove_care_period", { periodId: added.structuredContent.period.id }],
    ] as const) {
      const refused = await mcpPost(handler, reader, toolRequest(tool, args));
      expect(refused.status).toBe(403);
      expect(refused.headers.get("www-authenticate")).toContain("insufficient_scope");
    }
    expect(await listed(writer)).toHaveLength(1);
  });

  it("links to the app's care period pages", async () => {
    const w = await world();
    const token = await w.connect();
    const listedAll = await callTool(handler, token, "list_care_periods");
    expect(listedAll.structuredContent.url).toBe(`${TEST_ORIGIN}${appUrls.periods(w.group.id)}`);
    const added = await callTool(handler, token, "add_care_period", {
      type: "home",
      startedOn: "2026-01-01",
    });
    const id = added.structuredContent.period.id as string;
    expect(added.structuredContent.url).toBe(`${TEST_ORIGIN}${appUrls.period(w.group.id, id)}`);
    const updated = await callTool(handler, token, "update_care_period", {
      periodId: id,
      placeDetail: "Den",
    });
    expect(updated.structuredContent.url).toBe(`${TEST_ORIGIN}${appUrls.period(w.group.id, id)}`);
    const removed = await callTool(handler, token, "remove_care_period", { periodId: id });
    expect(removed.structuredContent.url).toBe(`${TEST_ORIGIN}${appUrls.periods(w.group.id)}`);
  });
});
