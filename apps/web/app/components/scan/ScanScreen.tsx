import type { DisplayKind, Reading, ScanCue } from "@caretook/data/domain";
import { formatList } from "~/lib/core/format";
import type { ExampleKind } from "~/components/display-scan/ScanExamples";
import type { FieldWords, ScanFound, ScreenReader } from "~/lib/scan/scanFound";
import type { ScanNote } from "~/lib/scan/useScan";

import { profilePages, scan as scanText } from "@caretook/data/i18n";
import {
  Camera,
  Check,
  Circle,
  CircleQuestionMark,
  ClipboardPaste,
  FileUp,
  Image,
  Rows3,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button, Chevron, ChoiceGroup, Message } from "~/components/ui";
import { FileLead, ScanRow, ScanRowFailed, ScanRowGone } from "./ScanRow";
import { ScanExamples } from "~/components/display-scan/ScanExamples";
import { useText } from "~/lib/i18n/useText";
import { openPhoneSettings, takeStill } from "~/lib/native/textCapture";
import { FILE_ACCEPT, PDF_ACCEPT, PICTURE_ACCEPT } from "~/lib/scan/readStill";
import { pagesSaid } from "~/lib/scan/scanFound";
import { useScan } from "~/lib/scan/useScan";
import { PasteSheet } from "./PasteSheet";
import { ReaderNotice, readerNoticeDue } from "./ReaderNotice";
import { useCanScan } from "./ScanButton";
import { BAND_LINE, ScanDialog } from "./ScanDialog";
import { ScanOutline } from "./ScanOutline";
import type { NotOnPhoneWhy } from "~/components/ui";
import type { GuideKind } from "./ScanStartGuide";
import { ScanStartGuide } from "./ScanStartGuide";
import { DoubtMark } from "./ScannedMark";

/** The ways in stand in one row at 360 px, with less at their sides: a second row would hide the last fields. */
const WAY = "px-3";
/** The three ends of a scan after another stay on one row at 320 px too. */
const END = `${WAY} max-[22rem]:px-2.5`;
/** So do a photo, a file and the paste icon, the photo's without its own icon there. */
const WAY_OF_THREE = `${WAY} max-[22rem]:px-2`;
const PHOTO_OF_THREE = `${WAY_OF_THREE} max-[22rem]:[&_svg]:hidden`;
/**
 * The fewest pixels a still from the running camera may hold to stand in for the phone's own camera. Measured
 * on a phone (2026-12-25, 11 taps): the live scanner's still is 10.0 megapixels, a third of a second after the
 * tap, where the phone's camera gives 12. A page's small print is read in bands from either. Under 9, a still is
 * some smaller camera's, and the phone's own opens.
 */
export const STILL_PIXELS = 9_000_000;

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
  /** The devices this phone reads: each is drawn in turn among the examples. */
  kinds?: readonly DisplayKind[];
};

/**
 * The example drawings' turn where the camera may be shown anything: a device every other one, a bottle and a
 * list between them by turns (app-ux-review's order: cuff, bottle, oximeter, list, thermometer, bottle, scale,
 * list). Only what this phone can scan.
 */
const examplesOf = (devices: readonly DisplayKind[], list: boolean): ExampleKind[] => {
  const between: ExampleKind[] = list ? ["bottle", "list"] : ["bottle"];
  if (!devices.length) return between;
  return devices.flatMap((device, at): ExampleKind[] => [device, between[at % between.length]!]);
};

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
   * What is scanned here mostly comes as a PDF (a lab report): "Choose a PDF" leads, on the camera's screen and on
   * the sheet, and the photo is second. A picture the person has gets a button of its own, for the shared "Photo or
   * PDF" would say PDF twice on one screen. Only where no camera runs (pages alone are read).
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
   * scan it (`ScanStartGuide`), until something is seen or kept. With none, one quiet line says what it is for.
   */
  guide?: readonly GuideKind[];
  /** A kind this phone can't scan, said in the guide where it would be, with why (`ScanStartGuide`). */
  guideLacks?: { kind: GuideKind; why: NotOnPhoneWhy };
  onDone: (found: ScanFound<Kind>) => void;
  onCancel: () => void;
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
 * Text can be pasted in place of any of them ("Paste text"), and where the phone or the browser can't scan
 * that is the whole screen (`PasteSheet`): pasted text or a chosen file is read at once. It reads what was
 * pasted or typed, never the clipboard, and nothing of it is sent or kept.
 *
 * While the camera runs, everything but this screen is hidden (app.css), and the camera shows behind it.
 * `takesWords`: text no reader finds its kind in is handed over too, as words.
 */
export function ScanScreen<Kind extends string>(props: Props<Kind>) {
  const can = useCanScan();
  // Known a moment after it opens: whoever opened it has asked already.
  return can === null ? null : <Screen {...props} canCapture={can} />;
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
}: Props<Kind> & { canCapture: boolean }) {
  const t = useText(scanText);
  // Android's notice is about its reader, which pasted text never meets.
  const [noticeDue, setNoticeDue] = useState(() => canCapture && readerNoticeDue());
  const [pasting, setPasting] = useState(!canCapture);
  /** What was last handed to the readers: the hint under "nothing found" fits it. */
  const [given, setGiven] = useState<ScanGiven>("photo");
  /** The picture last given, which the wait for its words shows. */
  const [inHand, setInHand] = useState<Blob | null>(null);
  /** One was handed on in this sitting: only then is "kept" said of the newest in the list. */
  const [handed, setHanded] = useState(false);
  const scan = useScan({
    readers,
    ready: !noticeDue && !pasting,
    takesWords,
    canCapture,
    loading,
    onDone,
    takesPicture: device?.onPhoto,
    takesPhoto: another?.onPhoto,
    onAnother:
      another &&
      ((found: ScanFound<string>) => {
        setHanded(true);
        // The readers given are this caller's: what they found is of its kinds.
        another.onDone(found as ScanFound<Kind>);
      }),
  });
  const { windowRef, running, live, hasCamera, busy, lines, shown, reading, note, readFile } = scan;
  const file = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const picture = useRef<HTMLInputElement>(null);
  const photoButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const fields = shown?.target.fields.filter((field) => !field.quiet) ?? [];
  /** A file to read, however it came (chosen, dropped, pasted; `live`: the running camera's own still). */
  const take = (one: Blob, how: { live?: boolean; taken?: boolean } = {}) => {
    // Where there is a camera or a photo to go back to; the website's whole screen is the paste step.
    setPasting(!canCapture);
    setExamples(false);
    setGiven(how.taken ? "shot" : givenAs({ file: one }));
    setInHand(one.type.startsWith("image/") ? one : null);
    void readFile(one, how);
  };
  const picked = (input: HTMLInputElement) => {
    const one = input.files?.[0];
    input.value = "";
    if (!one) return;
    take(one, { taken: input === photo.current });
  };
  /**
   * Take a photo: one tap. The running camera's own still is read at once, with no step of the phone's camera
   * to confirm it (the user's "it slows things down"). A page's small print is read from the whole photo, so a
   * still smaller than the phone's camera gives, or none (no camera running, an iPhone before iOS 17, Android),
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
  const shoot = async () => {
    if (inShoot.current) return;
    if (!running || noStill.current) {
      return photo.current?.click();
    }
    setShooting(true);
    setAgain(false);
    const mine = ++turn.current;
    inShoot.current = mine;
    // It always answers: the still, that this one failed or never came ("again"), or that this phone has none.
    const still = await takeStill(scan.kind === "device");
    if (inShoot.current === mine) inShoot.current = 0;
    if (mine !== turn.current) return;
    setShooting(false);
    // The camera went meanwhile: nothing is read, and nothing opens over what came next.
    if (!liveNow.current) return;
    // A still that failed or never came: the live view stays and says so. The phone's own camera never opens
    // by itself (a picker opened long after the tap may be refused, and nothing would show: B-4037).
    if (still === "again") return setAgain(true);
    // No still on this phone at all (an older iOS or app), or one too small for a page: the phone's camera, now
    // and at the next taps, where the tap itself opens it.
    if (!still || still.pixels < STILL_PIXELS) {
      noStill.current = true;
      return photo.current?.click();
    }
    take(still.picture, { live: true, taken: true });
  };
  // With no camera to follow a label, a photo is the way on.
  const photoFirst = !hasCamera;
  // While the camera still reads and hasn't said to stop, a value in doubt is only not settled yet: the "?" means
  // "we looked, and aren't sure", so it comes once the looking is over (the user's "a little too careful").
  // Said that not all is read, or to move back, it reads on: the looking isn't over (B-3903). Told that Done is
  // ready it reads on too, but what stands is what Done hands over now.
  const settling = live && running && !(note.kind === "read" && note.cue && TAP_DONE.includes(note.cue));
  const read = shown && (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-1" data-scan-fields="">
      {fields.map(({ key, unsureShows }) => (
        <ScanFieldRow
          key={key}
          label={shown.words.label(key)}
          value={valueOf(reading, key, shown.words as FieldWords)}
          doubt={reading.doubt?.includes(key)}
          settling={settling}
          unsure={unsureShows && reading.values[unsureShows]}
        />
      ))}
    </ul>
  );
  // A picture on its way to words shows as it does in Jot's list: itself, the spinner, "Reading…" (B-4041).
  const status =
    inHand && busy ? (
      <div role="status" className="border-base-300 rounded-box border">
        <ScanRow lead={<FileLead file={inHand} reading />} name={t("jot.reading")} />
      </div>
    ) : (
      <ScanStatus note={note} words={words} given={given} />
    );
  // Where the camera may see a label or a page (`scan.kind` is told), nothing says which until one is known, and
  // no field shows before there is a label to read them from.
  const sorts = live && scan.kind !== undefined;
  // Until a label is in hand a photo is the way on for everything else, and the one primary; then Done is.
  const photoLeads = sorts && scan.kind !== "label";
  /** Devices' photos wait for their check. */
  const devicesTaken = !!device && device.count > 0;
  // A label the person named by hand, with nothing of one read since, holds nothing: the devices' photos that
  // wait keep their strip, and Done is theirs (B-3927).
  const labelInHand =
    scan.kind === "label" && !(devicesTaken && !Object.values(reading?.values ?? {}).some(Boolean));
  const done = (
    <Button
      variant={photoLeads ? undefined : "primary"}
      // A still on its way belongs to this scan: Done waits for it, so it is never read into the next one.
      disabled={busy || shooting || !(scan.canFinish || devicesTaken)}
      // With no label in hand and no page's rows taken, Done is for the devices' photos that wait.
      onClick={() => (devicesTaken && !labelInHand && !scan.taken ? device.onCheck() : void scan.finish())}
    >
      {t("done")}
    </Button>
  );
  // Where one scan follows another, both ways on wait, greyed in place, until something is read. Done alone
  // is open whenever something waits: it goes back to it.
  // A page's photo is kept already: nothing of it is in hand.
  const has =
    !scan.taken && scan.canFinish && (!live || (note.kind === "read" && (scan.kind ?? "label") === "label"));
  const kindId = useId();
  // The example drawings: one full turn as the camera opens, gone for the sitting at the first photo or once
  // words are in view, so nothing lies over a thing being lined up. Back at the next opening.
  const [examples, setExamples] = useState(true);
  const [example, setExample] = useState<ExampleKind | null>(null);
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
  useEffect(() => {
    if (lined) setExamples(false);
  }, [lined]);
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
        ? t(`kind.example.${example === "bottle" || example === "list" ? example : "device"}`)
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
  const startOver = hasCamera && (
    <Button
      disabled={note.kind === "sorting"}
      onClick={() => {
        // A still on its way is of what was started over from: dropped when it comes.
        turn.current++;
        setShooting(false);
        scan.startOver();
      }}
    >
      {live ? t("startOver") : t("camera")}
    </Button>
  );
  // By the kind's name where the scan sorts what it sees: once a label is read, or the camera stopped.
  const over =
    another && (note.kind === "stopped" || (note.kind === "read" && scan.kind === "label")) && startOver;
  const listed = another?.kept ?? [];
  /** What is kept and still there: a row the x took away stands in the list a while, and counts no more. */
  const kept = listed.filter((one) => !one.gone);
  // Between scans nobody knows what comes: the box is the default one, with what was scanned in it.
  const between = !scan.taken && (sorts ? scan.kind === null : !live && !has);
  const twoEnds = another && (
    <span data-scan-another="" className="flex w-full flex-wrap justify-end gap-2">
      {/* With something kept and nothing in hand there is nothing to cancel: Done is the way out, its place kept. */}
      <Button className={`${END} ${between && kept.length ? "invisible" : ""}`} onClick={onCancel}>
        {t("cancel")}
      </Button>
      <Button
        className={END}
        disabled={busy || shooting || !(has || scan.taken)}
        data-scan-again=""
        onClick={() => void scan.finish(true)}
      >
        {t("another.done")}
      </Button>
      <Button
        className={END}
        variant={photoLeads && !has ? undefined : "primary"}
        disabled={busy || shooting || !(has || kept.length > 0 || devicesTaken)}
        // What is in hand first; then everything kept, the devices' photos among it: the place's one walk.
        onClick={() => (has ? void scan.finish() : another.onAll())}
      >
        {t("done")}
      </Button>
    </span>
  );
  // The PDF's own foot: until a page is read or kept, choosing one is the way on and there is nothing to be done with.
  const pdfLeads = pdfFirst && !has && !scan.taken && !kept.length;
  const choosePdf = (
    <Button
      variant={pdfLeads ? "primary" : undefined}
      icon={FileUp}
      className={pdfLeads ? undefined : WAY}
      disabled={busy || shooting}
      onClick={() => file.current?.click()}
    >
      {t("paste.choosePdf")}
    </Button>
  );
  /** With the PDF first, the other ways in: in words while the PDF has the row under them, else icons beside it. */
  const otherWays = pdfFirst && (
    <>
      {pdfLeads ? (
        <>
          <Button icon={Camera} className={WAY} disabled={busy || shooting} onClick={() => void shoot()}>
            {t("photo")}
          </Button>
          <Button
            icon={Image}
            className={`${WAY} max-[351px]:w-10 max-[351px]:px-0 max-[351px]:[&_svg]:size-6`}
            disabled={busy || shooting}
            onClick={() => picture.current?.click()}
          >
            {/* The narrowest phones have room for its icon alone, named by the same words. */}
            <span className="max-[351px]:sr-only">{t("pickPhoto")}</span>
          </Button>
        </>
      ) : (
        <>
          {choosePdf}
          <Button icon={Camera} label={t("photo")} disabled={busy || shooting} onClick={() => void shoot()} />
          <Button
            icon={Image}
            label={t("pickPhoto")}
            disabled={busy || shooting}
            onClick={() => picture.current?.click()}
          />
        </>
      )}
    </>
  );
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
        {listed.map((one) => keptRow(one, one === kept[0] && scan.next))}
      </ul>
      {/* How to hold the next one is said only where the camera reads: a door for pages alone has no bottle. */}
      {sorts && <p className="text-muted px-2 text-sm">{t("another.how")}</p>}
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

  if (noticeDue)
    return (
      <ScanDialog titleId={titleId} behind data-scan-screen="" onCancel={onCancel}>
        <ReaderNotice titleId={titleId} onStart={() => setNoticeDue(false)} onCancel={onCancel} />
      </ScanDialog>
    );

  if (pasting) {
    // A label's fields show once its words are read: then Done hands them over.
    const sorted = !!shown && scan.canFinish;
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
          foot={
            <>
              {canCapture &&
                (hasCamera ? (
                  <Button
                    disabled={busy}
                    onClick={() => {
                      setPasting(false);
                      scan.startOver();
                    }}
                  >
                    {t("camera")}
                  </Button>
                ) : (
                  <>
                    {photoInput}
                    <Button icon={Camera} disabled={busy || shooting} onClick={() => void shoot()}>
                      {t("photo")}
                    </Button>
                  </>
                ))}
              <Button onClick={onCancel}>{t("cancel")}</Button>
              {sorted && done}
            </>
          }
          onText={(text) => {
            // Where one scan follows another a pasted page is kept as it is read: the screen that says so is the
            // scanner's, not this step.
            if (another) setPasting(false);
            setGiven("pasted");
            setInHand(null);
            void scan.readPasted(text);
          }}
          onFile={(one) => take(one)}
        >
          {sorted && read}
        </PasteSheet>
      </ScanDialog>
    );
  }

  return (
    <ScanDialog titleId={titleId} behind ownFocus data-scan-screen="" onCancel={onCancel}>
      <div className="flex h-full flex-col landscape:flex-row">
        {/* Half the screen, less on a short one so ten read fields fit under it (26.5rem), but enough for a label. */}
        {hasCamera && (
          <div
            ref={windowRef}
            // The picture gives the fold line's row its room, so a short phone's ten fields still fit under it. Where
            // the scan sorts what it sees the outline needs its room first (a true square with air round it, about
            // 17rem of picture): on a short phone the fields scroll under it (app-ux-review, m596).
            className={`relative flex flex-col justify-end ${scan.kind !== undefined ? "h-[clamp(min(17rem,48dvh),100dvh-29.5rem-env(safe-area-inset-bottom),50dvh)]" : another ? "h-[clamp(10rem,100dvh-29.5rem-env(safe-area-inset-bottom),50dvh)]" : "h-[clamp(12.5rem,100dvh-26.5rem-env(safe-area-inset-bottom),50dvh)]"} shrink-0 landscape:h-full landscape:w-1/2 ${running ? "" : "bg-neutral"}`}
          >
            {running && !scan.resting && (
              <ScanOutline
                size={scan.kind === "page" ? "page" : "small"}
                ahead={showsExamples && example === "list"}
              >
                {showsExamples && (
                  <ScanExamples
                    kinds={drawn}
                    onShow={(kind) => {
                      setExample(kind);
                      if (!kind) setExamples(false);
                    }}
                  />
                )}
              </ScanOutline>
            )}
            {/* The boxes stand where the phone says the words are, and never outside the picture: clipped to it. */}
            {running && !scan.asksPhoto && !scan.resting && (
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
            {/* A trial build says which commit it is (VITE_SCAN_BUILD): the store's builds have none. */}
            {import.meta.env.VITE_SCAN_BUILD && (
              <span
                data-scan-build=""
                className="bg-neutral/80 text-neutral-content absolute top-[env(safe-area-inset-top)] right-0 px-2 py-1 text-xs"
              >
                {import.meta.env.VITE_SCAN_BUILD}
              </span>
            )}
            {/* It said to stop, and has: the picture is held and dimmed, and one quiet button reads on. */}
            {scan.resting && <div data-scan-resting="" className="bg-neutral/40 absolute inset-0" />}
            {/* Not over a camera that stopped: the line under the picture says so, and how to hold it helps nobody. */}
            {live && note.kind !== "stopped" && (
              <div className="relative flex w-full flex-col items-center gap-2">
                {scan.resting && (
                  <Button
                    variant="ghost"
                    className="bg-base-100"
                    data-scan-on=""
                    onClick={() => {
                      scan.readOn();
                      photoButton.current?.focus();
                    }}
                  >
                    {t("page.keep")}
                  </Button>
                )}
                {/* Never a dead end: what it takes for the last one is read on the person's word. */}
                {scan.next && !scan.resting && (
                  <Button variant="ghost" className="bg-base-100" data-scan-it="" onClick={scan.scanIt}>
                    {t("another.scanIt")}
                  </Button>
                )}
                <ScanBand
                  how={
                    shooting
                      ? t("still.hold")
                      : again
                        ? t("display.noPhoto")
                        : between && kept[0]
                          ? kept[0].says
                          : scan.next
                            ? t("another.next")
                            : how
                  }
                  // A page is a photo's: nothing the live scan said of a label holds for it. A photo on its
                  // way, or one that didn't come, is said before anything the scan says.
                  cue={
                    (!shooting && !again && scan.kind !== "page" && note.kind === "read" && note.cue) || null
                  }
                  lacks={(note.kind === "read" && note.lacks) || []}
                  label={(key) => shown?.words.label(key) ?? ""}
                />
              </div>
            )}
          </div>
        )}
        <div className="bg-base-100 flex min-h-0 grow flex-col">
          <div className="min-h-0 grow space-y-2 overflow-y-auto px-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
            {/* The switch's row says what the title did, and a short phone's ten fields need its room. */}
            <div className={sorts ? "sr-only" : "flex items-center justify-between gap-2"}>
              <h2 id={titleId} className="text-lg font-semibold">
                {words.title}
              </h2>
              {/* By the list it empties, once there is something to empty; the way back to the camera always. */}
              {another && !sorts && (!live || note.kind === "read" || note.kind === "stopped") && startOver}
            </div>
            {/* Said once as it is known, and again as it changes. */}
            {sorts && (
              <p className="sr-only" aria-live="polite" data-scan-kind-said="">
                {scan.kind && t(`kind.${scan.kind}`)}
              </p>
            )}
            {sorts && picking && (
              // The kinds stand alone on their line, in equal parts; Start over under them, where it always is.
              <div className="space-y-2">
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
                {over && <div className="flex justify-end">{over}</div>}
              </div>
            )}
            {sorts && !picking && (scan.kind || over) && (
              <div className="flex min-h-10 items-center gap-2">
                {scan.kind && (
                  <>
                    <p className="text-lg font-semibold" data-scan-kind={scan.kind}>
                      {t(`kind.${scan.kind}`)}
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
                )}
                {/* A stopped camera says "Start over": the button is here whatever was in hand (m405). Far right. */}
                <span className="ms-auto">{over}</span>
              </div>
            )}
            {!hasCamera && <p data-scan-how="">{words.howStill ?? words.how}</p>}
            {/* One size whatever it holds: nothing under it moves as the kind is found. */}
            <div className={sorts ? "min-h-52 space-y-2" : "space-y-2"}>
              {scan.taken
                ? null
                : sorts && scan.kind !== "label"
                  ? note.kind === "read" || note.kind === "looking"
                    ? null
                    : status
                  : status}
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
                        <ScanStartGuide kinds={guide} lacks={guideLacks} />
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
            </div>
            {/* Where the list still scrolls, a value cut at its foot never looks like an empty one. */}
            <div aria-hidden="true" className="from-base-100 sticky bottom-0 h-3 bg-linear-to-t" />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {inputs}
            {/* The opening screen's kinds run down to the buttons: the fold takes its room when it comes (m295). */}
            {!guides && fold}
            {/* The ways in, together: a photo, a file, pasted text. One row at a phone's width, so a short phone's ten fields fit. */}
            <span data-scan-ways="" className="flex w-full flex-wrap justify-end gap-2">
              {otherWays}
              {!pdfFirst && (!photoFirst || another) && (
                <Button
                  ref={photoButton}
                  icon={Camera}
                  variant={photoLeads ? "primary" : undefined}
                  data-scan-leads={photoLeads ? "" : undefined}
                  className={pastes ? PHOTO_OF_THREE : WAY}
                  disabled={busy || shooting}
                  onClick={() => void shoot()}
                >
                  {t("photo")}
                </Button>
              )}
              {!pdfFirst && (
                <Button
                  icon={FileUp}
                  className={pastes ? WAY_OF_THREE : WAY}
                  disabled={busy}
                  onClick={() => file.current?.click()}
                >
                  {t("file")}
                </Button>
              )}
              {/* Words where there is room for them: beside a photo's and a file's buttons, its icon alone, so the
                  three stay on one row and the control is the same in every scanner that has all three. */}
              {!pastes ? null : !photoFirst || another || pdfFirst ? (
                <Button
                  icon={ClipboardPaste}
                  label={t("paste.open")}
                  disabled={busy}
                  onClick={() => setPasting(true)}
                />
              ) : (
                <Button icon={ClipboardPaste} disabled={busy} onClick={() => setPasting(true)}>
                  {t("paste.open")}
                </Button>
              )}
            </span>
            {(!pdfLeads && twoEnds) || (
              <span className="flex w-full justify-end gap-2">
                {startOver}
                <Button onClick={onCancel}>{t("cancel")}</Button>
                {pdfLeads ? (
                  choosePdf
                ) : photoFirst ? (
                  <Button
                    variant="primary"
                    icon={Camera}
                    disabled={busy || shooting}
                    onClick={() => void shoot()}
                  >
                    {t("photo")}
                  </Button>
                ) : (
                  done
                )}
              </span>
            )}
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
  doubt,
  settling,
}: {
  label: string;
  value?: string;
  unsure?: string;
  doubt?: boolean;
  /** The camera still reads: a value in doubt may yet settle, and is shown quietly, with no "?". */
  settling?: boolean;
}) {
  const t = useText(scanText);
  const ticked = value !== undefined;
  const asked = ticked && !!doubt && !settling;
  const reading = ticked && !!doubt && !!settling;
  const Icon = ticked && !reading ? Check : Circle;
  return (
    <li
      className="flex min-w-0 gap-2 text-sm"
      data-scan-field={asked ? "doubt" : reading ? "reading" : ticked ? "read" : "waiting"}
    >
      {asked ? (
        // The one mark of doubt, in the tick's place: the words after the label say it to a screen reader.
        <DoubtMark compact quiet className="mt-0.5" />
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
  // Turned round and the rest never came: no green, since not all is read, and no warning, since many lack it.
  ready: {
    words: "ready",
    band: "bg-neutral/80 text-neutral-content",
    icon: null,
    weight: "font-semibold",
  },
  // No words in the picture for a while: said as the cue to turn is.
  far: { words: "farther", band: "bg-neutral/80 text-neutral-content", icon: null, weight: "font-semibold" },
} as const;
const CUE_KEYS = ["turn", "check", "enough", "missing", "either", "ready", "far"] as const;
/** The cues that say to tap Done. */
const TAP_DONE: readonly ScanCue[] = ["enough", "check", "either", "ready"];
/** The band names this many of the fields still empty: more would be a list to read, and the fields show below. */
const LACKS_NAMED = 2;

/**
 * The band at the foot of the camera's picture, where the eye is: how to hold what is scanned, or what the scan
 * says of how far it is. All its faces stand on one another with one showing, so it is as tall as the tallest
 * whatever it says. `lacks`: the fields still empty, whose names (`label`) it says to turn for.
 */
function ScanBand({
  how,
  cue,
  lacks,
  label,
}: {
  how: string;
  cue: ScanCue | null;
  lacks: readonly string[];
  label: (key: string) => string;
}) {
  const t = useText(scanText);
  const fields = formatList(lacks.slice(0, LACKS_NAMED).map(label));
  const says = (key: (typeof CUE_KEYS)[number]) =>
    key === "missing" || key === "either" ? t(CUES[key].words, { fields }) : t(CUES[key].words);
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
        {cue && says(cue)}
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
}: {
  note: ScanNote;
  words: Pick<ScanWords, "nothing" | "loading">;
  given: ScanGiven;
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
  if (note.kind === "noReader") return <Message tone="error">{t("paste.noReader")}</Message>;
  if (note.kind === "tooLong") return <Message tone="error">{t("paste.tooLong")}</Message>;
  const hint =
    given === "photo" || given === "shot"
      ? ` ${t("photoHint")}`
      : given === "pasted"
        ? ` ${t("paste.hint")}`
        : "";
  if (note.kind === "unreadable") return <Message tone="error">{t("unreadable")}</Message>;
  if (note.kind === "noWords" && given === "shot") return <Message tone="error">{t("noWordsPhoto")}</Message>;
  if (note.kind === "noWords")
    return (
      <Message tone="error">
        {t("noWords")}
        {given === "photo" ? hint : ""}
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
        {t("read", { count: note.count })}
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
