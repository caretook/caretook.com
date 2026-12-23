import { describe, expect, it } from "vitest";
import { readEntryPeople } from "./entryPeopleRead";

const SAM = "u-sam";
const ANA = "u-ana";
const GONE = "u-gone";
const memberIds = new Set([SAM, ANA]);
const event = { kind: "event", createdBy: ANA, details: null };

let n = 0;
const link = (role: string, who: { userId: string } | { name: string }, claimed = false) => ({
  id: `l${++n}`,
  role,
  userId: null,
  name: null,
  contactId: null,
  contact: null,
  claimed,
  ...who,
});
type Link = ReturnType<typeof link>;

const read = (links: Link[], needed: string[] = [], canNeed = true) =>
  readEntryPeople({ entry: event, links, needs: needed.map((role) => ({ role })), memberIds, canNeed });

describe("readEntryPeople", () => {
  it("has a needed role nobody is in open", () => {
    const { roles, open, needed } = read([], ["driver"]);
    expect(roles).toEqual([]);
    expect(open).toEqual([{ role: "driver", stored: "driver" }]);
    expect([...needed.read]).toEqual(["driver"]);
    expect([...needed.stored]).toEqual(["driver"]);
  });

  it("has a filled role needed but not open: by a member or a typed name", () => {
    for (const who of [{ userId: SAM }, { name: "Cousin Lee" }]) {
      const { open, needed } = read([link("driver", who)], ["driver"]);
      expect(open).toEqual([]);
      expect(needed.stored.has("driver")).toBe(true);
    }
  });

  it("keeps a role open that only a former member or a blanked name is in", () => {
    const links = [link("driver", { userId: GONE }), link("driver", { name: "" })];
    expect(read(links, ["driver"]).open).toEqual([{ role: "driver", stored: "driver" }]);
  });

  it("without canNeed has no needs and none open, and still has the people", () => {
    const { roles, open, needed, needs, links } = read(
      [link("going", { userId: SAM }, true)],
      ["driver"],
      false,
    );
    expect(open).toEqual([]);
    expect(needs).toEqual([]);
    expect([...needed.read, ...needed.stored]).toEqual([]);
    expect(roles.map(({ role }) => role)).toEqual(["going"]);
    expect(links).toHaveLength(1);
  });

  it("has no needs on a note, even one stored, and still its people", () => {
    const note = { ...event, kind: "note" };
    const found = readEntryPeople({
      entry: note,
      links: [link("phoneSupport", { userId: SAM })],
      needs: [{ role: "with" }, { role: "phoneSupport" }],
      memberIds,
      canNeed: true,
    });
    expect(found.open).toEqual([]);
    expect(found.needs).toEqual([]);
    expect([...found.needed.read, ...found.needed.stored]).toEqual([]);
    expect(found.roles.map(({ role }) => role)).toEqual(["with"]);
  });

  it("gives back the links, claimed or not, and the stored needs, unchanged", () => {
    const links = [link("with", { userId: SAM }, true), link("with", { userId: GONE })];
    const needs = [{ id: "n1", role: "with" }];
    const result = readEntryPeople({ entry: event, links, needs, memberIds, canNeed: true });
    expect(result.links).toBe(links);
    expect(result.links.map(({ claimed }) => claimed)).toEqual([true, false]);
    expect(result.needs).toBe(needs);
  });

  it("holds: a member in any role, not a former member or a typed name", () => {
    const { holds } = read([
      link("driver", { userId: SAM }),
      link("going", { userId: GONE }),
      link("going", { name: ANA }),
    ]);
    expect(holds(SAM)).toBe(true);
    expect(holds(GONE)).toBe(false);
    expect(holds(ANA)).toBe(false);
  });

  it("openWithout: the stored needs that losing some rows would leave open", () => {
    const sam = link("driver", { userId: SAM }, true);
    const ana = link("with", { userId: ANA }, true);
    const { openWithout } = read([sam, ana], ["driver", "with"]);
    expect(openWithout([])).toEqual([]);
    expect(openWithout([sam.id])).toEqual(["driver"]);
    expect(openWithout([sam.id, ana.id])).toEqual(["driver", "with"]);
    expect(read([sam], ["driver"], false).openWithout([sam.id])).toEqual([]);
  });

  it("holds a role by a row whose role fits the entry only", () => {
    expect(read([link("gave", { userId: SAM })]).holds(SAM)).toBe(false);
  });

  describe("an event's With", () => {
    it("shows as Going, one person once", () => {
      const links = [link("with", { userId: SAM }), link("going", { userId: SAM })];
      const { roles, holds } = read(links);
      expect(roles).toEqual([
        { role: "going", people: [{ type: "member", userId: SAM, linkIds: links.map(({ id }) => id) }] },
      ]);
      expect(holds(SAM)).toBe(true);
    });

    it("needed, reads as Going and is claimed as With", () => {
      const { open, needed } = read([], ["with"]);
      expect(open).toEqual([{ role: "going", stored: "with" }]);
      expect([...needed.read]).toEqual(["going"]);
      expect([...needed.stored]).toEqual(["with"]);
    });

    it("needed beside Going, is one open role, claimed as Going", () => {
      const { open, needed } = read([], ["with", "going"]);
      expect(open).toEqual([{ role: "going", stored: "going" }]);
      expect([...needed.read]).toEqual(["going"]);
      expect([...needed.stored].sort()).toEqual(["going", "with"]);
    });

    it("fills a need for Going, and Going one for With", () => {
      expect(read([link("with", { userId: SAM })], ["going"]).open).toEqual([]);
      expect(read([link("going", { userId: SAM })], ["with"]).open).toEqual([]);
    });
  });
});
