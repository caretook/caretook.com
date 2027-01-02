import type { ScanBarcode, ScanBox, ScanText } from "@caretook/data/domain";
import { onTestFinished, vi } from "vitest";
import type { CaptureFailure, LightWeighed, Sorted, SortField } from "~/lib/native/textCapture";
import { nativePlatform } from "~/lib/native/platform";

// A phone that can scan, for component tests: the app's own reader
// (TextCapture) in Capacitor's place. In the test file:
//   vi.mock("@capacitor/core", () => import("<…>/test/standInCapture"));
// then `onPhone()` in each test. Its camera sees what a test puts in front of
// it (`capture.show`).

/** What is put before the camera: a label's or a page's lines. */
/** `height`: a row's own, where some are printed larger. */
type Shown = { lines: readonly { text: string; height?: number }[] };

const listeners = new Map<string, Set<(event: unknown) => void>>();
const tell = (event: string, what: unknown) => {
  for (const fn of listeners.get(event) ?? []) fn(what);
};

/** Starts that wait for the page to listen for the app being left and back. */
let untilHeard: (() => void)[] = [];
/** The page hears the app left and back: all that `watchAway` listens for on this phone. */
const hearsApp = () =>
  (nativePlatform() === "ios" ? ["pause", "resume", "appStateChange"] : ["resume"]).every(
    (event) => listeners.get(event)?.size,
  );

/** What a test controls and reads. `reset()` before each. */
export const capture = {
  can: true,
  /** Why the camera doesn't start, or null. */
  refuses: null as CaptureFailure | null,
  running: false,
  starts: 0,
  /** Where the camera was told to show, at its start and each time it was moved. */
  windows: [] as ScanBox[],
  still: { lines: [], barcodes: [], pages: 1, pagesRead: 1 } as ScanText & {
    pages: number;
    pagesRead: number;
  },
  read: [] as ("picture" | "pdf")[],
  asked: [] as SortField[][],
  sort: (): Promise<Sorted> => Promise.resolve({ failed: "unavailable" }),
  settingsOpened: 0,
  buzzes: 0,
  /** The kind each buzz was asked as. */
  buzzKinds: [] as ("light" | undefined)[],
  /** The camera's picture is held still, reading nothing. */
  held: false,
  /** Whether an Android phone says it has a light. */
  hasLight: true,
  /** The phone's own light, and whether it comes on when asked. */
  light: false,
  lights: true,
  /** Whether the phone finds it dark: a light nobody chose comes on only then. */
  dark: true,
  /** The limit the last scan asked the light by. */
  darkBelow: undefined as number | undefined,
  /** How dark the last scan was found, as a try says it; nothing in any other build. */
  look: {} as { seen?: number; on?: boolean },
  /** What settling the light waits for (a first word, on a phone), or null. */
  settleWait: null as Promise<void> | null,
  /** What the light a rest put out waits for before it is back (`resume`), or null. */
  resumeWait: null as Promise<void> | null,
  /** The lit camera says nothing of its own of what stood in view before: only what a test shows from then on. */
  silent: false,
  /** The still the running camera gives (a JPEG, base64), or null: it can take none. */
  photo: null as string | null,
  /** The still's size as the phone says it: a whole photo's unless a test says smaller. */
  photoSize: { width: 4032, height: 3024 } as {
    width: number;
    height: number;
    most?: boolean;
    near?: boolean;
  },
  photos: 0,
  /** The stills handed over, each after its wait. */
  photosGiven: 0,
  /** What the still waits for before it comes (a slow bridge, a camera that never answers), or null. */
  photoWait: null as Promise<void> | null,
  /** The camera fails this still, as the phone says it: no photo now, the next may come. */
  photoFails: false,
  /** A PDF's pages, each its lines, for a reading that asks for some of them (`from`, `to`); null: `still` alone. */
  pdfPages: null as readonly (readonly string[])[] | null,
  /** What each such page waits for once it is said to have started, or null. */
  pageWait: null as Promise<void> | null,
  /** The reading in hand ends after its page. */
  pdfStopped: false,
  /** What a picture's reading waits for, or null. */
  readWait: null as Promise<void> | null,
  reset: () => {
    listeners.clear();
    untilHeard = [];
    lightReturns = false;
    Object.assign(capture, {
      can: true,
      refuses: null,
      running: false,
      starts: 0,
      settingsOpened: 0,
      buzzes: 0,
      buzzKinds: [],
      held: false,
      hasLight: true,
      light: false,
      lights: true,
      dark: true,
      settleWait: null,
      resumeWait: null,
      darkBelow: undefined,
      look: {},
      silent: false,
      photo: null,
      photoSize: { width: 4032, height: 3024 },
      photos: 0,
      photosGiven: 0,
      photoWait: null,
      photoFails: false,
      pdfPages: null,
      pageWait: null,
      pdfStopped: false,
      readWait: null,
    });
    Object.assign(capture, {
      windows: [],
      read: [],
      asked: [],
      sort: () => Promise.resolve({ failed: "unavailable" }),
    });
    capture.still = { ...textOf(), pages: 1, pagesRead: 1 };
  },
  /** Puts a label, a barcode or both in front of the camera. */
  show: (label?: Shown, ...barcodes: ScanBarcode[]) => {
    if (!capture.running) return;
    const seen = textOf(label, ...barcodes);
    if (!capture.held) inView = seen;
    if (lightReturns) return;
    tell("text", seen);
  },
  /**
   * A label held and turned a little: one row by its edge goes and comes back, call after call, so each is another
   * look at it (a scan counts its looks, and one held still is one). `at` is the call's number.
   */
  turn: (label: Shown, at: number, ...barcodes: ScanBarcode[]) =>
    capture.show(at % 2 ? { lines: label.lines.slice(0, -1) } : label, ...barcodes),
  /** The label check's build says how dark it was found. */
  weighs: (weighed: LightWeighed) => tell("weighed", weighed),
  /** The phone puts the same light on again by itself: after a photo, or on a fresh camera. */
  relight: () => {
    tell("light", { on: (capture.light = false) });
    tell("light", { on: (capture.light = true) });
  },
  /** The camera ends by itself. */
  end: (why: CaptureFailure) => {
    capture.running = capture.held = capture.light = false;
    tell("ended", { why });
  },
  /**
   * The app is left (locked, a call, another app), and the phone takes the camera. `lost`: the page was asleep
   * before it could be told.
   */
  leave: ({ lost = false } = {}) => {
    const had = capture.running;
    capture.running = capture.held = capture.light = false;
    if (lost) return;
    if (had) tell("ended", { why: "left" });
    tell("pause", null);
  },
  /** In use again with nothing left: the app switcher opened and shut. */
  active: () => tell("appStateChange", { isActive: true }),
  /** The app is in front again, then in use, as an iPhone says it. */
  back: () => {
    tell("resume", null);
    capture.active();
  },
};

/** A label's text as the camera gives it: each line in its place, followed. */
export const textOf = (label?: Shown, ...barcodes: ScanBarcode[]): ScanText => ({
  lines: (label?.lines ?? []).map(({ text, height = 12 }, i) => ({
    text,
    id: `line-${i}`,
    // As wide as its words: rows that all ended at one place would look cut there by the edge of view.
    box: { x: 20, y: 20 + i * 16, width: 6 * text.length, height },
  })),
  barcodes,
});

/** This page is the app on a phone until the test ends. */
export const onPhone = (platform: "ios" | "android" = "ios") => {
  vi.stubEnv("BUILD_TARGET", "native");
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => platform });
  onTestFinished(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
};

/** What the running camera last saw. */
let inView: ScanText | null = null;
/** The light was on as the scan came to rest. */
let wantedAtRest = false;
/** That light is on its way back: what is in view isn't said until it is. */
let lightReturns = false;
const PLUGIN = {
  available: () => Promise.resolve({ camera: capture.can, model: false, light: capture.hasLight }),
  // The page asks for the camera and for the app's events side by side, and on a busy machine the events come well
  // after: a camera that ran first would let a test leave the app and come back unheard.
  start: async ({ window }: { window: ScanBox }) => {
    if (!hearsApp()) await new Promise<void>((done) => untilHeard.push(done));
    capture.starts++;
    capture.windows.push(window);
    inView = null;
    if (capture.refuses) return { failed: capture.refuses };
    capture.running = true;
    return { ok: true };
  },
  place: ({ window }: { window: ScanBox }) => Promise.resolve(void capture.windows.push(window)),
  stop: () => {
    capture.light = false;
    return Promise.resolve(void (capture.running = false));
  },
  light: ({ on }: { on: boolean }) => {
    // As the phone: going out is told, and answered too.
    if (!on && capture.light) tell("light", { on: false });
    return Promise.resolve({ on: (capture.light = on && capture.running && capture.lights) });
  },
  // As the phone: one that is on stays; what comes on, or is found not to be needed, is told.
  settle: async ({ light, darkBelow }: { light: boolean; darkBelow?: number }) => {
    capture.darkBelow = darkBelow;
    await capture.settleWait;
    if (light && !capture.light && capture.running && capture.lights)
      tell("light", { on: (capture.light = darkBelow === undefined || capture.dark) });
    // What is in view is said again once it has answered.
    if (light && !capture.silent)
      setTimeout(() => capture.running && !capture.held && inView && tell("text", inView));
    return { on: capture.light };
  },
  lastLook: () => Promise.resolve(capture.look),
  hold: () => {
    wantedAtRest = capture.light;
    // A scan that is over is put down: a test that leaves it in view shows it again.
    inView = null;
    if (capture.light) tell("light", { on: (capture.light = false) });
    return Promise.resolve(void (capture.held = true));
  },
  // As the phone: with its light to come back, what is in view is said once it has, and then it answers.
  resume: async ({ light }: { light: boolean }) => {
    capture.held = false;
    lightReturns = light && wantedAtRest && capture.running;
    wantedAtRest = false;
    if (lightReturns) {
      await capture.resumeWait;
      lightReturns = false;
      if (capture.running) tell("light", { on: (capture.light = true) });
      if (capture.running && inView) tell("text", inView);
    }
    // As the phone: with no camera there is nothing to run on, and it says so.
    if (!capture.running) tell("ended", { why: "failed" });
  },
  photo: async () => {
    capture.photos++;
    await capture.photoWait;
    capture.photosGiven++;
    if (capture.photoFails) return { failed: "failed" } as const;
    return capture.running && capture.photo
      ? { data: capture.photo, ...capture.photoSize }
      : ({ failed: "none" } as const);
  },
  openSettings: () => Promise.resolve(void capture.settingsOpened++),
  buzz: (options?: { kind: "light" }) => {
    capture.buzzes++;
    capture.buzzKinds.push(options?.kind);
    return Promise.resolve();
  },
  readPicture: async () => {
    capture.read.push("picture");
    await capture.readWait;
    return capture.still;
  },
  readPdf: async ({ from, to }: { from?: number; to?: number }) => {
    capture.read.push("pdf");
    if (from === undefined || !capture.pdfPages) return capture.still;
    capture.pdfStopped = false;
    const pages = capture.pdfPages.slice(from, to);
    const lines: ScanText["lines"][number][] = [];
    let pagesRead = 0;
    for (const [page, texts] of pages.entries()) {
      if (page && capture.pdfStopped) break;
      tell("page", { page: from + page + 1 });
      await capture.pageWait;
      lines.push(
        ...texts.map((text, i) => ({
          text,
          page,
          box: { x: 0, y: i * 30, width: text.length * 10, height: 20 },
        })),
      );
      pagesRead++;
    }
    return { lines, barcodes: [], pages: capture.pdfPages.length, pagesRead };
  },
  stopPdf: () => {
    capture.pdfStopped = true;
    return Promise.resolve();
  },
  sortText: ({ fields }: { fields: SortField[] }) => {
    capture.asked.push(fields);
    return capture.sort();
  },
  addListener: (event: string, fn: (event: unknown) => void) => {
    listeners.set(event, (listeners.get(event) ?? new Set()).add(fn));
    return Promise.resolve({ remove: () => Promise.resolve(void listeners.get(event)?.delete(fn)) });
  },
};

/**
 * The phone's listener (Dictation) beside the reader: what a test controls and reads. A take hears `says`;
 * `preview` and `end` are the phone's own words on the way and its ending a take by itself.
 */
const openTake = { id: null as string | null, starting: null as string | null };
export const dictation = {
  can: true,
  /** The kind a start is rejected with, or null. */
  refuses: null as string | null,
  /** The names each start was given, and the language. */
  names: [] as string[][],
  languages: [] as string[],
  says: { text: "", floor: -44 },
  cancelled: 0,
  /** The take whose microphone is open, by the id the page gave it, or null: closed. */
  get open(): string | null {
    return openTake.id;
  },
  /** A start waits on this before it answers, when set. */
  ready: null as Promise<void> | null,
  reset: () => {
    openTake.id = null;
    openTake.starting = null;
    Object.assign(dictation, {
      can: true,
      refuses: null,
      names: [],
      languages: [],
      says: { text: "", floor: -44 },
      cancelled: 0,
      ready: null,
    });
  },
  /** The words so far, of the open take unless `take` names another. */
  preview: (text: string, take?: string): void => tell("preview", { take: take ?? openTake.id, text }),
  /** The phone ends a take by itself: the open one, whose microphone closes, unless `take` names another. */
  end: (ended: { text: string; floor: number } | { why: string }, take?: string): void => {
    const of = take ?? openTake.id;
    if (of === openTake.id) openTake.id = null;
    tell("ended", { take: of, ...ended });
  },
};
const DICTATION = {
  available: () => Promise.resolve({ able: dictation.can }),
  start: ({ take, names, language }: { take: string; names: string[]; language: string }) => {
    dictation.names.push(names);
    dictation.languages.push(language);
    openTake.id = null;
    openTake.starting = take;
    const { refuses } = dictation;
    return (dictation.ready ?? Promise.resolve()).then(() => {
      // As the phone: a start cancelled, or overtaken, while it got ready opens no microphone.
      const kind = openTake.starting !== take ? "failed" : refuses;
      if (kind) return Promise.reject(Object.assign(new Error(kind), { code: kind }));
      openTake.starting = null;
      openTake.id = take;
    });
  },
  // As the phone: only the open take is stopped or cancelled, by its id.
  stop: ({ take }: { take: string }) => {
    if (take !== openTake.id) return Promise.reject(Object.assign(new Error("failed"), { code: "failed" }));
    openTake.id = null;
    return Promise.resolve({ ...dictation.says });
  },
  cancel: ({ take }: { take: string }) => {
    if (take === openTake.id) openTake.id = null;
    if (take === openTake.starting) openTake.starting = null;
    return Promise.resolve(void dictation.cancelled++);
  },
  addListener: PLUGIN.addListener,
};

/** The app's own plugin, in `@capacitor/app`'s place: `capture.leave` and `back` speak through it. */
export const App = {
  addListener: (event: string, fn: (event: unknown) => void) => {
    const added = PLUGIN.addListener(event, fn);
    if (hearsApp()) for (const go of untilHeard.splice(0)) go();
    return added;
  },
};

/** The phone's marks over the page as last set, the clock's and the bottom bar's; null for not yet. */
export const phoneMarks = { clock: null, foot: null } as Record<"clock" | "foot", "light" | "dark" | null>;
export const SystemBarsStyle = { Dark: "DARK", Light: "LIGHT" };
export const SystemBarType = { StatusBar: "StatusBar", NavigationBar: "NavigationBar" };
export const SystemBars = {
  // The phone names the background: on a dark one the marks are light.
  setStyle: ({ bar, style }: { bar: string; style: string }) => {
    phoneMarks[bar === SystemBarType.StatusBar ? "clock" : "foot"] =
      style === SystemBarsStyle.Dark ? "light" : "dark";
    return Promise.resolve();
  },
};

/** The iPhone's print dialog: a test spies on `print`, which opens at once. */
export const printer = { print: (_options: { title: string }): Promise<void> => Promise.resolve() };

/** As Capacitor's proxy does, each answers any property, `then` too: a promise resolved to it hangs. */
export const registerPlugin = (name?: string) =>
  new Proxy<Record<string, unknown>>(
    name === "PagePrinter" ? printer : name === "Dictation" ? DICTATION : PLUGIN,
    {
      get: (plugin, method: string) =>
        method in plugin ? plugin[method] : () => new Promise(() => undefined),
    },
  );
