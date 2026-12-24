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
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button, ChoiceGroup, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { openPhoneSettings } from "~/lib/native/textCapture";
import { FILE_ACCEPT } from "~/lib/scan/readStill";
import { useScan } from "~/lib/scan/useScan";
import { PasteSheet } from "./PasteSheet";
import { ReaderNotice, readerNoticeDue } from "./ReaderNotice";
import { useCanScan } from "./ScanButton";
import { ScanDialog } from "./ScanDialog";

/** The ways in stand in one row at 360 px, with less at their sides: a second row would hide the last fields. */
const WAY = "px-3";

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
  another?: { waiting: number; onDone: (found: ScanFound<Kind>) => void };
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
  const scan = useScan({
    readers,
    ready: !noticeDue && !pasting,
    takesWords,
    canCapture,
    loading,
    onDone,
    onAnother: another?.onDone,
  });
  const { windowRef, running, live, hasCamera, busy, lines, shown, reading, note, readFile } = scan;
  const file = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const photoButton = useRef<HTMLButtonElement>(null);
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
    if (one) take(one);
  };
  // With no camera to follow a label, a photo is the way on.
  const photoFirst = !hasCamera;
  const read = shown && (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-1" data-scan-fields="">
      {fields.map(({ key, unsureShows }) => (
        <ScanFieldRow
          key={key}
          label={shown.words.label(key)}
          value={valueOf(reading, key, shown.words as FieldWords)}
          doubt={reading.doubt?.includes(key)}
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
  const has =
    scan.taken || (scan.canFinish && (!live || (note.kind === "read" && (scan.kind ?? "label") === "label")));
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
    <Button disabled={note.kind === "sorting"} onClick={scan.startOver}>
      {live ? t("startOver") : t("camera")}
    </Button>
  );
  const twoEnds = another && (
    <span data-scan-another="" className="flex w-full justify-end gap-2">
      <Button className={WAY} onClick={onCancel}>
        {t("cancel")}
      </Button>
      <Button
        className={WAY}
        disabled={busy || !has}
        data-scan-again=""
        onClick={() => void scan.finish(true)}
      >
        {t("another.done")}
      </Button>
      <Button
        variant="primary"
        disabled={busy || !(has || another.waiting > 0)}
        onClick={() => (has ? void scan.finish() : onCancel())}
      >
        {t("done")}
      </Button>
    </span>
  );
  // How many wait where the scans go, as that place counts them: in the picture's corner, or over the title.
  const waiting = !!another?.waiting && (
    <p
      className="bg-base-100 flex w-fit items-center gap-2 rounded-full py-1 ps-1 pe-3 text-sm font-medium shadow"
      data-scan-waiting={another.waiting}
      role="status"
    >
      <span
        aria-hidden="true"
        className="bg-warning text-warning-content grid size-6 place-items-center rounded-full text-xs font-semibold"
      >
        {another.waiting > 9 ? "9+" : another.waiting}
      </span>
      {t("another.waiting", { count: another.waiting })}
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
                    <Button icon={Camera} disabled={busy} onClick={() => photo.current?.click()}>
                      {t("photo")}
                    </Button>
                  </>
                ))}
              <Button onClick={onCancel}>{t("cancel")}</Button>
              {sorted && done}
            </>
          }
          onText={(text) => void scan.readPasted(text)}
          onFile={take}
        >
          {sorted && read}
        </PasteSheet>
      </ScanDialog>
    );
  }

  return (
    <ScanDialog titleId={titleId} behind data-scan-screen="" onCancel={onCancel}>
      <div className="flex h-full flex-col landscape:flex-row">
        {/* Half the screen, less on a short one so ten read fields fit under it (26.5rem), but enough for a label. */}
        {hasCamera && (
          <div
            ref={windowRef}
            className={`relative flex h-[clamp(12.5rem,100dvh-26.5rem-env(safe-area-inset-bottom),50dvh)] shrink-0 items-end landscape:h-full landscape:w-1/2 ${running ? "" : "bg-neutral"}`}
          >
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
            {waiting && (
              <div className="absolute top-[max(0.5rem,env(safe-area-inset-top))] left-2">{waiting}</div>
            )}
            {/* It said to stop, and has: the picture is held and dimmed, and one quiet button reads on. */}
            {scan.resting && <div data-scan-resting="" className="bg-neutral/40 absolute inset-0" />}
            {/* One thing said in one place: over the page's question, no word at the foot. */}
            {live && !scan.asksPhoto && (
              <div className="relative flex w-full flex-col items-center gap-2">
                {scan.resting && (
                  <Button
                    variant="ghost"
                    className="bg-base-100"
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
                  how={scan.next ? t("another.next") : how}
                  cue={(note.kind === "read" && note.cue) || null}
                />
              </div>
            )}
            {scan.asksPhoto && (
              <PageCard
                onPhoto={() => photo.current?.click()}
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
              {another && !sorts && (!live || note.kind === "read") && startOver}
            </div>
            {sorts && (
              <div className="flex min-h-10 items-center justify-between gap-2">
                <span id={kindId} className="sr-only">
                  {t("kind.name")}
                </span>
                <ChoiceGroup
                  name="scan-kind"
                  labelledBy={kindId}
                  options={[
                    { value: "label", label: t("kind.label") },
                    { value: "page", label: t("kind.page") },
                  ]}
                  value={scan.kind ?? null}
                  onChange={scan.choose}
                />
                {another && note.kind === "read" && scan.kind === "label" && startOver}
              </div>
            )}
            {!hasCamera && waiting}
            {!hasCamera && <p>{words.how}</p>}
            {/* One size whatever it holds: nothing under it moves as the kind is found. */}
            <div className={sorts ? "min-h-52 space-y-2" : "space-y-2"}>
              {scan.taken ? (
                <p data-scan-taken="">{t("another.taken")}</p>
              ) : sorts && scan.kind !== "label" ? (
                note.kind === "read" || note.kind === "looking" ? null : (
                  status
                )
              ) : (
                status
              )}
              {scan.taken
                ? null
                : !sorts || scan.kind === "label"
                  ? read
                  : scan.kind === "page"
                    ? steps
                    : ways}
            </div>
            {/* Where the list still scrolls, a value cut at its foot never looks like an empty one. */}
            <div aria-hidden="true" className="from-base-100 sticky bottom-0 h-3 bg-linear-to-t" />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {inputs}
            {/* The ways in, together: a photo, a file, pasted text. One row at a phone's width, so a short phone's ten fields fit. */}
            <span data-scan-ways="" className="flex w-full flex-wrap justify-end gap-2">
              {!photoFirst && (
                <Button
                  ref={photoButton}
                  icon={Camera}
                  className={`${WAY} ${sorts && scan.kind === "page" ? "border-primary border-2" : ""}`}
                  disabled={busy}
                  onClick={() => photo.current?.click()}
                >
                  {t("photo")}
                </Button>
              )}
              <Button icon={FileUp} className={WAY} disabled={busy} onClick={() => file.current?.click()}>
                {t("file")}
              </Button>
              {/* Words where there is room for them: beside the camera's two buttons, its icon alone. */}
              {!pastes ? null : hasCamera ? (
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
                    disabled={busy}
                    onClick={() => photo.current?.click()}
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
}: {
  label: string;
  value?: string;
  unsure?: string;
  doubt?: boolean;
}) {
  const t = useText(scanText);
  const ticked = value !== undefined;
  const asked = ticked && !!doubt;
  const Icon = asked ? CircleQuestionMark : ticked ? Check : Circle;
  return (
    <li
      className="flex min-w-0 gap-2 text-sm"
      data-scan-field={asked ? "doubt" : ticked ? "read" : "waiting"}
    >
      <Icon
        aria-hidden="true"
        className={`mt-0.5 size-4 shrink-0 ${asked ? "text-warning" : ticked ? "text-success" : "text-muted"}`}
      />
      <span className="min-w-0">
        <span className={ticked ? "font-medium" : "text-muted"}>{label}</span>
        <span className="sr-only">: {t(asked ? "inDoubt" : ticked ? "isRead" : "notReadYet")}</span>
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
} as const;
const CUE_KEYS = ["turn", "check", "enough"] as const;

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
 * this screen, not a dialog: Cancel and Start over stay in reach. It takes the focus, so it is heard once.
 */
function PageCard({ onPhoto, onKeep }: { onPhoto: () => void; onKeep: () => void }) {
  const t = useText(scanText);
  const id = useId();
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => go.current?.focus(), []);
  return (
    <div className="absolute inset-0 grid place-items-center overflow-y-auto p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <div
        role="group"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-line`}
        data-scan-page=""
        className="bg-base-100 rounded-box w-full max-w-xs space-y-2 p-3 text-center shadow-xl"
      >
        <h3 id={`${id}-title`} className="text-base font-semibold">
          {t("page.title")}
        </h3>
        <p id={`${id}-line`} className="text-muted text-sm">
          {t("page.line")}
        </p>
        <Button ref={go} variant="primary" icon={Camera} className="w-full" onClick={onPhoto}>
          {t("photo")}
        </Button>
        <Button variant="ghost" className="w-full" onClick={onKeep}>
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
