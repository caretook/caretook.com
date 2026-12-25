import type { ScanBarcode, ScanBox, ScanText } from "@caretook/data/domain";
import { onTestFinished, vi } from "vitest";
import type { CaptureFailure, Sorted, SortField } from "~/lib/native/textCapture";

// A phone that can scan, for component tests: the app's own reader
// (TextCapture) in Capacitor's place. In the test file:
//   vi.mock("@capacitor/core", () => import("<…>/test/standInCapture"));
// then `onPhone()` in each test. Its camera sees what a test puts in front of
// it (`capture.show`).

/** What is put before the camera: a label's or a page's lines. */
type Shown = { lines: readonly { text: string }[] };

const listeners = new Map<string, Set<(event: unknown) => void>>();
const tell = (event: string, what: unknown) => {
  for (const fn of listeners.get(event) ?? []) fn(what);
};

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
  /** The camera's picture is held still, reading nothing. */
  held: false,
  reset: () => {
    listeners.clear();
    Object.assign(capture, {
      can: true,
      refuses: null,
      running: false,
      starts: 0,
      settingsOpened: 0,
      buzzes: 0,
      held: false,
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
  show: (label?: Shown, ...barcodes: ScanBarcode[]) =>
    capture.running && tell("text", textOf(label, ...barcodes)),
  /** The camera ends by itself. */
  end: (why: CaptureFailure) => {
    capture.running = false;
    tell("ended", { why });
  },
};

/** A label's text as the camera gives it: each line in its place, followed. */
export const textOf = (label?: Shown, ...barcodes: ScanBarcode[]): ScanText => ({
  lines: (label?.lines ?? []).map(({ text }, i) => ({
    text,
    id: `line-${i}`,
    // As wide as its words: rows that all ended at one place would look cut there by the edge of view.
    box: { x: 20, y: 20 + i * 16, width: 6 * text.length, height: 12 },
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

const PLUGIN = {
  available: () => Promise.resolve({ camera: capture.can, model: false }),
  start: ({ window }: { window: ScanBox }) => {
    capture.starts++;
    capture.windows.push(window);
    if (capture.refuses) return Promise.resolve({ failed: capture.refuses });
    capture.running = true;
    return Promise.resolve({ ok: true });
  },
  place: ({ window }: { window: ScanBox }) => Promise.resolve(void capture.windows.push(window)),
  stop: () => Promise.resolve(void (capture.running = false)),
  hold: () => Promise.resolve(void (capture.held = true)),
  resume: () => Promise.resolve(void (capture.held = false)),
  openSettings: () => Promise.resolve(void capture.settingsOpened++),
  buzz: () => Promise.resolve(void capture.buzzes++),
  readPicture: () => {
    capture.read.push("picture");
    return Promise.resolve(capture.still);
  },
  readPdf: () => {
    capture.read.push("pdf");
    return Promise.resolve(capture.still);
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
export const dictation = {
  can: true,
  /** The kind a start is rejected with, or null. */
  refuses: null as string | null,
  /** The names each start was given. */
  names: [] as string[][],
  says: { text: "", floor: -44 },
  cancelled: 0,
  /** A start waits on this before it answers, when set. */
  ready: null as Promise<void> | null,
  reset: () =>
    Object.assign(dictation, {
      can: true,
      refuses: null,
      names: [],
      says: { text: "", floor: -44 },
      cancelled: 0,
      ready: null,
    }),
  preview: (text: string) => tell("preview", { text }),
  end: (ended: { text: string; floor: number } | { why: string }) => tell("ended", ended),
};
const DICTATION = {
  available: () => Promise.resolve({ able: dictation.can }),
  start: ({ names }: { names: string[] }) => {
    dictation.names.push(names);
    const { refuses } = dictation;
    return (dictation.ready ?? Promise.resolve()).then(() =>
      refuses ? Promise.reject(Object.assign(new Error(refuses), { code: refuses })) : undefined,
    );
  },
  stop: () => Promise.resolve({ ...dictation.says }),
  cancel: () => Promise.resolve(void dictation.cancelled++),
  addListener: PLUGIN.addListener,
};

/** As Capacitor's proxy does, each answers any property, `then` too: a promise resolved to it hangs. */
export const registerPlugin = (name?: string) =>
  new Proxy<Record<string, unknown>>(name === "Dictation" ? DICTATION : PLUGIN, {
    get: (plugin, method: string) => (method in plugin ? plugin[method] : () => new Promise(() => undefined)),
  });
