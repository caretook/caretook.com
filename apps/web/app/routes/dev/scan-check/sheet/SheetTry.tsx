import type { Pen, ScanFailed, ScanFailure, SheetNote, Surface } from "./sheetNote";
import type { SheetSide, SheetSideName } from "../../../../lib/booklet/sheetMap";
import type { PhonePhoto } from "./sheetPhone";
import type { DigitPicture, SheetReading } from "./sheetReader";
import type { SaidValues } from "./sheetValues";

import { useEffect, useRef, useState } from "react";
import { Button, ChoiceGroup, Loading, Message, Notice } from "~/components/ui";
import { errorKind } from "~/lib/scan/errorKind";
import { SHEET_MAP_VERSION, sheetFor } from "../../../../lib/booklet/sheetMap";
import { makeNote, PENS, SURFACES } from "./sheetNote";
import { countSheets, dropSheetPhoto, keepSheet, readDigitPictures, takeSheetPhoto } from "./sheetPhone";
import { flatten, readSheet, SHEET_READER_VERSION } from "./sheetReader";
import { pagePicture } from "./pagePicture";
import { SheetCheck } from "./SheetCheck";

const BUILD: string = import.meta.env.VITE_SCAN_BUILD ?? "unknown";

const PEN_NAMES: Record<Pen, string> = {
  ballpoint: "Ballpoint",
  gel: "Gel",
  felt: "Felt tip",
  pencil: "Pencil",
};
const SURFACE_NAMES: Record<Surface, string> = {
  table: "Table",
  clipboard: "Clipboard",
  hand: "In the hand",
};
const WHY: Record<ScanFailure, string> = {
  noCode: "No square code was in view. Get the whole page in, with both codes.",
  oneCode: "Only one of the page's two square codes was in view. Get the whole page in.",
  otherSheet: "The code isn't one of the Timeline sheet's this build knows.",
  noFit: "The page couldn't be laid flat. Get all of it in view, as flat as it goes, from straight above.",
  reader: "The phone's text reader failed on this photo.",
  fault: "The app's own code failed on this photo.",
};

/** Pixels a unit of the page in the picture the check shows: about as sharp as the photo itself. */
const PAGE_SCALE = 1.25;

/** What is remembered from one scan to the next, and from one day to the next, in the check app's own storage. */
function useRemembered<T extends string>(key: string, options: readonly T[]) {
  const [value, setValue] = useState<T | null>(() => {
    const kept = localStorage.getItem(key);
    return options.find((one) => one === kept) ?? null;
  });
  const set = (next: T) => {
    setValue(next);
    localStorage.setItem(key, next);
  };
  return [value, set] as const;
}

type Paper = { pair: string; sides: SheetSideName[] };
type Scan = { photo: PhonePhoto; paper: Paper } & (
  ScanFailed | { failed?: never; side: SheetSide; reading: SheetReading; url: string; said: SaidValues }
);

/** The label check's reading of a filled Timeline sheet: one photo a side, checked, and kept for the Mac. */
export function SheetTry({ onBack }: { onBack: () => void }) {
  const [pen, setPen] = useRemembered<Pen>("sheet-pen", PENS);
  const [surface, setSurface] = useRemembered<Surface>("sheet-surface", SURFACES);
  const [reading, setReading] = useState(false);
  const [scan, setScan] = useState<Scan | null>(null);
  /** Thrown away, and back with Undo until the next photo. */
  const [thrown, setThrown] = useState<Scan | null>(null);
  /** The paper last saved: its other side may follow. */
  const [paper, setPaper] = useState<Paper | null>(null);
  const [said, setSaid] = useState<{ tone: "info" | "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  /** The page's own picture, freed with the next one. */
  const url = useRef<string | null>(null);
  const forget = () => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  };
  useEffect(
    () => () => {
      forget();
      void dropSheetPhoto();
    },
    [],
  );

  async function take(from: Paper | null) {
    // A save under way ends by letting go of the phone's photo: never of the next one.
    if (reading || saving) return;
    setSaid(null);
    setFailed(null);
    // The camera screen covers this; it is what stands there the moment the photo is used.
    setReading(true);
    try {
      const photo = await takeSheetPhoto();
      if ("failed" in photo) {
        if (photo.failed !== "cancelled")
          setSaid({ tone: "error", text: `No photo this time (${photo.failed}). Take it again.` });
        return;
      }
      setThrown(null);
      setScan(null);
      forget();
      await read(photo, from ?? { pair: crypto.randomUUID(), sides: [] });
    } catch {
      setScan(null);
      setSaid({ tone: "error", text: "The phone couldn't read this photo. Take it again." });
    } finally {
      setReading(false);
    }
  }

  async function read(photo: PhonePhoto, paper: Paper) {
    const side = photo.codes.map(({ text }) => sheetFor(text)).find((one) => one !== null) ?? null;
    let failure: "reader" | "fault" = "fault";
    const digits = (pictures: DigitPicture[]) =>
      readDigitPictures(pictures).catch((error: unknown) => {
        failure = "reader";
        throw error;
      });
    // A photo the reading fails on can be kept as one with no sheet can, with what failed.
    const found = await readSheet(photo.grey, photo.codes, side, digits).catch(
      (error: unknown): ScanFailed => ({ failed: failure, error: errorKind(error) }),
    );
    if ("failed" in found) return setScan({ photo, paper, ...found });
    if (!side) return setScan({ photo, paper, failed: "otherSheet" });
    const page = { x: 0, y: 0, width: side.width, height: side.height };
    url.current = URL.createObjectURL(await pagePicture(flatten(photo.grey, found.fit, page, PAGE_SCALE)));
    // The same side again is another paper, whatever was tapped.
    const again = paper.sides.includes(side.side);
    if (again)
      setSaid({ tone: "info", text: `That is a ${side.side} again, so it counts as another paper.` });
    const own = again ? { pair: crypto.randomUUID(), sides: [] } : paper;
    setScan({ photo, paper: own, side, reading: found, url: url.current, said: {} });
  }

  async function save(done: Scan) {
    if (saving) return;
    setSaving(true);
    setFailed(null);
    const facts = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      pair: done.paper.pair,
      build: BUILD,
      versions: { reader: SHEET_READER_VERSION, map: SHEET_MAP_VERSION },
      phone: done.photo.phone,
      pen,
      surface,
      codes: done.photo.codes,
    };
    const note: SheetNote =
      done.failed !== undefined
        ? makeNote(facts, { failed: done.failed, ...(done.error && { error: done.error }) })
        : makeNote(facts, { ...done.reading, side: done.side.side }, done.said);
    const why = await keepSheet(note);
    setSaving(false);
    if (why) return setFailed(why);
    void dropSheetPhoto();
    setScan(null);
    const sides = done.failed === undefined ? [...done.paper.sides, done.side.side] : done.paper.sides;
    setPaper({ pair: done.paper.pair, sides });
    // Kept is kept, even where the phone can't say how many there are.
    const here = await countSheets().catch(() => null);
    setSaid({ tone: "success", text: here === null ? "Saved." : `Saved. ${here} on this phone.` });
  }

  if (reading)
    return (
      <main className="bg-base-100 flex h-dvh flex-col items-center justify-center p-4">
        <Loading label="Reading…" />
      </main>
    );

  if (scan && scan.failed === undefined)
    return (
      <SheetCheck
        url={scan.url}
        side={scan.side}
        readings={scan.reading.boxes}
        said={scan.said}
        saving={saving}
        failed={failed}
        notice={said?.text}
        onSaid={(next) => setScan({ ...scan, said: next })}
        onAgain={() => void take(scan.paper)}
        onThrow={() => {
          setThrown(scan);
          setScan(null);
          setSaid(null);
          setFailed(null);
        }}
        onSave={() => void save(scan)}
      />
    );

  if (scan)
    return (
      <main className="bg-base-100 flex h-dvh flex-col gap-4 overflow-y-auto px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
        <h1 className="text-xl font-semibold">
          {scan.failed === "reader" || scan.failed === "fault" ? "Not read" : "No sheet found"}
        </h1>
        <p>{WHY[scan.failed]}</p>
        <Message tone={said?.tone}>{said?.text}</Message>
        <Button
          variant="primary"
          className="min-h-13"
          disabled={saving}
          onClick={() => void take(scan.paper)}
        >
          Take Photo again
        </Button>
        <Button variant="outlined" busy={saving} busyLabel="Saving…" onClick={() => void save(scan)}>
          Keep this photo
        </Button>
        <p className="text-muted text-sm">
          A photo that couldn't be read helps the most to make the reading better.
        </p>
        {failed && (
          <Notice tone="error">Couldn't save on this phone ({failed}). Nothing is lost: try again.</Notice>
        )}
        <Button
          variant="ghost"
          disabled={saving}
          onClick={() => {
            setScan(null);
            setSaid(null);
          }}
        >
          Back
        </Button>
      </main>
    );

  const other = paper && paper.sides.length === 1 ? paper : null;
  return (
    <main className="bg-base-100 flex h-dvh flex-col gap-4 overflow-y-auto px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <h1 className="text-xl font-semibold">Read a filled sheet</h1>
      <p>One side at a time: the whole page, both square codes in view.</p>
      <Message tone={said?.tone}>{said?.text}</Message>
      {thrown && (
        <div className="flex items-center justify-between gap-2">
          <p role="status">Thrown away.</p>
          <Button
            variant="outlined"
            onClick={() => {
              setScan(thrown);
              setThrown(null);
            }}
          >
            Undo
          </Button>
        </div>
      )}
      <ChoiceGroup
        name="pen"
        label="Pen (optional)"
        layout="grid"
        options={PENS.map((value) => ({ value, label: PEN_NAMES[value] }))}
        value={pen}
        onChange={setPen}
      />
      <ChoiceGroup
        name="surface"
        label="Surface (optional)"
        layout="grid"
        options={SURFACES.map((value) => ({ value, label: SURFACE_NAMES[value] }))}
        value={surface}
        onChange={setSurface}
      />
      {other && (
        <Button variant="primary" className="min-h-13 text-lg" onClick={() => void take(other)}>
          Take the other side
        </Button>
      )}
      <Button
        variant={other ? "outlined" : "primary"}
        className="min-h-13 text-lg"
        onClick={() => void take(null)}
      >
        {other ? "Take Photo of a new sheet" : "Take Photo"}
      </Button>
      <p className="text-muted text-sm">Reads the standard Timeline sheet only.</p>
      <p className="text-muted text-sm">
        Photos you save stay on this phone until your Mac fetches them. They are never sent anywhere else.
      </p>
      <Button variant="ghost" onClick={onBack}>
        Back
      </Button>
    </main>
  );
}
