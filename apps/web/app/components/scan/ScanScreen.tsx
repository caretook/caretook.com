import type { DisplayKind, PanelKind, Reading, ScanCue } from "@caretook/data/domain";
import { formatList } from "~/lib/core/format";
import type { ExampleKind } from "~/components/display-scan/exampleDrawings";
import type { FieldWords, ScanFound, ScreenReader } from "~/lib/scan/scanFound";
import type { ScanNote } from "~/lib/scan/useScan";
import type { OnSaw } from "~/lib/scan/scanSaw";

import { profilePages, scan as scanText } from "@caretook/data/i18n";
import { Camera, Check, Circle, CircleQuestionMark, ClipboardPaste, Image, Rows3 } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import { Button, Chevron, ChoiceGroup, Message, useHelp } from "~/components/ui";
import { StartOver } from "./reviewParts";
import { FileLead, ScanRow, ScanRowFailed, ScanRowGone } from "./ScanRow";
import { ScanExamples, useExampleNow } from "~/components/display-scan/ScanExamples";
import { useText } from "~/lib/i18n/useText";
import { nativePlatform } from "~/lib/native/platform";
import { MarksOver } from "~/lib/native/systemBars";
import { buzz, openPhoneSettings, takeStill, watchShot } from "~/lib/native/textCapture";
import { FILE_ACCEPT, PDF_ACCEPT, PICTURE_ACCEPT } from "~/lib/scan/readStill";
import { pagesSaid } from "~/lib/scan/scanFound";
import type { ScanHold, ScanMoment, ScanWay } from "~/lib/scan/scanRow";
import { scanRow } from "~/lib/scan/scanRow";
import { useScan } from "~/lib/scan/useScan";
import { PasteSheet } from "./PasteSheet";
import { ReaderNotice, readerNoticeDue } from "./ReaderNotice";
import { useCanScan } from "./ScanButton";
import { BAND_LINE, ScanDialog } from "./ScanDialog";
import { ScanFoot } from "./ScanFoot";
import { dropKeptLight, lightAtOpen } from "~/lib/scan/scanLight";
import { ScanLight, useHasLight } from "./ScanLight";
import { ScanOutline } from "./ScanOutline";
import { ScanCount, ScanSign } from "./ScanSign";
import type { NotOnPhoneWhy } from "~/components/ui";
import type { GuideKind } from "./ScanStartGuide";
import { ScanStartGuide } from "./ScanStartGuide";
import { DoubtMark } from "./ScannedMark";

/**
 * The fewest pixels a still from the running camera may hold to stand in for the phone's own camera. Measured
 * on a phone (2026-12-25, 11 taps): Apple's scanner gave 10.0 megapixels, where the phone's camera gives 12, as our
 * own session does now. A page's small print is read in bands from either. Under 9, a still is some
 * smaller camera's, and the phone's own opens (not where the still is all the camera has: `Still.most`).
 */
export const STILL_PIXELS = 9_000_000;

/**
 * The camera's picture while it scans: one height from the opening to the scan's end, whatever is found, so nothing
 * moves under the eye. On a short phone the outline needs its 17rem first (a true square with air round it), and the
 * fields scroll under it.
 */
const BIG = "h-[clamp(min(17rem,48dvh),100dvh-25.5rem-env(safe-area-inset-bottom),55dvh)]";
/** With a food's row the opening list is six: it stands whole, with the way to the how-to under it. */
const BIG_OVER_SIX = "h-[clamp(min(15rem,48dvh),100dvh-28rem-env(safe-area-inset-bottom),55dvh)]";
/**
 * Once the scan is over: ten read fields fit under it, with the fold line's row where one scan follows another. The
 * outline is gone by then, so on a short phone it needs no more than its words and the ways on.
 */
const SMALL = {
  another: "h-[clamp(10rem+env(safe-area-inset-top),100dvh-29.5rem-env(safe-area-inset-bottom),50dvh)]",
  one: "h-[clamp(12.5rem,100dvh-26.5rem-env(safe-area-inset-bottom),50dvh)]",
} as const;

/** One thing scanned and kept where the scans go, as that place's own waiting line says it. */
export type ScanKept = {
  id: string | number;
  /** The kind's round icon, as the place draws it. */
  icon: ReactNode;
  name: string;
  /** Its kind or count, muted after the name ("Medicine label", "8 results"). */
  under: string;
  /** What the band says once it is kept ("Label kept. Show the next one."). */
  says: string;
  /** Opens its check; the way back is the scanner. None while it is still read: there is nothing to check yet. */
  onOpen?: () => void;
  /** Its check has something in doubt: the row's one "?". */
  doubt?: boolean;
  /** Still at work (a device's photo being read, a check on its way). */
  busy?: boolean;
  /** The row's x: it goes at once, with no question. */
  remove?: { label: string; onPress: () => void };
  /** Nothing came of it: why, in place of its name. There is no check to open, only its x. */
  failed?: ReactNode;
  /** The x took it away: this stands in its place, with Undo, for a while. It no longer counts as kept. */
  gone?: { said: string; onUndo: () => void };
};
/**
 * A place that takes one scan after another (Jot). "Done, scan another" hands the scan over (`onDone`) and
 * starts the next with the camera still on; a page's photo is handed over as soon as it is read.
 */
export type ScanAnother<Kind extends string> = {
  /** What it holds, newest first: the scanner's box lists them between scans. */
  kept: readonly ScanKept[];
  onDone: (found: ScanFound<Kind>) => void;
  /**
   * The place reads photos itself, behind the camera (Jot's list): each is a row there as it is taken, and the
   * camera runs on (B-4041). With none, a photo is read on this screen first.
   */
  onPhoto?: (picture: Blob, taken: boolean) => void;
  /** Opens the place's own list of them. */
  onAll: () => void;
  /** Under a page just read from a photo: the place's control for a wrong kind ("Read as"). */
  readAs?: ReactNode;
};

/**
 * The place reads devices' screens too (a cuff, an oximeter), from the picture itself and by its own reader: the
 * seam to it. A photo nothing here places, or any photo once the person said "Device", goes to `onPhoto`.
 */
export type ScanDevice = {
  /** `seen`: the device its own words named, where they did: its reader then need not ask which it is. */
  onPhoto: (picture: Blob, seen?: DisplayKind | null) => void;
  /** How many photos wait for their check. The place lists them among what it holds (`ScanAnother.kept`). */
  count: number;
  /** Done with photos taken and nothing else in hand: their check opens. */
  onCheck: () => void;
  /**
   * The devices this phone reads for the person: the first is drawn among the examples, and each named as the
   * scanner opens. With none, a device is offered all the same: its numbers are typed from its photo.
   */
  kinds?: readonly DisplayKind[];
};

/**
 * The example drawings' turn where the camera may be shown anything: the three medicines, then one device this
 * phone reads (any one teaches filling the outline with its screen) and a list where one is read
 * (app-ux-review, B-4628).
 */
const examplesOf = (devices: readonly DisplayKind[], list: boolean): ExampleKind[] => [
  "bottle",
  "box",
  "jar",
  ...devices.slice(0, 1),
  ...(list ? (["list"] as const) : []),
];

/** The line that names an example: a device's is one for all of them. */
const exampleLine = (kind: ExampleKind) =>
  kind === "bottle" || kind === "box" || kind === "jar" || kind === "list" ? kind : "device";

/** The words a caller gives its scan. */
export type ScanWords = {
  title: string;
  /** The title of the sheet text is pasted or a file chosen on, named for its place ("Add from a lab report"). */
  sheet: string;
  /** One line: how to hold what is scanned, or what to take a photo of. */
  how: string;
  /** The line where no camera follows a label (only pages are read): a photo is the way, and it names no outline. */
  howStill?: string;
  /** What to say of a photo, a file or pasted text in which no reader found its kind. */
  nothing: string;
  /** What to say while `loading` holds a still unread. */
  loading?: string;
};

type Props<Kind extends string> = {
  readers: readonly ScreenReader<Kind>[];
  words: ScanWords;
  takesWords?: boolean;
  /**
   * What is scanned here mostly comes as a PDF (a lab report): "Choose PDF" leads, on the camera's screen and on
   * the sheet, and the photo is second. A picture the person has gets a quiet button of its own over the row, for the
   * shared "Choose File" would say PDF twice on one screen. Only where no camera runs (pages alone are read).
   */
  pdfFirst?: boolean;
  /** Whether pasted text is one of the ways in beside the camera's: not where the place has its own box (Jot). */
  pastes?: boolean;
  /** What the readers read with is still on its way: a still, or pasted text, waits for it, and the screen says so. */
  loading?: boolean;
  /**
   * The place takes one scan after another (Jot): beside Done stands "Done, scan another", which hands the scan
   * over here and starts the next with the camera still on. `waiting`: how many it holds, said on the screen.
   */
  another?: ScanAnother<Kind>;
  /** Devices' screens are read here too, by their own reader. */
  device?: ScanDevice;
  /** A paper of several pages is one of the kinds: no camera reads it, and its tap goes on to choosing its files. */
  onPaper?: () => void;
  /**
   * Where the scan sorts what it sees: the kinds it reads here, shown as it opens, each with a drawing and how to
   * scan it best (`ScanStartGuide`), until something is seen or kept. With none, one quiet line says what it is for.
   */
  guide?: readonly GuideKind[];
  /** Why this phone reads no device's screen, said on the device's line of the guide (`ScanStartGuide`). */
  guideLacks?: { why: NotOnPhoneWhy };
  onDone: (found: ScanFound<Kind>) => void;
  onCancel: () => void;
  /** Told what the scan saw and said, as it happens. The label check's alone: no screen of the app gives it. */
  onSaw?: OnSaw;
  /** The label check's free record: no Done, and where the scan would stop it goes on, as by "Keep scanning". */
  endless?: boolean;
  /** Only this panel's photo is wanted, again: `RetakeScan`. */
  retakes?: PanelKind;
};

/**
 * Scans what is printed, the whole screen, for whatever `readers` can read. With a reader of one record (a
 * label) the camera runs on the top half with a box over each line it reads, that reader's fields below,
 * ticking; Done, at any moment, hands over what was read. A whole page (a list) is read from a photo or a PDF
 * only, and handed over as soon as it is read. With no reader of one record there is no camera at all. Nothing
 * is saved here, and it knows no form.
 *
 * Where the camera may see a label or a page it opens on one small outline and one line, with no kind asked
 * (app-ux-review's board "Jot's camera"). A label's words turn the lower half into the label scan's, under its
 * name; a page's make the outline glide out, and the line asks for a photo. The name has "Change" beside it,
 * which shows the kinds to pick from: a tap wins and stays. The kinds come by themselves only when words stand
 * in view that nothing places.
 *
 * The buttons are one row with one primary, always last at the bottom right: `scanRow` alone decides them, and
 * `ScanFoot` draws them (B-4373). What few need stands over the row, quiet: "Paste text", a picture where a PDF
 * leads, and "Start over" by the message of a camera that stopped.
 *
 * Text can be pasted in place of any of them ("Paste text"), and where the phone or the browser can't scan
 * that is the whole screen (`PasteSheet`): pasted text or a chosen file is read at once. It reads what was
 * pasted or typed, never the clipboard, and nothing of it is sent or kept.
 *
 * While the camera runs, everything but this screen is hidden (app.css), and the camera shows behind it.
 * `takesWords`: text no reader finds its kind in is handed over too, as words.
 */
export function ScanScreen<Kind extends string>(props: Props<Kind>) {
  const can = useCanScan();
  const lit = useHasLight();
  // Known a moment after it opens: whoever opened it has asked already.
  return can === null || lit === null ? null : <Screen {...props} canCapture={can} lit={lit} />;
}

function Screen<Kind extends string>({
  readers,
  words,
  takesWords,
  pdfFirst = false,
  pastes = true,
  loading,
  canCapture,
  another,
  device,
  onPaper,
  guide,
  guideLacks,
  onDone,
  onCancel,
  onSaw,
  endless,
  retakes,
  lit,
}: Props<Kind> & { canCapture: boolean; /** The phone has a light to scan by. */ lit: boolean }) {
  const t = useText(scanText);
  // Android's notice is about its reader, which pasted text never meets.
  const [noticeDue, setNoticeDue] = useState(() => canCapture && readerNoticeDue());
  const [pasting, setPasting] = useState(!canCapture);
  /** What was last handed to the readers: the hint under "nothing found" fits it. */
  const [given, setGiven] = useState<ScanGiven>("photo");
  /** The picture last given, which the wait for its words shows. */
  const [inHand, setInHand] = useState<Blob | null>(null);
  /** What the row of buttons holds on to (`scanRow`): it never flaps. */
  const [hold, setHold] = useState<ScanHold>(null);
  /** The phone refused the app its camera. */
  const [refused, setRefused] = useState(false);
  /** The hand-over under way is by "Done, scan another": the next starts, with nothing just kept to be done with. */
  const onward = useRef(false);
  /** One was handed on in this sitting: only then is "kept" said of the newest in the list. */
  const [handed, setHanded] = useState(false);
  /** The person's own word on the light, till the scanner closes. */
  const lightTapped = useRef<boolean | null>(null);
  useEffect(dropKeptLight, []);
  /** Rises as a tap has turned the light on. */
  const [litByTap, setLitByTap] = useState(0);
  /** The opening screen's how-to: nothing is read behind it, or what is seen would take it away. */
  const howTo = useHelp();
  const scan = useScan({
    readers,
    light: lit ? () => lightTapped.current ?? lightAtOpen() : undefined,
    ready: !noticeDue && !pasting,
    paused: howTo.open,
    takesWords,
    canCapture,
    loading,
    onSaw,
    endless,
    // Only an iPhone says whether its camera stands still: no other takes one by itself.
    takesItself: nativePlatform() === "ios",
    retakes,
    onDone,
    takesPicture:
      device &&
      ((picture, seen) => {
        setHold("photo");
        device.onPhoto(picture, seen);
      }),
    takesPhoto:
      another?.onPhoto &&
      ((picture, taken) => {
        setHold("photo");
        another.onPhoto?.(picture, taken);
      }),
    onAnother:
      another &&
      ((found: ScanFound<string>) => {
        setHanded(true);
        // A page read from a photo is kept by itself: its row says so until the person goes on.
        setHold(onward.current ? null : "photo");
        onward.current = false;
        // The readers given are this caller's: what they found is of its kinds.
        another.onDone(found as ScanFound<Kind>);
      }),
  });
  const { windowRef, running, live, hasCamera, busy, lines, shown, reading, note, readFile } = scan;
  const file = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const picture = useRef<HTMLInputElement>(null);
  const devicePhoto = useRef<HTMLInputElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const titleId = useId();
  /** Of a box with a facts panel, its name and what was read of it: a pharmacy's lines are no part of one. */
  const isFood = scan.panel?.kind === "nutrition";
  const big = guide?.includes("food") ? BIG_OVER_SIX : BIG;
  const isPanel = (scan.panel?.count ?? 0) > 1 && !isFood;
  const spec = shown?.target.turn;
  /** What a box with a facts panel prints none of, and of several ingredients the one joined strength: "Ingredients" counts them. */
  const unprinted: readonly string[] =
    spec && scan.boxed
      ? [...new Set([...spec.links, ...spec.signs, ...(isPanel ? spec.vital.slice(1) : [])])]
      : [];
  const fields = shown?.target.fields.filter(({ key, quiet }) => !quiet && !unprinted.includes(key)) ?? [];
  const unprintedRead = unprinted.filter((key) => reading.values[key] !== undefined).length;
  /** What a turn can never be sure of: said as read once it is over, with no tick and no "?". */
  const lesser: readonly string[] = shown?.target.turn?.filled ?? [];
  // The example drawings: two rounds as the camera opens, gone for the sitting at the first photo or once
  // words are in view, so nothing lies over a thing being lined up. Back at the next opening.
  const [examples, setExamples] = useState(true);
  /** A file to read, however it came (chosen, dropped, pasted; `live`: the running camera's own still). */
  /** The last of the running camera's photos was taken from too close for its lens. */
  const [near, setNear] = useState(false);
  const take = (
    one: Blob,
    {
      near: wasNear = false,
      ...how
    }: { live?: boolean; taken?: boolean; byItself?: boolean; near?: boolean; told?: object } = {},
  ) => {
    setNear(wasNear);
    // Where there is a camera or a photo to go back to; the website's whole screen is the paste step.
    setPasting(!canCapture);
    setExamples(false);
    setGiven(how.taken ? "shot" : givenAs({ file: one }));
    setInHand(one.type.startsWith("image/") ? one : null);
    onward.current = false;
    void readFile(one, how);
  };
  const picked = (input: HTMLInputElement) => {
    const one = input.files?.[0];
    input.value = "";
    if (!one) return;
    take(one, { taken: input === photo.current });
  };
  /**
   * Take Photo: one tap. The running camera's own still is read at once, with no step of the phone's camera
   * to confirm it (the user's "it slows things down"). A page's small print is read from the whole photo, so a
   * still smaller than the phone's camera gives, or none (no camera running, an iPhone before iOS 17),
   * opens the phone's camera as before, and so does every tap after it.
   */
  const noStill = useRef(false);
  const [shooting, setShooting] = useState(false);
  /** The last tap gave no photo: the band says so until the next tap. */
  const [again, setAgain] = useState(false);
  // A second tap before the screen has drawn the first finds this at once; a still that comes after the screen
  // was left, cancelled or started over (`turn`) is dropped unread.
  const inShoot = useRef(0);
  const turn = useRef(0);
  useEffect(() => () => void turn.current++, []);
  const liveNow = useRef(running);
  useEffect(() => {
    liveNow.current = running;
    if (running) return;
    // The camera went (cancelled, stopped, the app left): its still is dropped, and the next camera's tap waits
    // for nothing of it.
    turn.current++;
    inShoot.current = 0;
  }, [running]);
  if (shooting && !running) setShooting(false);
  /** `byItself`: the scan took it, with no tap: one that fails only leaves the button. */
  const shoot = async (byItself = false) => {
    if (inShoot.current) return;
    if (!running || noStill.current) {
      return byItself ? undefined : scan.pick(photo.current);
    }
    setShooting(true);
    setShot(null);
    setAgain(false);
    const mine = ++turn.current;
    inShoot.current = mine;
    // It always answers: the still, that this one failed or never came ("again"), or that this phone has none.
    // A device's screen is no print: a second photo for want of words would only keep the person holding still.
    scan.taking(true);
    const still = await takeStill({ words: scan.kind !== "device", itself: byItself });
    scan.taking(false);
    if (inShoot.current === mine) inShoot.current = 0;
    if (mine !== turn.current) return;
    setShooting(false);
    // The camera went meanwhile: nothing is read, and nothing opens over what came next.
    if (!liveNow.current) return;
    // A still that failed or never came: the live view stays and says so. The phone's own camera never opens
    // by itself (a picker opened long after the tap may be refused, and nothing would show: B-4037).
    if (still === "again") return setAgain(!byItself);
    // No still on this phone at all (an older iOS or app), or one too small for a page: the phone's camera, now
    // and at the next taps, where the tap itself opens it.
    if (!still || (!still.most && still.pixels < STILL_PIXELS)) {
      noStill.current = true;
      return byItself ? undefined : scan.pick(photo.current);
    }
    take(still.picture, { live: true, taken: true, byItself, near: !!still.near, told: still.told });
  };
  /** The phone says when it has the photo, so a count can lead up to it. */
  const counts = nativePlatform() === "ios";
  /** The photo is in hand: said for a moment (`now`), though the camera may be at it a little longer. */
  const [shot, setShot] = useState<"now" | "past" | null>(null);
  const caught = useEffectEvent(() => {
    if (!inShoot.current) return;
    onSaw?.({ saw: "panel", moment: "shot" });
    void buzz();
    setShot("now");
  });
  useEffect(() => (counts ? watchShot(() => caught()) : undefined), [counts]);
  useEffect(() => {
    if (shot !== "now") return;
    const timer = setTimeout(() => setShot("past"), SHOT_MS);
    return () => clearTimeout(timer);
  }, [shot]);
  const snap = useEffectEvent(() => void (!busy && shoot(true)));
  useEffect(() => {
    // After this render is done with: it sets the screen's state.
    if (scan.snaps) void Promise.resolve().then(snap);
  }, [scan.snaps]);
  // While the camera still reads and hasn't said to stop, a value in doubt is only not settled yet: the "?" means
  // "we looked, and aren't sure", so it comes once the looking is over (the user's "a little too careful").
  // Said that not all is read, or to move back, it reads on: the looking isn't over (B-3903). Told that Done is
  // ready it reads on too, but what stands is what Done hands over now.
  const settling =
    live && running && !STANDS.includes(scan.step ?? (note.kind === "read" ? note.cue : undefined) ?? "turn");
  // A photo has read the panel, and only the front is still looked for.
  const counting = settling && scan.step !== "front";
  /** A long panel's step that is done by turning the box to its front, for its name. */
  const turnsToFront = scan.step === "front";
  // Until the front is read a box's name is only its ingredients, or a word beside them: none is shown.
  const nameKey = scan.step && scan.unnamed ? shown?.target.turn?.vital[0] : undefined;
  const nameHides = nameKey !== undefined && reading.values[nameKey] !== undefined;
  const read = shown && !retakes && (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-1" data-scan-fields="">
      {fields.map(({ key, unsureShows }) => (
        <ScanFieldRow
          key={key}
          label={shown.words.label(key)}
          value={key === nameKey ? undefined : valueOf(reading, key, shown.words as FieldWords)}
          doubt={reading.doubt?.includes(key)}
          plain={lesser.includes(key)}
          settling={settling}
          unsure={key === nameKey ? undefined : unsureShows && reading.values[unsureShows]}
        />
      ))}
      {scan.panel && isFood && (
        <ScanFieldRow
          wide
          label={PANELS.nutrition}
          value={t(
            scan.panel.count ? (scan.readLive ? "panel.readLive" : "panel.photoTaken") : "panel.found",
          )}
          doubt={false}
          settling={!scan.panel.count}
        />
      )}
      {scan.panel && isPanel && (
        <ScanFieldRow
          wide
          label={t("panel.label")}
          value={
            counting
              ? t("panel.soFar", { count: scan.panel.count })
              : scan.panel.unread
                ? t("panel.unread", { all: scan.panel.count, count: scan.panel.unread })
                : String(scan.panel.count)
          }
          // One read two ways is no missing one, and asks for the photo too.
          doubt={counting || scan.panel.unread > 0 || scan.step === "photo"}
          settling={counting}
        />
      )}
    </ul>
  );
  // A picture on its way to words shows as it does in Jot's list: itself, the spinner, "Reading…" (B-4041).
  const status =
    inHand && busy ? (
      <div role="status" className="border-base-300 rounded-box border">
        <ScanRow lead={<FileLead file={inHand} reading />} name={t("jot.reading")} />
      </div>
    ) : // Waiting for a panel's photo it looks for nothing: the band says what to do.
    scan.step === "photo" && note.kind === "looking" ? null : (
      <ScanStatus
        note={note}
        words={words}
        given={given}
        near={near}
        besides={(isPanel || (isFood && scan.panel?.count) ? 1 : 0) - (nameHides ? 1 : 0) - unprintedRead}
      />
    );
  // Where the camera may see a label or a page (`scan.kind` is told), nothing says which until one is known, and
  // no field shows before there is a label to read them from.
  const sorts = live && scan.kind !== undefined;
  /** Devices' photos wait for their check. */
  const devicesTaken = !!device && device.count > 0;
  // Something of a label is read and shows: where the scan sorts, only once it has named it a label. A page's photo is kept already: nothing of it is in hand. Nor is
  // anything of a label only named by hand (B-3927).
  const has =
    !scan.taken &&
    scan.canFinish &&
    (!live ||
      !!scan.step ||
      ((note.kind === "read" || scan.readUnderNote) && (scan.kind === undefined || scan.kind === "label")));
  const kindId = useId();
  const { example, photoHint, onShow } = useExampleNow();
  const drawn = useMemo(
    () =>
      examplesOf(
        device?.kinds ?? [],
        readers.some((reader) => reader.target.rows === "many"),
      ),
    [device?.kinds, readers],
  );
  const lined = lines.length > 0 || scan.kind != null || (device?.count ?? 0) > 0;
  const showsExamples = sorts && running && examples && !lined && !scan.unplaced;
  if (lined && examples) setExamples(false);
  // The opening screen (B-4045): each kind with its drawing and how, until something is seen or kept, or words
  // stand in view that nothing places (the kinds to pick from need the room).
  const guides =
    sorts && !!guide?.length && scan.kind === null && !scan.unplaced && !(another?.kept.length ?? 0);
  // One line for everything, until a page is seen: only that changes what to do. While an example shows, the
  // line names it.
  const how = !sorts
    ? words.how
    : guides
      ? t("kind.point")
      : showsExamples && example
        ? t(`kind.example.${exampleLine(example)}`)
        : // After a device's photo the next is most likely another: its line, until something else is seen.
          scan.kind === null && (device?.count ?? 0) > 0
          ? t("kind.example.device")
          : // A device, by the person's say or seen by its own words: the photo is the way on, said plainly (B-4036).
            scan.kind === "device"
            ? t(scan.seesDevice ? "kind.seesDevice" : "kind.example.device")
            : t(scan.kind === "page" ? "kind.flat" : "kind.show");
  /** The kinds to pick from show: by "Change", or by themselves where nothing places the words in view. */
  const [changing, setChanging] = useState(false);
  const picking = sorts && (changing || scan.unplaced);
  const kinds = useRef<HTMLDivElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  /** Where the focus goes once "Change" has opened the kinds, or a pick has closed them: never lost with either. */
  const moved = useRef<"opened" | "picked" | null>(null);
  // A tap wins and stays; the name is back, with the focus on the way to change it again.
  const pick = (is: NonNullable<typeof scan.kind>) => {
    moved.current = changing ? "picked" : null;
    setChanging(false);
    scan.choose(is);
  };
  useEffect(() => {
    const to = moved.current;
    moved.current = null;
    if (to === "opened")
      (
        kinds.current?.querySelector<HTMLInputElement>("input:checked") ??
        kinds.current?.querySelector<HTMLInputElement>("input")
      )?.focus();
    if (to === "picked") change.current?.focus();
  }, [changing]);
  const listed = another?.kept ?? [];
  /** What is kept and still there: a row the x took away stands in the list a while, and counts no more. */
  const kept = listed.filter((one) => !one.gone);
  // The phone keeps the camera from the app, its own camera screen with it: no photo is offered till one runs.
  const refusedNow =
    note.kind === "stopped" && (note.why === "cameraDenied" || note.why === "cameraRestricted");
  if (refusedNow && !refused) setRefused(true);
  if (running && refused) setRefused(false);
  /**
   * What a facts panel too much for the moving camera waits for: its photo, or a turn to its front. So while that photo
   * is on its way, too: the row stands still.
   */
  const [asks, setAsks] = useState<ScanMoment["asks"]>(null);
  const asksNow = busy || shooting ? asks : scan.leftBefore ? "another" : scan.step;
  if (asksNow !== asks) setAsks(asksNow);
  const row = scanRow(
    {
      filled: has,
      seen: scan.kind,
      running,
      stopped: note.kind === "stopped",
      // A still on its way belongs to this scan: Done waits for it, so it is never read into the next one.
      working: busy || shooting,
      kept: kept.length > 0 || devicesTaken,
      another: !!another,
      pdfFirst,
      noPhoto: refused || refusedNow,
      asks,
    },
    hold,
  );
  if (row.hold !== hold) setHold(row.hold);
  const fromTheStart = (how?: { keepKind: boolean }) => {
    setHold(null);
    scan.startOver(how);
  };
  // The light came on by a tap in mid-scan: the scan starts over (the user, 2026-12-29). The same light the phone
  // puts back by itself (after a photo, on a fresh camera) is no tap, and clears nothing. By what is so as the light
  // is on, not as it was tapped: Done may have come between.
  const litInScan = useEffectEvent(() => {
    if (scan.begun()) fromTheStart({ keepKind: true });
  });
  useEffect(() => {
    // After this render is done with: it sets the screen's state.
    if (litByTap) void Promise.resolve().then(litInScan);
  }, [litByTap]);
  // Never in the row of ways on. While the camera runs it stands on the line that counts what it empties, once
  // a field is read, and beside Keep scanning once the scan has stopped by itself (the user, 2026-12-27); else by
  // the message that names it, or over what a photo gave.
  const emptying = running && has && !retakes && !busy && !shooting && (
    <StartOver
      beside={scan.resting}
      onPress={() => {
        fromTheStart();
        // It goes with what it emptied: the focus goes where Keep scanning puts it.
        foot.current?.querySelector<HTMLElement>("[data-scan-way]:last-of-type")?.focus();
      }}
    />
  );
  const counted =
    emptying && !scan.resting ? (
      <div className="flex items-center gap-2">
        {status}
        {emptying}
      </div>
    ) : (
      status
    );
  // After a photo with no words, the row's Take Photo is the one way on (B-5176): its note says how to take a
  // better one, and two ways that both sound like the camera leave a person to guess.
  const photoAgain =
    note.kind === "noWords" &&
    (given === "shot" || given === "photo") &&
    !row.inHand &&
    row.ways.at(-1) === "photo";
  const startOver = hasCamera && !busy && !photoAgain && (!live || note.kind === "stopped") && (
    <Button className="min-h-11" onClick={() => fromTheStart()}>
      {live ? t("startOver") : t("camera")}
    </Button>
  );
  const onWay: Partial<Record<ScanWay, () => void>> = {
    cancel: onCancel,
    // What is in hand first; then everything kept, the devices' photos among it: the place's one walk.
    done: () => {
      onward.current = false;
      if (!has && another && (kept.length || devicesTaken)) return another.onAll();
      if (!has && devicesTaken) return device.onCheck();
      void scan.finish();
    },
    skipPhoto: () => onWay.done?.(),
    skip: () => onWay.done?.(),
    another: () => {
      onward.current = has;
      if (!has) setHold(null);
      if (has || scan.taken) void scan.finish(true);
    },
    photo: () => void shoot(),
    file: () => scan.pick(file.current),
    pdf: () => scan.pick(file.current),
  };
  // The ways in few people need, quiet, over the row and never in it: only while nothing is in hand.
  const quietWays = !row.inHand && !row.working && (pastes || pdfFirst) && (
    <div className="-ms-3 flex flex-wrap" data-scan-quiet="">
      {pdfFirst && (
        <Button variant="ghost" className="px-3" icon={Image} onClick={() => scan.pick(picture.current)}>
          {t("pickPhoto")}
        </Button>
      )}
      {pastes && (
        <Button variant="ghost" className="px-3" icon={ClipboardPaste} onClick={() => setPasting(true)}>
          {t("paste.open")}
        </Button>
      )}
    </div>
  );
  // Between scans nobody knows what comes: the box is the default one, with what was scanned in it.
  const between = !scan.taken && (sorts ? scan.kind === null : !live && !has);
  // Every kind is the one row (`ScanRow`): a tap opens its check, the x takes it away, Undo in its place.
  const keptRow = (one: ScanKept, fresh: boolean) => (
    <li key={one.id}>
      {one.gone ? (
        <ScanRowGone said={one.gone.said} onUndo={one.gone.onUndo} />
      ) : one.failed ? (
        <ScanRowFailed lead={one.icon} remove={one.remove}>
          {one.failed}
        </ScanRowFailed>
      ) : (
        <ScanRow
          lead={one.icon}
          name={one.name}
          under={one.under}
          doubt={one.doubt}
          busy={one.busy}
          fresh={fresh}
          openAttrs={{ "data-scan-kept": "" }}
          onOpen={one.onOpen}
          remove={one.remove}
        />
      )}
    </li>
  );
  // Every row, newest on top: the lower half scrolls.
  const keptList = (
    <div className="space-y-2" data-scan-kept-list="">
      <ul className="border-base-300 divide-base-300 rounded-box divide-y overflow-hidden border">
        {listed.map((one) => keptRow(one, one === kept[0] && between && handed))}
      </ul>
      {/* How to hold the next one is said only where the camera reads: a door for pages alone has no bottle. */}
      {sorts && !row.inHand && <p className="text-muted px-2 text-sm">{t("another.how")}</p>}
    </div>
  );
  // While a label is followed live the list folds to one line, in a place kept for it so nothing moves: its
  // fields need the room. For anything else in view the list stays (m282).
  const fold = another && (
    <div className="flex min-h-10 w-full items-center">
      {(sorts ? scan.kind === "label" : !between) && !scan.taken && kept.length > 0 && (
        <button
          type="button"
          className="flex min-h-10 w-full items-center gap-2 text-start font-medium"
          data-scan-kept-fold={kept.length}
          onClick={() => (has ? void scan.finish() : another.onAll())}
        >
          {/* Never a kind's icon: what is being read now may be another kind than what was kept. */}
          <Rows3 aria-hidden="true" className="text-muted size-5 shrink-0" />
          <span className="grow">{t("another.scanned", { count: kept.length })}</span>
          <Chevron open={false} closed="right" />
        </button>
      )}
    </div>
  );
  // A page's photo, read and kept: what it was and how much of it, and the way to say it was something else.
  const takenBox = kept[0] && (
    <div className="bg-base-200 space-y-3 rounded-lg p-3" data-scan-taken="">
      <div className="flex items-center gap-3">
        {kept[0].icon}
        <span>
          <span className="block font-medium">{kept[0].name}</span>
          <span className="text-muted block text-sm">{kept[0].under}</span>
        </span>
      </div>
      {another?.readAs}
    </div>
  );
  const saidHere = (text: string) => (
    <p
      role="status"
      data-scan-said=""
      className={`flex items-center gap-2 rounded-lg px-3 py-2 text-base ${CUES.enough.weight} ${CUES.enough.band}`}
    >
      <Check aria-hidden="true" className="size-5 shrink-0" />
      {text}
    </p>
  );
  /** The phone's own camera, for a still of a whole page. */
  const photoInput = (
    <input
      ref={photo}
      type="file"
      accept="image/*"
      capture="environment"
      hidden
      data-scan-photo=""
      onChange={(e) => picked(e.target)}
    />
  );
  /** The camera screen's file inputs (the paste step has its own file input; the website has only that step). */
  const inputs = canCapture && (
    <>
      <input
        ref={file}
        type="file"
        // A PDF alone opens the phone's files at once, with no menu of photos first.
        accept={pdfFirst ? PDF_ACCEPT : FILE_ACCEPT}
        hidden
        data-scan-file=""
        onChange={(e) => picked(e.target)}
      />
      {pdfFirst && (
        <input
          ref={picture}
          type="file"
          accept={PICTURE_ACCEPT}
          hidden
          data-scan-picture=""
          onChange={(e) => picked(e.target)}
        />
      )}
      {photoInput}
    </>
  );

  // A page is a photo's: nothing the live scan said of a label holds for it. A photo on its way, or one that
  // didn't come, is said before anything the scan says.
  const cue =
    shooting || again || scan.kind === "page"
      ? null
      : scan.step
        ? scan.step
        : note.kind === "read"
          ? (note.cue ?? null)
          : scan.resting
            ? "none"
            : null;
  const lacks = (note.kind === "read" && note.lacks) || [];
  /** What the scan waits for the person to do, in the middle of the picture: never while it reads by itself. */
  const sign: "whole" | "front" | "tap" | "far" | null =
    busy || !running || scan.resting || picking
      ? null
      : cue === "photo"
        ? scan.watches
          ? "whole"
          : "tap"
        : cue === "front"
          ? scan.frontInView
            ? null
            : "front"
          : cue === "far"
            ? "far"
            : scan.asksPhoto || (scan.seesDevice && row.hold !== "photo") || again
              ? "tap"
              : null;
  const tellSays = useEffectEvent(() => onSaw?.({ saw: "says", kind: scan.kind ?? null, cue, lacks }));
  const lacking = lacks.join();
  useEffect(() => tellSays(), [scan.kind, cue, lacking]);

  if (noticeDue)
    return (
      <ScanDialog titleId={titleId} behind data-scan-screen="" onCancel={onCancel}>
        <ReaderNotice titleId={titleId} onStart={() => setNoticeDue(false)} onCancel={onCancel} />
      </ScanDialog>
    );

  if (pasting) {
    // A label's fields show once its words are read: then Done hands them over.
    const sorted = !!shown && has;
    // Where this step is the whole screen, the devices' photos wait on it, and Done opens their check.
    const waitsHere = !canCapture && devicesTaken;
    return (
      <ScanDialog titleId={titleId} modal data-scan-screen="paste" onCancel={onCancel}>
        <PasteSheet
          titleId={titleId}
          title={words.sheet}
          files={
            scan.pdfOnly
              ? { accept: PDF_ACCEPT, pdfOnly: true, pdfFirst }
              : { accept: FILE_ACCEPT, pdfOnly: false }
          }
          // An old phone's app reads a PDF too, and is no browser.
          privacy={t(
            scan.pdfOnly && import.meta.env.BUILD_TARGET !== "native"
              ? "paste.privacyBrowser"
              : "paste.privacy",
          )}
          busy={busy}
          // At rest the area says that reading starts by itself.
          status={
            note.kind === "waiting" || note.kind === "starting" || note.kind === "looking" ? null : status
          }
          other={
            canCapture ? (
              <Button
                disabled={busy}
                className="w-full max-w-xs"
                icon={Camera}
                onClick={() => {
                  if (!hasCamera) return void shoot();
                  setPasting(false);
                  scan.startOver();
                }}
              >
                {t(hasCamera ? "camera" : "photo")}
              </Button>
            ) : (
              // No camera here to notice a device: the person says it is one, and its photo is not read for words.
              device && (
                <>
                  <input
                    ref={devicePhoto}
                    type="file"
                    accept="image/*"
                    hidden
                    data-scan-device-photo=""
                    onChange={(e) => {
                      const one = e.target.files?.[0];
                      e.target.value = "";
                      if (one) device.onPhoto(one, null);
                    }}
                  />
                  <Button
                    disabled={busy}
                    className="w-full max-w-xs"
                    icon={Image}
                    onClick={() => devicePhoto.current?.click()}
                  >
                    {t("paste.devicePhoto")}
                  </Button>
                </>
              )
            )
          }
          onCancel={onCancel}
          onDone={!endless && (sorted || waitsHere) ? onWay.done : undefined}
          onText={(text) => {
            // Where one scan follows another a pasted page is kept as it is read: the screen that says so is the
            // scanner's, not this step.
            if (another) setPasting(false);
            onward.current = false;
            setNear(false);
            setGiven("pasted");
            setInHand(null);
            void scan.readPasted(text);
          }}
          onFile={(one) => take(one)}
        >
          {canCapture && !hasCamera && photoInput}
          {sorted && read}
          {waitsHere && listed.length > 0 && keptList}
        </PasteSheet>
      </ScanDialog>
    );
  }

  return (
    <ScanDialog titleId={titleId} behind ownFocus data-scan-screen="" onCancel={onCancel}>
      <div className="flex h-full flex-col landscape:flex-row">
        {/* Big for the whole scan, small once it is over (`scan.over`), so what was read has its room (the user,
            2026-12-29). In landscape the two stand side by side, and nothing changes. */}
        {hasCamera && (
          <div
            data-scan-size={scan.over ? "small" : "big"}
            className={`relative flex shrink-0 flex-col justify-end motion-safe:transition-[height] motion-safe:duration-(--motion) motion-safe:ease-(--motion-ease) landscape:h-full landscape:w-1/2 ${scan.over ? SMALL[another || scan.kind !== undefined ? "another" : "one"] : big} ${running ? "" : "bg-neutral"}`}
          >
            <MarksOver ground={running && !scan.resting ? "dark" : "neutral"} />
            {/* Where the phone shows its camera: always the big place, so its picture never stretches or starts again
                as the size changes. The lower part, which nothing shows through, slides over it. */}
            <div
              ref={windowRef}
              data-scan-window=""
              className={`pointer-events-none absolute inset-x-0 top-0 landscape:h-full ${big}`}
            />
            {/* The room over the band: the outline's, and the boxes'. */}
            <div className="relative flex min-h-0 grow flex-col">
              {running && !scan.resting && (
                <ScanOutline
                  // A facts panel to photograph fills the picture as a page does.
                  size={scan.kind === "page" || asks === "photo" || asks === "another" ? "page" : "small"}
                  ahead={showsExamples && example === "list" ? photoHint : 0}
                >
                  {shot === "now" || (shooting && !shot) ? (
                    <ScanCount counts={counts} shot={shot !== null} />
                  ) : (
                    sign && <ScanSign>{t(sign === "far" ? "farther" : `sign.${sign}`)}</ScanSign>
                  )}
                  {showsExamples && !sign && !shooting && (
                    <ScanExamples
                      kinds={drawn}
                      onShow={(kind) => {
                        onShow(kind);
                        if (!kind) setExamples(false);
                      }}
                    />
                  )}
                </ScanOutline>
              )}
              {/* The boxes stand where the phone says the words are, clipped to this room: never outside the picture,
                  nor under the band and its words. None while a photo is asked for: what the camera still reads is no
                  help in lining it up. */}
              {running && !scan.asksPhoto && asks !== "photo" && !scan.resting && (
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 [clip-path:inset(0)]">
                  {lines.map(
                    ({ box: at, id }, i) =>
                      at && (
                        <span
                          key={id ?? i}
                          data-scan-line=""
                          className="border-primary fixed rounded-sm border-2"
                          style={{ left: at.x, top: at.y, width: at.width, height: at.height }}
                        />
                      ),
                  )}
                </div>
              )}
            </div>
            {/* A trial build says which commit it is (VITE_SCAN_BUILD): the store's builds have none. */}
            {import.meta.env.VITE_SCAN_BUILD && (
              <span
                data-scan-build=""
                className="bg-neutral/80 text-neutral-content absolute top-[env(safe-area-inset-top)] right-0 px-2 py-1 text-xs"
              >
                {import.meta.env.VITE_SCAN_BUILD}
              </span>
            )}
            {/* It said to stop, and has. The picture may move on under it (an iPhone's camera runs on, its light
                out), so it is dimmed enough to read as over, and one quiet button reads on. */}
            {scan.resting && <div data-scan-resting="" className="bg-neutral/75 absolute inset-0" />}
            {/* A phone with no light gets no button that does nothing. */}
            {lit && (
              <ScanLight
                shown={running && !scan.over}
                onTap={(on) => (lightTapped.current = on)}
                onTold={(on) => {
                  onSaw?.({ saw: "lit", on });
                  if (on) setLitByTap((n) => n + 1);
                }}
              />
            )}
            {/* Not over a camera that stopped: the line under the picture says so, and how to hold it helps nobody. */}
            {live && note.kind !== "stopped" && (
              <div className="relative flex w-full flex-col items-center gap-2">
                {scan.resting && (
                  <div className="scan-ways-on flex items-center justify-center gap-3 px-4">
                    {emptying}
                    <Button
                      variant="ghost"
                      className="bg-base-100"
                      data-scan-on=""
                      onClick={() => {
                        scan.readOn();
                        foot.current?.querySelector<HTMLElement>("[data-scan-way]:last-of-type")?.focus();
                      }}
                    >
                      {t("page.keep")}
                    </Button>
                  </div>
                )}
                {/* It took a bottle it was reading for a page: one tap goes on with what it had read (B-4486). */}
                {scan.asksPhoto && note.kind === "read" && !shooting && !picking && (
                  <Button
                    variant="ghost"
                    className="bg-base-100"
                    data-scan-is-label=""
                    onClick={() => {
                      scan.choose("label");
                      // It goes with the tap: the focus goes where a pick of the kind puts it.
                      change.current?.focus();
                    }}
                  >
                    {t("kind.isLabel")}
                  </Button>
                )}
                <ScanBand
                  how={
                    shooting
                      ? t("still.hold")
                      : again
                        ? t("display.noPhoto")
                        : // The page just kept is still in view: it is not asked for again.
                          (between || (row.hold === "photo" && row.inHand && !has)) && kept[0]
                          ? kept[0].says
                          : how
                  }
                  cue={cue}
                  // A panel's next line says of itself that the photo is taken.
                  said={shooting && !shot ? t("still.hold") : shot && !scan.step ? t("still.taken") : ""}
                  lacks={lacks}
                  panel={scan.panel?.kind ?? "supplement"}
                  missed={scan.missedRows}
                  readLive={scan.readLive}
                  label={(key) => shown?.words.label(key) ?? ""}
                />
              </div>
            )}
          </div>
        )}
        <div className="bg-base-100 flex min-h-0 grow flex-col">
          <div
            // Under the picture it is clear of the notch already.
            className={`min-h-0 grow space-y-2 overflow-y-auto px-4 ${hasCamera ? "pt-2 landscape:pt-[max(0.5rem,env(safe-area-inset-top))]" : "pt-[max(0.5rem,env(safe-area-inset-top))]"}`}
          >
            {/* The switch's row says what the title did, and a short phone's ten fields need its room. */}
            <h2 id={titleId} className={sorts ? "sr-only" : "text-lg font-semibold"}>
              {words.title}
            </h2>
            {/* Said once as it is known, and again as it changes. */}
            {sorts && (
              <p className="sr-only" aria-live="polite" data-scan-kind-said="">
                {scan.kind && t(`kind.${scan.kind}`)}
              </p>
            )}
            {sorts && picking && (
              // The kinds stand alone on their line, in equal parts.
              <div>
                {/* The radios inside are what is tapped or keyed (a key on one clicks it too): this only hears them. */}
                {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
                <div
                  ref={kinds}
                  data-scan-kinds=""
                  // A radio already picked says nothing when tapped again: the kind the scan found, tapped, is
                  // the person's own from then on, and the row closes as it does for any other.
                  onClick={(event) => {
                    const tapped = event.target instanceof HTMLInputElement ? event.target.value : null;
                    if (scan.kind && tapped === scan.kind) pick(scan.kind);
                  }}
                >
                  <span id={kindId} className="sr-only">
                    {t("kind.name")}
                  </span>
                  <ChoiceGroup
                    // As tall as the buttons under it, across the screen in equal parts. The picked one wears the
                    // pressed look, as a chip does: the screen's one primary is the way on.
                    className="[&_[role=radiogroup]]:flex [&_[role=radiogroup]]:w-full [&_[role=radiogroup]]:flex-nowrap [&_input]:h-10 [&_input]:min-w-0 [&_input]:flex-1 [&_input]:px-1 [&_input]:text-sm [&_input:checked]:[--btn-color:var(--color-neutral)] [&_input:checked]:[--btn-fg:var(--color-neutral-content)]"
                    name="scan-kind"
                    labelledBy={kindId}
                    options={[
                      ...(device ? [{ value: "device" as const, label: t("kind.device") }] : []),
                      { value: "label" as const, label: t("kind.label") },
                      { value: "page" as const, label: t("kind.page") },
                      ...(onPaper ? [{ value: "paper" as const, label: t("kind.paper") }] : []),
                    ]}
                    value={scan.kind ?? null}
                    onChange={(kind) => (kind === "paper" ? onPaper?.() : pick(kind))}
                  />
                </div>
              </div>
            )}
            {sorts && !picking && scan.kind && (
              <div className="flex min-h-10 items-center gap-2">
                <>
                  <p className="text-lg font-semibold" data-scan-kind={scan.kind}>
                    {t(isFood && scan.kind === "label" ? "kind.guide.food.name" : `kind.${scan.kind}`)}
                  </p>
                  {/* Straight after the name it changes. */}
                  <Button
                    ref={change}
                    variant="ghost"
                    className="text-primary min-h-10"
                    data-scan-change=""
                    onClick={() => {
                      moved.current = "opened";
                      setChanging(true);
                    }}
                  >
                    {t("kind.change")}
                  </Button>
                </>
              </div>
            )}
            {!hasCamera && <p data-scan-how="">{words.howStill ?? words.how}</p>}
            {/* One size whatever it holds: nothing under it moves as the kind is found. */}
            <div className={sorts ? "min-h-52 space-y-2" : "space-y-2"}>
              {scan.taken || retakes
                ? null
                : sorts && scan.kind !== "label"
                  ? note.kind === "read" || note.kind === "looking"
                    ? null
                    : status
                  : counted}
              {startOver}
              {/* With no picture there is no band: what it would say is said here, over what it speaks of. */}
              {!sorts && another && scan.taken && saidHere(t("another.taken"))}
              {!sorts && between && handed && kept[0] && saidHere(kept[0].says)}
              {scan.taken
                ? takenBox
                : // Whatever is in view but a label being followed, what was scanned stays listed, the devices'
                  // photos among it.
                  sorts && scan.kind !== "label" && listed.length
                  ? keptList
                  : sorts && scan.kind === null
                    ? // One quiet line says what the camera is for: no kind is asked.
                      note.kind !== "stopped" &&
                      (guides ? (
                        <ScanStartGuide
                          kinds={guide}
                          devices={device?.kinds}
                          lacks={guideLacks}
                          help={howTo}
                          onPaper={onPaper}
                        />
                      ) : (
                        <p className="text-muted text-sm" data-scan-for="">
                          {t(device ? "kind.forWhatDevice" : "kind.forWhat")}
                        </p>
                      ))
                    : // With no camera to tell a kind, what was scanned is listed between scans all the same.
                      !sorts && between && listed.length
                      ? keptList
                      : !sorts || scan.kind === "label"
                        ? read
                        : // A page: the line in the picture says what to do, and nothing here repeats it.
                          null}
              {quietWays}
            </div>
            {/* Where the list still scrolls, a value cut at its foot never looks like an empty one. */}
            <div aria-hidden="true" className="from-base-100 sticky bottom-0 h-3 bg-linear-to-t" />
          </div>
          <div
            ref={foot}
            className="flex flex-col gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            {inputs}
            {/* The opening screen's kinds run down to the buttons: the fold takes its room when it comes (m295). */}
            {!guides && fold}
            <ScanFoot
              ways={endless || retakes ? row.ways.filter((way) => !HANDS_OVER.includes(way)) : row.ways}
              working={row.working}
              plain={turnsToFront}
              photoHint={showsExamples ? photoHint : 0}
              onWay={onWay}
            />
          </div>
        </div>
      </div>
    </ScanDialog>
  );
}

const valueOf = (reading: Reading, key: string, words: FieldWords) => {
  const value = reading.values[key];
  return value === undefined ? undefined : (words.value?.(key, value) ?? value);
};

/**
 * One field: ticked with its value, or waiting. What was read but isn't sure shows without a tick, and a value
 * the reading has in doubt shows with a "?", never the green tick.
 */
function ScanFieldRow({
  label,
  value,
  unsure,
  wide,
  doubt,
  plain,
  settling,
}: {
  label: string;
  value?: string;
  unsure?: string;
  /** It says more than a value: the whole line is its own. */
  wide?: boolean;
  doubt?: boolean;
  /** Its doubt is no question here: the value stands with no mark at all. */
  plain?: boolean;
  /** The camera still reads: a value in doubt may yet settle, and is shown quietly, with no "?". */
  settling?: boolean;
}) {
  const t = useText(scanText);
  const ticked = value !== undefined;
  const bare = ticked && !!doubt && !!plain && !settling;
  const asked = ticked && !!doubt && !settling && !plain;
  const reading = ticked && !!doubt && !!settling;
  const Icon = ticked && !reading ? Check : Circle;
  return (
    <li
      className={`flex min-w-0 gap-2 text-sm ${wide ? "col-span-2" : ""}`}
      data-scan-field={asked ? "doubt" : bare ? "plain" : reading ? "reading" : ticked ? "read" : "waiting"}
    >
      {asked ? (
        // The one mark of doubt, in the tick's place: the words after the label say it to a screen reader.
        <DoubtMark compact quiet className="mt-0.5" />
      ) : bare ? (
        <span aria-hidden="true" className="size-4 shrink-0" />
      ) : (
        <Icon
          aria-hidden="true"
          // Still being read: the waiting circle, dashed (no icon of its own in the app's bundle).
          strokeDasharray={reading ? "3.5 3.5" : undefined}
          className={`mt-0.5 size-4 shrink-0 ${ticked && !reading ? "text-success" : "text-muted"}`}
        />
      )}
      <span className="min-w-0">
        <span className={ticked ? "font-medium" : "text-muted"}>{label}</span>
        <span className="sr-only">
          : {t(asked ? "inDoubt" : reading ? "stillReading" : ticked ? "isRead" : "notReadYet")}
        </span>
        {(value ?? unsure) && (
          <span className={`block truncate ${ticked ? "" : "text-muted italic"}`}>{value ?? unsure}</span>
        )}
      </span>
    </li>
  );
}

const STOPPED = {
  cameraDenied: "denied",
  cameraRestricted: "restricted",
  left: "left",
  unsupported: "failed",
  stopped: "failed",
  failed: "failed",
} as const;

/** The band's faces for a cue: only to stop turning has a colour and an icon. */
const CUES = {
  turn: { words: "turnMore", band: "bg-neutral/80 text-neutral-content", icon: null, weight: "font-medium" },
  check: {
    words: "checkDoubt",
    band: "bg-warning text-warning-content",
    icon: CircleQuestionMark,
    weight: "font-semibold",
  },
  enough: {
    words: "enough",
    band: "bg-success text-success-content",
    icon: Check,
    weight: "font-semibold",
  },
  // Something is still to be read, and it reads on: nothing is doubted, so no "?" and no amber (app-ux-review, m531).
  missing: {
    words: "lacking",
    band: "bg-neutral/80 text-neutral-content",
    icon: null,
    weight: "font-semibold",
  },
  // Nothing new for a while: the same, and that Done is fine.
  either: {
    words: "lackingOrDone",
    band: "bg-neutral/80 text-neutral-content",
    icon: null,
    weight: "font-semibold",
  },
  // Its time is up, or turned round and the rest never came: no green, since not all may be read, and no warning,
  // since many lack it.
  ready: {
    words: "ready",
    band: "bg-neutral/80 text-neutral-content",
    icon: null,
    weight: "font-semibold",
  },
  // Its time is up and nothing was read.
  none: {
    words: "readNothing",
    band: "bg-neutral/80 text-neutral-content",
    icon: null,
    weight: "font-semibold",
  },
  photo: {
    words: "panel.photo",
    band: "bg-warning text-warning-content",
    icon: null,
    weight: "font-semibold",
  },
  // To turn the box is no warning (app-ux-review, B-5419).
  front: {
    words: "panel.front",
    band: "bg-neutral/80 text-neutral-content",
    icon: null,
    weight: "font-semibold",
  },
  // No words in the picture for a while: said as the cue to turn is.
  far: { words: "farther", band: "bg-neutral/80 text-neutral-content", icon: null, weight: "font-semibold" },
} as const;
const CUE_KEYS = [
  "turn",
  "check",
  "enough",
  "missing",
  "either",
  "ready",
  "none",
  "far",
  "photo",
  "front",
] as const;
/** The cues with which what is read stands as Done hands it over. */
const STANDS: readonly ScanCue[] = ["enough", "check", "either", "ready", "photo"];
/** A facts panel's heading, as every box prints it. */
const PANELS = { drug: "Drug Facts", supplement: "Supplement Facts", nutrition: "Nutrition Facts" } as const;
/** The ways that hand the scan over as it is. */
const HANDS_OVER: readonly ScanWay[] = ["done", "skipPhoto", "skip"];
/** "Photo taken" stands in the picture this long: about one beat of the count. */
const SHOT_MS = 600;
/** The band names this many of the fields still empty: more would be a list to read, and the fields show below. */
const LACKS_NAMED = 2;

/**
 * The band at the foot of the camera's picture, where the eye is: how to hold what is scanned, or what the scan
 * says of how far it is. All its faces stand on one another with one showing, so it is as tall as the tallest
 * whatever it says. `lacks`: the fields still empty, whose names (`label`) it says to turn for. `missed`: the panel's
 * photo showed fewer rows than the camera had read, and another is asked for. `readLive`: no photo was taken of it.
 */
function ScanBand({
  how,
  cue,
  said,
  lacks,
  panel,
  missed,
  readLive,
  label,
}: {
  how: string;
  cue: ScanCue | "none" | null;
  /** With no cue, what a screen reader is told of a photo on its way. */
  said: string;
  lacks: readonly string[];
  panel: PanelKind;
  missed: boolean;
  readLive: boolean;
  label: (key: string) => string;
}) {
  const t = useText(scanText);
  const fields = formatList(lacks.slice(0, LACKS_NAMED).map(label));
  const says = (key: (typeof CUE_KEYS)[number]) =>
    key === "missing" || key === "either"
      ? t(CUES[key].words, { fields })
      : key === "photo"
        ? t(missed ? "panel.missedRows" : "panel.photo", { panel: PANELS[panel] })
        : key === "front" && readLive
          ? t("panel.frontLive", { panel: PANELS[panel] })
          : t(CUES[key].words);
  return (
    <div
      data-scan-band=""
      data-scan-cue={cue ?? ""}
      className={`motion-colors relative grid w-full items-center px-4 py-2 ${BAND_LINE} ${cue ? CUES[cue].band : "bg-neutral/80 text-neutral-content"}`}
    >
      <p className={`col-start-1 row-start-1 font-semibold ${cue ? "invisible" : ""}`}>{how}</p>
      {CUE_KEYS.map((key) => {
        const { icon: Icon, weight } = CUES[key];
        return (
          <p
            key={key}
            aria-hidden="true"
            className={`col-start-1 row-start-1 flex items-center gap-2 ${weight} ${key === cue ? "" : "invisible"}`}
          >
            {Icon && <Icon className="size-5 shrink-0" />}
            {says(key)}
          </p>
        );
      })}
      {/* Said once as it comes: a face that only shows itself isn't. */}
      <p className="sr-only" aria-live="polite">
        {cue ? says(cue) : said}
      </p>
    </div>
  );
}

/** What the readers were given: a photo just taken (`shot`) or any other picture, a file with its own words (a PDF), or pasted text. */
export type ScanGiven = "shot" | "photo" | "file" | "pasted";
export const givenAs = (
  given: { text: string } | { file: Blob } | { paper: unknown } | null | undefined,
): ScanGiven =>
  !given
    ? "photo"
    : "text" in given
      ? "pasted"
      : "paper" in given
        ? "file"
        : given.file.type.startsWith("image/")
          ? "photo"
          : "file";

/**
 * What a scan says of how far it is, or what went wrong, with a way on. The hint after "nothing found" is picked
 * here, once, by what was given: a sharper photo for a photo, the whole of it for pasted text, none for a file.
 */
export function ScanStatus({
  note,
  words,
  given,
  near = false,
  besides = 0,
}: {
  note: ScanNote;
  words: Pick<ScanWords, "nothing" | "loading">;
  given: ScanGiven;
  /** The photo was taken from too close. */
  near?: boolean;
  /** Rows shown as read that are no field: a box's ingredients. */
  besides?: number;
}) {
  const t = useText(scanText);
  const docs = useText(profilePages);
  if (note.kind === "stopped")
    return (
      <div className="space-y-2">
        <Message tone={note.why === "left" ? "info" : "error"}>{t(STOPPED[note.why])}</Message>
        {note.why === "cameraDenied" && (
          <Button className="min-h-11" onClick={() => void openPhoneSettings()}>
            {t("settings")}
          </Button>
        )}
      </div>
    );
  if (note.kind === "refused")
    return <Message tone="error">{docs(`documents.refused.${note.refusal}`)}</Message>;
  if (note.kind === "picturePdf") return <Message tone="error">{t("paste.picturePdf")}</Message>;
  if (note.kind === "notPdf") return <Message tone="error">{t("paste.notPdf")}</Message>;
  if (note.kind === "noReader") return <Message tone="error">{t("paste.noReader")}</Message>;
  if (note.kind === "tooLong") return <Message tone="error">{t("paste.tooLong")}</Message>;
  const hint =
    given === "photo" || given === "shot"
      ? ` ${t("photoHint")}`
      : given === "pasted"
        ? ` ${t("paste.hint")}`
        : "";
  if (note.kind === "unreadable")
    return (
      <Message tone="error">
        {t(given === "photo" || given === "shot" ? "unreadablePhoto" : "unreadable")}
      </Message>
    );
  if (note.kind === "noWords")
    return (
      <Message tone="error">
        {t(near ? "noWordsNear" : given === "photo" || given === "shot" ? "noWordsPhoto" : "noWords")}
      </Message>
    );
  if (note.kind === "nothing")
    return (
      <Message tone="error">
        {words.nothing}
        {hint}
        {note.pages && ` ${pagesSaid(note.pages, t)}`}
      </Message>
    );
  if (note.kind === "waiting") return null;
  if (note.kind === "read")
    return (
      <p role="status" className="text-muted text-sm">
        {t("read", { count: note.count + besides })}
      </p>
    );
  return (
    <p role="status" className="text-muted text-sm">
      {note.kind === "pages"
        ? pagesSaid(note, t)
        : note.kind === "loading"
          ? (words.loading ?? t("sorting"))
          : t(note.kind)}
    </p>
  );
}
