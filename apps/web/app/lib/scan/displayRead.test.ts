import type * as DisplayRead from "./displayRead";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Every answer here is made up.
const phone = vi.hoisted(() => ({
  log: [] as string[],
  kinds: [] as (string | null)[],
  lists: [] as (string | null)[],
  here: true,
  app: true,
  why: "phone",
  off: [] as string[],
  holds: true,
}));
vi.mock("~/lib/native/displayPhoto", () => ({
  displayModel: () => Promise.resolve(phone.here ? { model: true } : { model: false, why: phone.why }),
  holdPicture: (picture: string) => {
    phone.log.push(`hold ${picture}`);
    return Promise.resolve(phone.holds);
  },
  askPicture: (what: "kind" | "list") => {
    phone.log.push(what);
    const next = (what === "kind" ? phone.kinds : phone.lists).shift();
    if (next === "throw") return Promise.reject(new Error("gone"));
    return Promise.resolve(next ?? null);
  },
  dropPicture: () => {
    phone.log.push("drop");
    return Promise.resolve();
  },
}));
vi.mock("~/lib/native/platform", () => ({ isNativeApp: () => phone.app }));
vi.mock("./displayPicture", () => ({
  uprightJpeg: (picture: Blob) =>
    picture.size === 0 ? Promise.reject(new Error("no picture")) : Promise.resolve("JPEG"),
}));
vi.mock("~/lib/app-shell/flags", () => ({ useFlag: (name: string) => !phone.off.includes(name) }));
// A hook called as a function: the store's own snapshot, and its subscription started.
vi.mock("react", () => ({
  useSyncExternalStore: (watch: (watcher: () => void) => () => void, snapshot: () => boolean) => {
    watch(() => undefined);
    return snapshot();
  },
}));

const PHOTO = new Blob(["a drawn picture"]);
const CUFF = "120\n80\n72";
const asks = (what: string) => phone.log.filter((one) => one === what).length;

let display: typeof DisplayRead;
beforeEach(async () => {
  vi.resetModules();
  Object.assign(phone, {
    log: [],
    kinds: [],
    lists: [],
    here: true,
    app: true,
    why: "phone",
    off: [],
    holds: true,
  });
  display = await import("./displayRead");
});
afterEach(() => vi.clearAllMocks());

describe("reading a photo of a device's screen", () => {
  it("asks the kind once, then the numbers twice when the two agree, and names them", async () => {
    phone.kinds = ["Cuff\n"];
    phone.lists = [CUFF, CUFF];
    expect(await display.readDisplay(PHOTO)).toEqual({
      kind: "cuff",
      answers: [CUFF, CUFF],
      named: { values: { systolic: 120, diastolic: 80, heartRate: 72 }, look: [] },
    });
    expect(phone.log).toEqual(["hold JPEG", "kind", "list", "list", "drop"]);
  });

  it("asks the numbers a third time when the first two differ, and offers only what all three name the same", async () => {
    phone.kinds = ["oximeter"];
    phone.lists = ["97\n64", "97\n84", "97\n64"];
    const read = await display.readDisplay(PHOTO);
    expect(read).toMatchObject({ kind: "oximeter", named: { values: { spo2: 97 }, look: ["heartRate"] } });
    expect([asks("kind"), asks("list")]).toEqual([1, 3]);
  });

  it("always asks a scale's numbers three times", async () => {
    phone.kinds = ["scale"];
    phone.lists = ["70.5 kg", "70.5 kg", "70.5 kg"];
    expect(await display.readDisplay(PHOTO)).toMatchObject({
      kind: "scale",
      named: { values: { weight: 70.5 }, look: [], unit: "kg" },
    });
    expect(asks("list")).toBe(3);
  });

  it("lists nothing when the model names no kind, and leaves the kind to the person", async () => {
    phone.kinds = ["other"];
    expect(await display.readDisplay(PHOTO)).toEqual({ kind: null, answers: [] });
    phone.kinds = [null];
    expect(await display.readDisplay(PHOTO)).toEqual({ kind: null, answers: [] });
    expect([asks("kind"), asks("list"), asks("drop")]).toEqual([2, 0, 2]);
  });

  it("takes a kind that is switched off here as none, and lists nothing", async () => {
    phone.kinds = ["scale"];
    expect(await display.readDisplay(PHOTO, { kinds: ["cuff", "oximeter"] })).toEqual({
      kind: null,
      answers: [],
    });
    expect(asks("list")).toBe(0);
  });

  it("asks no kind when the caller knows it", async () => {
    phone.lists = ["98.6", "98.6"];
    expect(await display.readDisplay(PHOTO, { known: "thermometer" })).toEqual({
      kind: "thermometer",
      answers: ["98.6", "98.6"],
      // Its point written in every answer: nothing to doubt.
      named: { values: { temperature: 98.6 }, look: [], unit: "F" },
    });
    expect(phone.log).toEqual(["hold JPEG", "list", "list", "drop"]);
  });

  it("asks no kind when the words round the screen named it", async () => {
    phone.lists = [CUFF, CUFF];
    expect(await display.readDisplay(PHOTO, { seen: "cuff" })).toMatchObject({
      kind: "cuff",
      named: { values: { systolic: 120, diastolic: 80, heartRate: 72 } },
    });
    expect(phone.log).toEqual(["hold JPEG", "list", "list", "drop"]);
  });

  it("asks the kind after all when nothing of the kind the words named is read, and names the same lists as what it says", async () => {
    // A weight: no pressure. The model says a scale, which then gets its third list.
    phone.lists = ["70.5 kg", "70.5 kg", "70.5 kg"];
    phone.kinds = ["scale"];
    expect(await display.readDisplay(PHOTO, { seen: "cuff" })).toMatchObject({
      kind: "scale",
      named: { values: { weight: 70.5 }, unit: "kg" },
    });
    expect(phone.log).toEqual(["hold JPEG", "list", "list", "kind", "list", "drop"]);
    // Where the model can't say either, the words' kind stands, its numbers left to the person.
    phone.log.length = 0;
    phone.lists = ["?", "?"];
    phone.kinds = ["other"];
    expect(await display.readDisplay(PHOTO, { seen: "cuff" })).toMatchObject({
      kind: "cuff",
      named: { values: {}, look: ["systolic", "diastolic", "heartRate"] },
    });
    expect([asks("kind"), asks("list")]).toEqual([1, 2]);
  });

  it("asks the model when the words named a kind that is switched off here", async () => {
    phone.kinds = ["oximeter"];
    phone.lists = ["97\n64", "97\n64"];
    expect(await display.readDisplay(PHOTO, { seen: "cuff", kinds: ["oximeter"] })).toMatchObject({
      kind: "oximeter",
    });
    expect(asks("kind")).toBe(1);
  });

  it("keeps the other answers when one list ask fails, and offers nothing it left in doubt", async () => {
    phone.lists = [CUFF, null, CUFF];
    expect(await display.readDisplay(PHOTO, { known: "cuff" })).toEqual({
      kind: "cuff",
      answers: [CUFF, null, CUFF],
      named: { values: {}, look: ["systolic", "diastolic", "heartRate"] },
    });
  });

  it("fails when no list ask answers, when the picture is none, or when the phone can't hold it", async () => {
    phone.lists = [null, null];
    expect(await display.readDisplay(PHOTO, { known: "cuff" })).toEqual({ failed: true });
    expect(await display.readDisplay(new Blob([]), { known: "cuff" })).toEqual({ failed: true });
    phone.holds = false;
    expect(await display.readDisplay(PHOTO, { known: "cuff" })).toEqual({ failed: true });
    expect(asks("list")).toBe(2);
  });

  it("lets the picture go after a read, a failure and a throw", async () => {
    phone.lists = [CUFF, CUFF];
    await display.readDisplay(PHOTO, { known: "cuff" });
    phone.lists = [null, null];
    await display.readDisplay(PHOTO, { known: "cuff" });
    phone.lists = [CUFF, "throw"];
    expect(await display.readDisplay(PHOTO, { known: "cuff" })).toEqual({ failed: true });
    expect([asks("hold JPEG"), asks("drop")]).toEqual([3, 3]);
  });

  it("reads one picture at a time: the phone holds only one", async () => {
    phone.kinds = ["cuff"];
    phone.lists = [CUFF, CUFF, "97\n64", "97\n64"];
    const [first, second] = await Promise.all([
      display.readDisplay(PHOTO),
      display.readDisplay(PHOTO, { known: "oximeter" }),
    ]);
    expect(first).toMatchObject({ kind: "cuff" });
    expect(second).toMatchObject({ kind: "oximeter", named: { values: { spo2: 97 } } });
    expect(phone.log.indexOf("drop")).toBeLessThan(phone.log.lastIndexOf("hold JPEG"));
  });

  it("names the same answers as another kind without asking again", async () => {
    phone.lists = ["97\n64", "97\n64"];
    const read = await display.readDisplay(PHOTO, { known: "cuff" });
    if (!("named" in read)) throw new Error("no reading");
    // Two numbers alone look like a cuff with no pulse: only the person, beside the photo, can tell.
    expect(read.named.values).toEqual({ systolic: 97, diastolic: 64 });
    const before = phone.log.length;
    expect(display.namedAs(read, "oximeter")).toEqual({
      kind: "oximeter",
      answers: read.answers,
      named: { values: { spo2: 97, heartRate: 64 }, look: [] },
    });
    expect(phone.log).toHaveLength(before);
  });
});

describe("which devices this phone reads, and why none", () => {
  const settled = async () => {
    display.useDisplayReads();
    await Promise.resolve();
    await Promise.resolve();
    return display.useDisplayReads();
  };

  it("is none until the phone has answered, then every kind whose switch is on", async () => {
    expect(display.useDisplayReads()).toEqual([]);
    expect(await settled()).toEqual(["cuff", "oximeter", "thermometer", "scale"]);
    // The same list each time: a screen is not drawn again for it.
    expect(display.useDisplayReads()).toBe(display.useDisplayReads());
  });

  it("leaves out a kind whose switch is off, and has none with every switch off", async () => {
    phone.off = ["thermometerScan", "scaleScan"];
    expect(await settled()).toEqual(["cuff", "oximeter"]);
    phone.off = ["cuffScan", "oximeterScan", "thermometerScan", "scaleScan"];
    expect(display.useDisplayReads()).toEqual([]);
  });

  it("has none without the model, whatever the switches", async () => {
    phone.here = false;
    expect(await settled()).toEqual([]);
  });

  const missing = async () => {
    await settled();
    return display.useDisplayMissing();
  };

  it("says why not only where it helps: an iOS to update, or a phone that never will", async () => {
    phone.here = false;
    phone.why = "system";
    expect(display.useDisplayMissing()).toBeNull();
    expect(await missing()).toBe("update");
  });

  const NONE = ["cuffScan", "oximeterScan", "thermometerScan", "scaleScan"];
  it.each([
    ["phone", true, "unsupported"],
    ["none", true, "unsupported"],
    ["none", false, "website"],
  ])("says what never will (%s, in the app: %s) so, with every switch off too", async (why, app, said) => {
    phone.app = app;
    phone.here = false;
    phone.why = why;
    expect(await missing()).toBe(said);
    phone.off = NONE;
    expect(display.useDisplayMissing()).toBe(said);
  });

  it.each(["system", "off", "notReady"])(
    "says how to mend a phone that could (%s) only where that would read something",
    async (why) => {
      phone.here = false;
      phone.why = why;
      phone.off = NONE;
      expect(await missing()).toBeNull();
    },
  );

  it("says nothing with the model here and no switch on, nor in an app built without its kit", async () => {
    phone.off = NONE;
    expect(await missing()).toBeNull();
    phone.off = [];
    phone.here = false;
    phone.why = "build";
    expect(await missing()).toBeNull();
  });

  it("says Apple Intelligence is switched off where the phone could", async () => {
    phone.here = false;
    phone.why = "off";
    expect(await missing()).toBe("off");
  });

  it("says the model is still being fetched, and asks the phone again when the app comes back into view", async () => {
    // The page the app runs in, as far as the watcher needs it.
    const view = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("document", view);
    try {
      phone.here = false;
      phone.why = "notReady";
      expect(await missing()).toBe("notReady");
      expect(display.useDisplayReads()).toEqual([]);
      // The model arrived while the app was away: back in view, the scan is there with no restart.
      phone.here = true;
      view.dispatchEvent(new Event("visibilitychange"));
      expect(await missing()).toBeNull();
      expect(display.useDisplayReads().length).toBeGreaterThan(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("asks a phone that never will only once, however often the app comes back", async () => {
    const view = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("document", view);
    try {
      phone.here = false;
      expect(await missing()).toBe("unsupported");
      phone.here = true;
      view.dispatchEvent(new Event("visibilitychange"));
      expect(await missing()).toBe("unsupported");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says nothing where the phone can scan", async () => {
    expect(await missing()).toBeNull();
  });
});
