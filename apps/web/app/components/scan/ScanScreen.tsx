import type { Reading, ScanCue } from "@caretook/data/domain";
import type { FieldWords, ScanFound, ScreenReader } from "~/lib/scan/scanFound";
import type { ScanNote } from "~/lib/scan/useScan";

import { profilePages, scan as scanText } from "@caretook/data/i18n";
import {
  Camera,
  Check,
  Circle,
  CircleQuestionMark,
  ClipboardPaste,
  FileText,
  FileUp,
  PillBottle,
  Rows3,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { Button, Chevron, ChoiceGroup, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { openPhoneSettings, takeStill } from "~/lib/native/textCapture";
import { FILE_ACCEPT } from "~/lib/scan/readStill";
import { useScan } from "~/lib/scan/useScan";
import { PasteSheet } from "./PasteSheet";
import { ReaderNotice, readerNoticeDue } from "./ReaderNotice";
import { useCanScan } from "./ScanButton";
import { ScanDialog } from "./ScanDialog";

/** The ways in stand in one row at 360 px, with less at their sides: a second row would hide the last fields. */
const WAY = "px-3";
/**
 * The fewest pixels a still from the running camera may hold to stand in for the phone's own camera. Measured
 * on a phone (2026-12-25, 11 taps): the live scanner's still is 10.0 megapixels, a third of a second after the
 * tap, where the phone's camera gives 12. A page's small print is read in bands from either. Under 9, a still is
 * some smaller camera's, and the phone's own opens.
 */
export const STILL_PIXELS = 9_000_000;
/** How long a tap waits for that still before the phone's camera opens instead: a camera that never answers. */
export const STILL_WAIT_MS = 4000;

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
  /** Opens its check; the way back is the scanner. */
  onOpen: () => void;
};
/**
 * A place that takes one scan after another (Jot). "Done, scan another" hands the scan over (`onDone`) and
 * starts the next with the camera still on; a page's photo is handed over as soon as it is read.
 */
export type ScanAnother<Kind extends string> = {
  /** What it holds, newest first: the scanner's box lists them between scans. */
  kept: readonly ScanKept[];
  onDone: (found: ScanFound<Kind>) => void;
  /** Opens the place's own list of them. */
  onAll: () => void;
  /** Under a page just read from a photo: the place's control for a wrong kind ("Read as"). */
  readAs?: ReactNode;
  /** The photo is taken again: the newest one kept is dropped. */
  onRetake: () => void;
};

/** The words a caller gives its scan. */
export type ScanWords = {
  title: string;
  /** The title of the sheet text is pasted or a file chosen on, named for its place ("Add from a lab report"). */
  sheet: string;
  /** One line: how to hold what is scanned, or what to take a photo of. */
  how: string;
  /** What to say of a photo, a file or pasted text in which no reader found its kind. */
  nothing: string;
  /** What to say while `loading` holds a still unread. */
  loading?: string;
};

type Props<Kind extends string> = {
  readers: readonly ScreenReader<Kind>[];
  words: ScanWords;
  takesWords?: boolean;
  /** Whether pasted text is one of the ways in beside the camera's: not where the place has its own box (Jot). */
  pastes?: boolean;
  /** What the readers read with is still on its way: a still, or pasted text, waits for it, and the screen says so. */
  loading?: boolean;
  /**
   * The place takes one scan after another (Jot): beside Done stands "Done, scan another", which hands the scan
   * over here and starts the next with the camera still on. `waiting`: how many it holds, said on the screen.
   */
  another?: ScanAnother<Kind>;
  onDone: (found: ScanFound<Kind>) => void;
  onCancel: () => void;
};

/**
 * Scans what is printed, the whole screen, for whatever `readers` can read. With a reader of one record (a
 * label) the camera runs on the top half with a box over each line it reads, that reader's fields below,
 * ticking; Done, at any moment, hands over what was read. A whole page (a list) is read from a photo or a PDF
 * only, and handed over as soon as it is read: when the camera sees one, the screen asks for a photo. With no
 * reader of one record there is no camera at all. Nothing is saved here, and it knows no form.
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
  pastes = true,
  loading,
  canCapture,
  another,
  onDone,
  onCancel,
}: Props<Kind> & { canCapture: boolean }) {
  const t = useText(scanText);
  // Android's notice is about its reader, which pasted text never meets.
  const [noticeDue, setNoticeDue] = useState(() => canCapture && readerNoticeDue());
  const [pasting, setPasting] = useState(!canCapture);
  /** One was handed on in this sitting: only then is "kept" said of the newest in the list. */
  const [handed, setHanded] = useState(false);
  const scan = useScan({
    readers,
    ready: !noticeDue && !pasting,
    takesWords,
    canCapture,
    loading,
    onDone,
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
  const photoButton = useRef<HTMLButtonElement>(null);
  // Whether the still in hand came from the phone's camera: only that one can be taken again, a chosen file can't.
  const [shot, setShot] = useState(false);
  const titleId = useId();
  const fields = shown?.target.fields.filter((field) => !field.quiet) ?? [];
  /** A file to read, however it came (chosen, dropped, pasted). */
  const take = (one: Blob) => {
    // Where there is a camera or a photo to go back to; the website's whole screen is the paste step.
    setPasting(!canCapture);
    void readFile(one);
  };
  const picked = (input: HTMLInputElement) => {
    const one = input.files?.[0];
    input.value = "";
    if (!one) return;
    setShot(input === photo.current);
    take(one);
  };
  /**
   * Take a photo: one tap. The running camera's own still is read at once, with no step of the phone's camera
   * to confirm it (the user's "it slows things down"). A page's small print is read from the whole photo, so a
   * still smaller than the phone's camera gives, or none (no camera running, an iPhone before iOS 17, Android),
   * opens the phone's camera as before, and so does every tap after it.
   */
  const noStill = useRef(false);
  const [shooting, setShooting] = useState(false);
  // A second tap before the screen has drawn the first finds this at once; a still that comes after the screen
  // was left, cancelled or started over (`turn`) is dropped unread.
  const inShoot = useRef(false);
  const turn = useRef(0);
  useEffect(() => () => void turn.current++, []);
  const liveNow = useRef(running);
  useEffect(() => void (liveNow.current = running), [running]);
  const shoot = async () => {
    if (inShoot.current) return;
    if (!running || noStill.current) return photo.current?.click();
    inShoot.current = true;
    setShooting(true);
    const mine = ++turn.current;
    let waited: ReturnType<typeof setTimeout> | undefined;
    const still = await Promise.race([
      takeStill(),
      new Promise<null>((done) => (waited = setTimeout(() => done(null), STILL_WAIT_MS))),
    ]);
    clearTimeout(waited);
    inShoot.current = false;
    if (mine !== turn.current) return;
    setShooting(false);
    // The camera went meanwhile (cancelled, stopped): nothing is read, and nothing opens over what came next.
    if (!liveNow.current) return;
    if (!still || still.pixels < STILL_PIXELS) {
      noStill.current = true;
      return photo.current?.click();
    }
    setShot(true);
    take(still.picture);
  };
  // With no camera to follow a label, a photo is the way on.
  const photoFirst = !hasCamera;
  // While the camera still reads and hasn't said to stop, a value in doubt is only not settled yet: the "?" means
  // "we looked, and aren't sure", so it comes once the looking is over (the user's "a little too careful").
  // Said that not all is read, or to move back, it reads on: the looking isn't over (B-3903).
  const settling =
    live && running && !(note.kind === "read" && (note.cue === "enough" || note.cue === "check"));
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
  const status = <ScanStatus note={note} words={words} pasted={pasting} />;
  const done = (
    <Button variant="primary" disabled={busy || !scan.canFinish} onClick={() => void scan.finish()}>
      {t("done")}
    </Button>
  );
  // Where one scan follows another, both ways on wait, greyed in place, until something is read. Done alone
  // is open whenever something waits: it goes back to it.
  // A page's photo is kept already: nothing of it is in hand.
  const has =
    !scan.taken && scan.canFinish && (!live || (note.kind === "read" && (scan.kind ?? "label") === "label"));
  // Where the camera may see a label or a page (`scan.kind` is told): one switch says which, and the box under
  // it holds what to do until one is known, so no field shows before there is a label to read them from.
  const sorts = live && scan.kind !== undefined;
  const kindId = useId();
  const how = !sorts
    ? words.how
    : t(scan.kind === "page" ? "kind.flat" : scan.kind ? "kind.bottle" : "kind.show");
  const ways = (
    <ul className="bg-base-200 space-y-3 rounded-lg p-3" data-scan-ways-said="">
      {(
        [
          [PillBottle, t("kind.labelTitle"), t("kind.labelHow")],
          [FileText, t("kind.pageTitle"), t("kind.pageHow")],
        ] as const
      ).map(([Icon, title, line]) => (
        <li key={title} className="flex gap-3">
          <Icon aria-hidden="true" className="text-primary mt-0.5 size-6 shrink-0" />
          <span>
            <span className="block font-medium">{title}</span>
            <span className="text-muted block text-sm">{line}</span>
          </span>
        </li>
      ))}
    </ul>
  );
  const steps = (
    <ol className="bg-base-200 space-y-3 rounded-lg p-3" data-scan-steps="">
      {[t("kind.step1"), t("kind.step2"), t("kind.step3")].map((step, at) => (
        <li key={step} className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="bg-primary text-primary-content grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold"
          >
            {at + 1}
          </span>
          {step}
        </li>
      ))}
    </ol>
  );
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
  const kept = another?.kept ?? [];
  // Between scans nobody knows what comes: the box is the default one, with what was scanned in it.
  const between = !scan.taken && (sorts ? scan.kind === null : !live && !has);
  const twoEnds = another && (
    <span data-scan-another="" className="flex w-full justify-end gap-2">
      {/* With something kept and nothing in hand there is nothing to cancel: Done is the way out, its place kept. */}
      <Button className={`${WAY} ${between && kept.length ? "invisible" : ""}`} onClick={onCancel}>
        {t("cancel")}
      </Button>
      <Button
        className={WAY}
        disabled={busy || !(has || scan.taken)}
        data-scan-again=""
        onClick={() => void scan.finish(true)}
      >
        {t("another.done")}
      </Button>
      <Button
        variant="primary"
        disabled={busy || !(has || kept.length > 0)}
        onClick={() => (has ? void scan.finish() : another.onAll())}
      >
        {t("done")}
      </Button>
    </span>
  );
  const keptRow = (one: ScanKept, fresh: boolean) => (
    <li key={one.id}>
      <button
        type="button"
        className={`motion-colors flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-start ${fresh ? "bg-success/10" : ""}`}
        data-scan-kept=""
        onClick={one.onOpen}
      >
        {one.icon}
        {/*
          The name is never cut for its kind. The kind takes what room is left, and with room for under about
          four characters it wraps to a second line this one-line span never shows: no stray mark after the name.
        */}
        <span className="flex h-6 min-w-0 grow flex-wrap content-start items-center gap-x-2 overflow-hidden">
          <span className="max-w-full truncate font-medium">{one.name}</span>
          <span className="text-muted min-w-0 grow basis-[4ch] truncate text-sm" data-scan-kept-under="">
            {one.under}
          </span>
        </span>
        <Chevron open={false} closed="right" />
      </button>
    </li>
  );
  // Three fit beside a short phone's foot; with more, two and the way to the rest.
  const few = kept.length > 3 ? kept.slice(0, 2) : kept;
  const keptList = (
    <div className="bg-base-200 space-y-1 rounded-lg p-2" data-scan-kept-list="">
      <ul className="space-y-1">{few.map((one, at) => keptRow(one, at === 0 && scan.next))}</ul>
      {kept.length > few.length && (
        <button
          type="button"
          className="text-primary min-h-10 px-2 text-sm font-medium"
          data-scan-kept-more=""
          onClick={another?.onAll}
        >
          {t("another.more", { count: kept.length - few.length })}
        </button>
      )}
      {/* How to hold the next one is said only where the camera reads: a door for pages alone has no bottle. */}
      {sorts && <p className="text-muted border-base-300 border-t px-2 pt-2 text-sm">{t("another.how")}</p>}
    </div>
  );
  // Once something is seen the list folds to one line, in a place kept for it so nothing moves.
  const fold = another && (
    <div className="flex min-h-10 w-full items-center">
      {!between && !scan.taken && kept.length > 0 && (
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
        accept={FILE_ACCEPT}
        hidden
        data-scan-file=""
        onChange={(e) => picked(e.target)}
      />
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
              ? { accept: "application/pdf", pdfOnly: true }
              : canCapture
                ? { accept: FILE_ACCEPT, pdfOnly: false }
                : null
          }
          privacy={t(scan.pdfOnly ? "paste.privacyBrowser" : "paste.privacy")}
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
            void scan.readPasted(text);
          }}
          onFile={(one) => {
            setShot(false);
            take(one);
          }}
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
            // The picture gives the fold line's row its room, so a short phone's ten fields still fit under it.
            className={`relative flex ${another ? "h-[clamp(10rem,100dvh-29.5rem-env(safe-area-inset-bottom),50dvh)]" : "h-[clamp(12.5rem,100dvh-26.5rem-env(safe-area-inset-bottom),50dvh)]"} shrink-0 items-end landscape:h-full landscape:w-1/2 ${running ? "" : "bg-neutral"}`}
          >
            {running && !scan.asksPhoto && !scan.resting && !scan.taken && scan.kind !== "page" && (
              <LabelOutline />
            )}
            {running &&
              !scan.asksPhoto &&
              !scan.resting &&
              lines.map(
                ({ box: at, id }, i) =>
                  at && (
                    <span
                      key={id ?? i}
                      aria-hidden="true"
                      data-scan-line=""
                      className="border-primary fixed rounded-sm border-2"
                      style={{ left: at.x, top: at.y, width: at.width, height: at.height }}
                    />
                  ),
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
            {/* One thing said in one place: over the page's question, no word at the foot. */}
            {/* Nor over a camera that stopped: the line under the picture says so, and how to hold it helps nobody. */}
            {live && !scan.asksPhoto && note.kind !== "stopped" && (
              <div className="relative flex w-full flex-col items-center gap-2">
                {scan.resting && (!scan.taken || shot) && (
                  <Button
                    variant="ghost"
                    className="bg-base-100"
                    data-scan-on=""
                    onClick={() => {
                      if (scan.taken) {
                        another?.onRetake();
                        scan.retake();
                      } else scan.readOn();
                      photoButton.current?.focus();
                    }}
                  >
                    {t(scan.taken ? "another.retake" : "page.keep")}
                  </Button>
                )}
                {/* Never a dead end: what it takes for the last one is read on the person's word. */}
                {scan.next && !scan.resting && (
                  <Button variant="ghost" className="bg-base-100" data-scan-it="" onClick={scan.scanIt}>
                    {t("another.scanIt")}
                  </Button>
                )}
                {scan.taken ? (
                  <p
                    data-scan-band=""
                    data-scan-cue="taken"
                    role="status"
                    className={`flex w-full items-center gap-2 px-4 py-2 text-base ${CUES.enough.weight} ${CUES.enough.band}`}
                  >
                    <Check aria-hidden="true" className="size-5 shrink-0" />
                    {t("another.taken")}
                  </p>
                ) : (
                  <ScanBand
                    how={between && kept[0] ? kept[0].says : scan.next ? t("another.next") : how}
                    cue={(note.kind === "read" && note.cue) || null}
                  />
                )}
              </div>
            )}
            {scan.asksPhoto && (
              <PageCard
                onKeep={() => {
                  scan.keepScanning();
                  // The card goes, and the focus with it: to the button that still does what it offered.
                  photoButton.current?.focus();
                }}
              />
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
            {sorts && (
              <div className="flex min-h-10 items-center justify-between gap-2">
                <span id={kindId} className="sr-only">
                  {t("kind.name")}
                </span>
                <ChoiceGroup
                  // As tall as the buttons under it, in their type: the kit's row is a small one.
                  className="[&_.btn]:h-10 [&_.btn]:text-base"
                  name="scan-kind"
                  labelledBy={kindId}
                  options={[
                    { value: "label", label: t("kind.label") },
                    { value: "page", label: t("kind.page") },
                  ]}
                  value={scan.kind ?? null}
                  onChange={scan.choose}
                />
                {/* A stopped camera says "Start over": the button is here whatever was in hand (m405). */}
                {another &&
                  (note.kind === "stopped" || (note.kind === "read" && scan.kind === "label")) &&
                  startOver}
              </div>
            )}
            {!hasCamera && <p>{words.how}</p>}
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
                : sorts && scan.kind === null
                  ? kept.length
                    ? keptList
                    : ways
                  : // With no camera to tell a kind, what was scanned is listed between scans all the same.
                    !sorts && between && kept.length
                    ? keptList
                    : !sorts || scan.kind === "label"
                      ? read
                      : steps}
            </div>
            {/* Where the list still scrolls, a value cut at its foot never looks like an empty one. */}
            <div aria-hidden="true" className="from-base-100 sticky bottom-0 h-3 bg-linear-to-t" />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {inputs}
            {fold}
            {/* The ways in, together: a photo, a file, pasted text. One row at a phone's width, so a short phone's ten fields fit. */}
            <span data-scan-ways="" className="flex w-full flex-wrap justify-end gap-2">
              {(!photoFirst || another) && (
                <Button
                  ref={photoButton}
                  icon={Camera}
                  className={`${WAY} ${!scan.asksPhoto && sorts && scan.kind === "page" ? "border-primary border-2" : ""}`}
                  disabled={busy || shooting}
                  onClick={() => void shoot()}
                >
                  {t("photo")}
                </Button>
              )}
              <Button icon={FileUp} className={WAY} disabled={busy} onClick={() => file.current?.click()}>
                {t("file")}
              </Button>
              {/* Words where there is room for them: beside a photo's and a file's buttons, its icon alone, so the
                  three stay on one row and the control is the same in every scanner that has all three. */}
              {!pastes ? null : !photoFirst || another ? (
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
            {twoEnds ?? (
              <span className="flex w-full justify-end gap-2">
                {startOver}
                <Button onClick={onCancel}>{t("cancel")}</Button>
                {photoFirst ? (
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
  const Icon = asked ? CircleQuestionMark : ticked && !reading ? Check : Circle;
  return (
    <li
      className="flex min-w-0 gap-2 text-sm"
      data-scan-field={asked ? "doubt" : reading ? "reading" : ticked ? "read" : "waiting"}
    >
      <Icon
        aria-hidden="true"
        // Still being read: the waiting circle, dashed (no icon of its own in the app's bundle).
        strokeDasharray={reading ? "3.5 3.5" : undefined}
        className={`mt-0.5 size-4 shrink-0 ${asked ? "text-warning" : reading ? "text-muted" : ticked ? "text-success" : "text-muted"}`}
      />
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

/** The corners of the camera's outline, as the device camera's guide draws them. */
const CORNERS = [
  "top-0 left-0 rounded-tl-2xl border-t-[3px] border-l-[3px]",
  "top-0 right-0 rounded-tr-2xl border-t-[3px] border-r-[3px]",
  "bottom-0 left-0 rounded-bl-2xl border-b-[3px] border-l-[3px]",
  "right-0 bottom-0 rounded-br-2xl border-r-[3px] border-b-[3px]",
];

/**
 * Where to hold a label in the live picture: a small outline, so that filling it means holding the bottle back,
 * where the phone's camera can focus and the whole label shows (the user: "our outline should make that clear.
 * The bottle should be pretty small"). On the user's own scans the label's words stood about a third of the
 * picture's width where the fields came out right, and over half of it where none did. It teaches a distance and
 * cuts nothing: what stands outside it is read all the same. It stays while the scan reads, since people drift
 * close again once a guide goes. Where a scan sorts what it sees (Jot), it is there from the first moment too
 * (the user: "start with the \"bottle\" image as the default"), and goes only once a page is seen. The look is
 * the device camera's guide's: white corners, the outside dimmed.
 */
function LabelOutline() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        data-scan-outline=""
        className="absolute top-[42%] left-1/2 h-1/2 w-2/5 -translate-x-1/2 -translate-y-1/2 rounded-2xl shadow-[0_0_0_100vmax_rgb(0_0_0/0.33)]"
      >
        {CORNERS.map((corner) => (
          <span
            key={corner}
            className={`absolute size-8 border-white drop-shadow-[0_0_2px_rgb(0_0_0/0.6)] ${corner}`}
          />
        ))}
      </div>
    </div>
  );
}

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
  // Stopped with something still to read: nothing is doubted, so no "?" and no amber (app-ux-review, m531).
  missing: {
    words: "notAll",
    band: "bg-neutral/80 text-neutral-content",
    icon: null,
    weight: "font-semibold",
  },
  // No words in the picture for a while: said as the cue to turn is.
  far: { words: "farther", band: "bg-neutral/80 text-neutral-content", icon: null, weight: "font-semibold" },
} as const;
const CUE_KEYS = ["turn", "check", "enough", "missing", "far"] as const;

/**
 * The band at the foot of the camera's picture, where the eye is: how to hold what is scanned, or what the scan
 * says of how far it is. All its faces stand on one another with one showing, so it is as tall as the tallest
 * whatever it says.
 */
function ScanBand({ how, cue }: { how: string; cue: ScanCue | null }) {
  const t = useText(scanText);
  return (
    <div
      data-scan-band=""
      data-scan-cue={cue ?? ""}
      className={`motion-colors relative grid w-full items-center px-4 py-2 ${cue ? CUES[cue].band : "bg-neutral/80 text-neutral-content"}`}
    >
      <p className={`col-start-1 row-start-1 text-sm ${cue ? "invisible" : ""}`}>{how}</p>
      {CUE_KEYS.map((key) => {
        const { words, icon: Icon, weight } = CUES[key];
        return (
          <p
            key={key}
            aria-hidden="true"
            className={`col-start-1 row-start-1 flex items-center gap-2 text-base ${weight} ${key === cue ? "" : "invisible"}`}
          >
            {Icon && <Icon className="size-5 shrink-0" />}
            {t(words)}
          </p>
        );
      })}
      {/* Said once as it comes: a face that only shows itself isn't. */}
      <p className="sr-only" aria-live="polite">
        {cue && t(CUES[cue].words)}
      </p>
    </div>
  );
}

/**
 * Over the camera's picture when it sees a whole page: a photo reads one, the moving camera doesn't. A card of
 * this screen, not a dialog: Cancel and Start over stay in reach. The card itself takes the focus, so it is heard
 * once. It has no Take a photo of its own: the foot's is the one on the screen, and the primary while this is up.
 */
function PageCard({ onKeep }: { onKeep: () => void }) {
  const t = useText(scanText);
  const id = useId();
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => card.current?.focus(), []);
  return (
    <div className="absolute inset-0 grid place-items-center overflow-y-auto p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <div
        ref={card}
        tabIndex={-1}
        role="group"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-line`}
        data-scan-page=""
        className="bg-base-100 rounded-box w-full max-w-xs space-y-2 p-3 text-center shadow-xl outline-none"
      >
        <h3 id={`${id}-title`} className="text-base font-semibold">
          {t("page.title")}
        </h3>
        <p id={`${id}-line`} className="text-muted text-sm">
          {t("page.line")}
        </p>
        {/* The card's one button, and a quiet one: the full inner width and 44 px tall, to be easy to hit. */}
        <Button variant="ghost" className="min-h-11 w-full" onClick={onKeep}>
          {t("page.keep")}
        </Button>
      </div>
    </div>
  );
}

/** How the scan is doing, said as it changes; what went wrong, with a way on. */
/** What a scan says of how far it is, or what went wrong. */
export function ScanStatus({
  note,
  words,
  pasted,
}: {
  note: ScanNote;
  words: Pick<ScanWords, "nothing" | "loading">;
  pasted: boolean;
}) {
  const t = useText(scanText);
  const docs = useText(profilePages);
  if (note.kind === "stopped")
    return (
      <div className="space-y-2">
        <Message tone={note.why === "left" ? "info" : "error"}>{t(STOPPED[note.why])}</Message>
        {note.why === "cameraDenied" && (
          <Button size="sm" onClick={() => void openPhoneSettings()}>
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
  if (note.kind === "noWords" || note.kind === "unreadable")
    return <Message tone="error">{t(note.kind)}</Message>;
  if (note.kind === "nothing")
    return (
      <Message tone="error">
        {words.nothing} {t(pasted ? "paste.hint" : "photoHint")}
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
        ? t("firstPages", { read: note.read, pages: note.pages })
        : note.kind === "loading"
          ? (words.loading ?? t("sorting"))
          : t(note.kind)}
    </p>
  );
}
