import type { DisplaySetsPlugin, SetDone, SheetAsker } from "./displaySetRun";

import { useEffect, useRef, useState } from "react";
import { runPapers } from "./paperSummaryRead";
import { Button } from "~/components/ui";
import { prepareFile } from "~/lib/documents/documentFile";
import { askPicture, displayModel, dropPicture, holdPicture } from "~/lib/native/displayPhoto";
import {
  DISPLAY_SET_NAMES,
  DISPLAY_SETS,
  SITTING_BUTTON,
  CUT_SET,
  CUT_TEXT_BUTTON,
  GUIDE_SET,
  SHEET_SET,
  SHEET_TEXT_BUTTON,
  TEXT_SET_NAMES,
  TEXT_SETS,
  DOCUMENT_BUTTON,
  NO_DOCUMENT_READER,
  TEXT_SETS_BUTTON,
} from "./displaySetNames";
import { isNativeApp } from "~/lib/native/platform";
import { PAPER_FOLDER } from "./paperSummaryNames";
import { doneLine, makeFolders, readSet, readSheetSet, readTextSet, unmadeLine } from "./displaySetRun";

// A measure, in the label check alone: the app's own reader (the plugin every build has, asked as the app asks
// it) reads each picture of a set, a button a set, and what it said is written beside the pictures for the Mac
// to fetch and score (`pnpm scan:display-sets`). This page learns counts only, and shows no number read.

// A set of made-up pages is read by the app's still reader instead, as a photo from the camera roll goes: the
// file made ready the app's way (`prepareFile`), then the reader's accurate read, its whole answer kept.

type StillPlugin = {
  readPicture(options: { data: string; fast: boolean }): Promise<Record<string, unknown>>;
};
/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
/** Apple's reader of documents, in this build alone (ios/App/App/DocumentRead.swift). */
type DocumentPlugin = {
  here(): Promise<{ here: boolean }>;
  read(options: { picture: string }): Promise<Record<string, unknown>>;
};
type HintPlugin = { ask(options: { what: string; kind: string }): Promise<Record<string, unknown>> };
let plugin:
  | Promise<{
      DisplaySets: DisplaySetsPlugin;
      TextCapture: StillPlugin;
      SheetRead: Pick<SheetAsker, "ask">;
      DisplayPhoto: HintPlugin;
      DocumentRead: DocumentPlugin;
    }>
  | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    DisplaySets: registerPlugin<DisplaySetsPlugin>("DisplaySets"),
    // The app's own reader's plugin, by its name (lib/native/textCapture.ts keeps its own handle to it): the
    // answer is wanted as the phone gives it, before the app levels its lines.
    TextCapture: registerPlugin<StillPlugin>("TextCapture"),
    SheetRead: registerPlugin<Pick<SheetAsker, "ask">>("SheetRead"),
    // The app's photo plugin, by its name: only this build knows the two asks that tell more.
    DisplayPhoto: registerPlugin<HintPlugin>("DisplayPhoto"),
    DocumentRead: registerPlugin<DocumentPlugin>("DocumentRead"),
  })));

/** One ask with more told (B-3472), of the picture the app's reader holds: its text, or null for any failure. */
async function askHinted(what: "kind" | "list", device: string): Promise<string | null> {
  try {
    const said = await (await load()).DisplayPhoto.ask({ what: `${what}Hint`, kind: device });
    return typeof said.text === "string" ? said.text : null;
  } catch {
    return null;
  }
}

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
function base64Of(bytes: Uint8Array) {
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x8000)
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}
async function readStill(base64: string) {
  const prepared = await prepareFile(new Blob([bytesOf(base64)]));
  if ("refusal" in prepared) return { failed: prepared.refusal };
  return (await load()).TextCapture.readPicture({ data: base64Of(prepared.bytes), fast: false });
}
/** The same read of the picture's file as it is, not cut to the app's size: what the cut costs. */
const readFull = async (base64: string) =>
  (await load()).TextCapture.readPicture({ data: base64, fast: false });

/**
 * At the label check's start: every set's folder made and guarded, so the Mac can send before any tap. Answers a
 * line to show when a folder could not be made or guarded (the Mac's send would refuse it), else nothing.
 */
export async function makeSetFolders(): Promise<string | null> {
  if (!isNativeApp()) return null;
  try {
    const unmade = await makeFolders((await load()).DisplaySets, [
      ...[...Object.values(DISPLAY_SETS), ...Object.values(TEXT_SETS), SHEET_SET, CUT_SET].map(
        (set) => set.phone,
      ),
      // The made-up papers' folder (paperSummaryRead.tsx), made with the rest so the Mac can send at once.
      PAPER_FOLDER,
      GUIDE_SET.phone,
    ]);
    return unmade ? unmadeLine(unmade) : null;
  } catch {
    // A build without the plugin: the buttons say so.
    return null;
  }
}

const FAILED: Record<string, string> = {
  backup: "Stopped: the phone couldn't confirm the pictures' folder stays out of its backups.",
};
const NO_MODEL: Record<string, string> = {
  system: "The phone's own model needs a newer iOS than this phone has.",
  build: "This build can't ask the phone's model (it needs the build made on GitHub).",
  off: "Apple Intelligence is switched off on this phone.",
  notReady: "The phone's own model is still being fetched. Try again in a while.",
};

type Counts = Exclude<SetDone, { failed: string }>;
const addDone = (a: Counts, b: Counts): Counts => ({
  pictures: a.pictures + b.pictures,
  skipped: a.skipped + b.skipped,
  read: a.read + b.read,
  failures: a.failures + b.failures,
  unread: a.unread + b.unread,
  unwritten: a.unwritten + b.unwritten,
  seconds: a.seconds + b.seconds,
  stopped: b.stopped,
});

/**
 * One read at a time, whichever mount of this screen began it: a read goes on to the end of its picture after
 * the screen is left, and the phone holds one picture.
 */
const reading = { current: false };

export function DisplaySetRead() {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const left = useRef(false);

  useEffect(() => {
    left.current = false;
    return () => {
      // Leaving this screen stops the read after the picture in hand.
      left.current = true;
    };
  }, []);

  /**
   * `folder`: a display set's; null for every set of made-up pages; with `sheets`, the sheets' folder or the
   * cuts', read by the model or as text.
   */
  /** One read to its end: the line to show after it. */
  async function run(folder: string | null, sheets?: "model" | "text" | "doc"): Promise<string> {
    if (reading.current) return "A read is still finishing its picture. Try again in a moment.";
    reading.current = true;
    try {
      const now = () => performance.now() / 1000;
      const hooks = { say: setSaid, left: () => left.current };
      let done: SetDone | undefined;
      if (sheets === "model" && folder) {
        const here = await displayModel();
        if (!here.model) return NO_MODEL[here.why] ?? "The phone's own model isn't on this phone.";
        const { DisplaySets, SheetRead } = await load();
        done = await readSheetSet(
          DisplaySets,
          { ask: (options) => SheetRead.ask(options), now },
          folder,
          hooks,
        );
      } else if (sheets === "doc" && folder) {
        const { DisplaySets, DocumentRead } = await load();
        if (!(await DocumentRead.here()).here) return NO_DOCUMENT_READER;
        done = await readTextSet(
          DisplaySets,
          { read: (picture) => DocumentRead.read({ picture }), now },
          folder,
          hooks,
          "doc",
        );
      } else if (folder === null || sheets === "text") {
        // Every set of pages (or the sheets), one after another, their counts added up.
        const folders = folder ? [folder] : TEXT_SET_NAMES.map((set) => TEXT_SETS[set].phone);
        const turns = folders.flatMap((phone) => [
          { phone, way: "text" as const, read: readStill },
          { phone, way: "full.text" as const, read: readFull },
        ]);
        for (const { phone, way, read } of turns) {
          const one = await readTextSet((await load()).DisplaySets, { read, now }, phone, hooks, way);
          if ("failed" in one) {
            done = one;
            break;
          }
          done = !done || "failed" in done ? one : addDone(done, one);
          if (one.stopped) break;
        }
        done ??= { failed: "none" };
      } else {
        const here = await displayModel();
        if (!here.model) return NO_MODEL[here.why] ?? "The phone's own model isn't on this phone.";
        done = await readSet(
          (await load()).DisplaySets,
          { hold: holdPicture, ask: askPicture, hint: askHinted, drop: dropPicture, now },
          folder,
          hooks,
        );
      }
      return "failed" in done ? (FAILED[done.failed] ?? `Stopped (${done.failed}).`) : doneLine(done);
    } catch {
      return "This build can't read a set.";
    } finally {
      reading.current = false;
    }
  }
  async function read(folder: string | null, sheets?: "model" | "text" | "doc") {
    setBusy(true);
    setSaid("Reading… the screen stays on by itself.");
    setSaid(await run(folder, sheets));
    setBusy(false);
  }
  /** A sitting's one tap: the glucose set, then the made-up papers, each line kept on the screen. */
  async function sitting() {
    setBusy(true);
    setSaid("Reading… the screen stays on by itself.");
    const glucose = `Glucose: ${await run(DISPLAY_SETS.glucose.phone)}`;
    setSaid(glucose);
    const papers = left.current
      ? "not started."
      : await runPapers({ say: (line) => setSaid(`${glucose} Papers: ${line}`), left: () => left.current });
    setSaid(`${glucose} Papers: ${papers}`);
    setBusy(false);
  }

  return (
    <section className="flex flex-col gap-2">
      <Button variant="primary" className="min-h-16 text-xl" disabled={busy} onClick={() => void sitting()}>
        {SITTING_BUTTON}
      </Button>
      <h2 className="text-sm font-semibold">Read with the app's own reader</h2>
      <div className="flex flex-wrap gap-2">
        {DISPLAY_SET_NAMES.map((set) => (
          <Button key={set} disabled={busy} onClick={() => void read(DISPLAY_SETS[set].phone)}>
            {DISPLAY_SETS[set].button}
          </Button>
        ))}
      </div>
      <h2 className="text-sm font-semibold">Read made-up pages with the app's text reader</h2>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void read(null)}>
          {TEXT_SETS_BUTTON}
        </Button>
        <Button disabled={busy} onClick={() => void read(TEXT_SETS["typical-labs"].phone, "doc")}>
          {DOCUMENT_BUTTON}
        </Button>
      </div>
      <h2 className="text-sm font-semibold">Read printed sheets filled in by hand</h2>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void read(SHEET_SET.phone, "model")}>
          {SHEET_SET.button}
        </Button>
        <Button disabled={busy} onClick={() => void read(SHEET_SET.phone, "text")}>
          {SHEET_TEXT_BUTTON}
        </Button>
        <Button disabled={busy} onClick={() => void read(CUT_SET.phone, "model")}>
          {CUT_SET.button}
        </Button>
        <Button disabled={busy} onClick={() => void read(CUT_SET.phone, "text")}>
          {CUT_TEXT_BUTTON}
        </Button>
      </div>
      {said && <p role="status">{said}</p>}
    </section>
  );
}
