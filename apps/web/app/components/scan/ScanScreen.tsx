import type { Reading } from "@caretook/data/domain";
import type { FieldWords, ScanFound, ScreenReader } from "~/lib/scan/scanFound";
import type { ScanNote } from "~/lib/scan/useScan";

import { profilePages, scan as scanText } from "@caretook/data/i18n";
import { Camera, Check, Circle, ClipboardPaste, FileUp } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button, Field, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { openPhoneSettings } from "~/lib/native/textCapture";
import { useScan } from "~/lib/scan/useScan";
import { ReaderNotice, readerNoticeDue } from "./ReaderNotice";
import { useCanScan } from "./ScanButton";
import { ScanDialog } from "./ScanDialog";

/** What a file input takes: what `prepareFile` can read. */
const FILE_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,application/pdf";

/** The words a caller gives its scan. */
export type ScanWords = {
  title: string;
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
  /** What the readers read with is still on its way: a still, or pasted text, waits for it, and the screen says so. */
  loading?: boolean;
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
 * that is the whole screen: a box to paste into and "Sort it". It reads what is in the box, never the
 * clipboard, and nothing of it is sent or kept.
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
  loading,
  canCapture,
  onDone,
  onCancel,
}: Props<Kind> & { canCapture: boolean }) {
  const t = useText(scanText);
  // Android's notice is about its reader, which pasted text never meets.
  const [noticeDue, setNoticeDue] = useState(() => canCapture && readerNoticeDue());
  const [pasting, setPasting] = useState(!canCapture);
  const [pasted, setPasted] = useState(false);
  const scan = useScan({
    readers,
    ready: !noticeDue && !pasting,
    takesWords,
    canCapture,
    loading,
    onDone,
  });
  const { windowRef, running, live, hasCamera, busy, lines, shown, reading, note, readFile } = scan;
  const file = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const fields = shown?.target.fields.filter((field) => !field.quiet) ?? [];
  const picked = (input: HTMLInputElement) => {
    const one = input.files?.[0];
    input.value = "";
    if (!one) return;
    // Where there is a camera or a photo to go back to; the website's whole screen is the paste view.
    setPasting(!canCapture);
    void readFile(one);
  };
  // A page is read from a photo: then that is the way on, and Done has nothing to hand over.
  const photoFirst = !hasCamera || note.kind === "page";
  const read = shown && (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-1" data-scan-fields="">
      {fields.map(({ key, unsureShows }) => (
        <ScanFieldRow
          key={key}
          label={shown.words.label(key)}
          value={valueOf(reading, key, shown.words as FieldWords)}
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
  /** The file buttons' inputs, and the phone's own camera for a still of a whole page; on the website, a PDF's. */
  const inputs = scan.pdfOnly ? (
    <input
      ref={file}
      type="file"
      accept="application/pdf"
      hidden
      data-scan-file=""
      onChange={(e) => picked(e.target)}
    />
  ) : (
    canCapture && (
      <>
        <input
          ref={file}
          type="file"
          accept={FILE_ACCEPT}
          hidden
          data-scan-file=""
          onChange={(e) => picked(e.target)}
        />
        <input
          ref={photo}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          data-scan-photo=""
          onChange={(e) => picked(e.target)}
        />
      </>
    )
  );

  if (noticeDue)
    return (
      <ScanDialog titleId={titleId} behind data-scan-screen="" onCancel={onCancel}>
        <ReaderNotice titleId={titleId} onStart={() => setNoticeDue(false)} onCancel={onCancel} />
      </ScanDialog>
    );

  if (pasting) {
    const sort = () => {
      const text = box.current?.value ?? "";
      if (text.trim()) void scan.readPasted(text);
    };
    // A label's fields show once its words are sorted: then Done hands them over, and Sort it reads the box again.
    const sorted = !!shown && scan.canFinish;
    return (
      <ScanDialog titleId={titleId} data-scan-screen="paste" onCancel={onCancel}>
        <div className="mx-auto flex h-full max-w-2xl flex-col">
          <div className="min-h-0 grow space-y-2 overflow-y-auto px-4 pt-[max(1rem,env(safe-area-inset-top))]">
            <h2 id={titleId} className="text-lg font-semibold">
              {canCapture ? words.title : t(scan.pdfOnly ? "paste.titlePdf" : "paste.title")}
            </h2>
            <p>{t(scan.pdfOnly ? "paste.howPdf" : "paste.how")}</p>
            <Field label={t("paste.label")} kind="textarea">
              {(control) => (
                <textarea
                  {...control}
                  ref={box}
                  rows={8}
                  // The box is the screen: it takes the height down to the buttons, until a label's fields need it.
                  className={`${control.className ?? ""} ${sorted ? "" : "h-[max(11rem,calc(100dvh-24rem))]"}`}
                  autoComplete="off"
                  spellCheck={false}
                  data-scan-paste=""
                  onInput={(e) => setPasted(!!e.currentTarget.value.trim())}
                />
              )}
            </Field>
            {status}
            {sorted && read}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {inputs}
            {scan.pdfOnly && (
              <Button icon={FileUp} disabled={busy} onClick={() => file.current?.click()}>
                {t("paste.pdf")}
              </Button>
            )}
            {canCapture && (
              <>
                <Button icon={FileUp} disabled={busy} onClick={() => file.current?.click()}>
                  {t("file")}
                </Button>
                {hasCamera ? (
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
                  <Button icon={Camera} disabled={busy} onClick={() => photo.current?.click()}>
                    {t("photo")}
                  </Button>
                )}
              </>
            )}
            <span className="flex w-full justify-end gap-2">
              <Button onClick={onCancel}>{t("cancel")}</Button>
              <Button
                variant={sorted ? undefined : "primary"}
                disabled={busy || !pasted}
                data-scan-sort=""
                onClick={sort}
              >
                {t("paste.sort")}
              </Button>
              {sorted && done}
            </span>
          </div>
        </div>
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
            {live && (
              <p className="bg-neutral/80 text-neutral-content relative w-full px-4 py-2 text-sm">
                {words.how}
              </p>
            )}
          </div>
        )}
        <div className="bg-base-100 flex min-h-0 grow flex-col">
          <div className="min-h-0 grow space-y-2 overflow-y-auto px-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <h2 id={titleId} className="text-lg font-semibold">
              {words.title}
            </h2>
            {!hasCamera && <p>{words.how}</p>}
            {status}
            {read}
            {/* Where the list still scrolls, a value cut at its foot never looks like an empty one. */}
            <div aria-hidden="true" className="from-base-100 sticky bottom-0 h-3 bg-linear-to-t" />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {inputs}
            {/* The ways in, together: a photo, a file, pasted text. One row at a phone's width, so a short phone's ten fields fit. */}
            <span data-scan-ways="" className="flex w-full flex-wrap justify-end gap-2">
              {!photoFirst && (
                <Button icon={Camera} disabled={busy} onClick={() => photo.current?.click()}>
                  {t("photo")}
                </Button>
              )}
              <Button icon={FileUp} disabled={busy} onClick={() => file.current?.click()}>
                {t("file")}
              </Button>
              {/* Words where there is room for them: beside the camera's two buttons, its icon alone. */}
              {hasCamera ? (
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
            <span className="flex w-full justify-end gap-2">
              {hasCamera && (
                <Button disabled={note.kind === "sorting"} onClick={scan.startOver}>
                  {live ? t("startOver") : t("camera")}
                </Button>
              )}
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

/** One field: ticked with its value, or waiting. What was read but isn't sure shows without a tick. */
function ScanFieldRow({ label, value, unsure }: { label: string; value?: string; unsure?: string }) {
  const t = useText(scanText);
  const ticked = value !== undefined;
  const Icon = ticked ? Check : Circle;
  return (
    <li className="flex min-w-0 gap-2 text-sm" data-scan-field={ticked ? "read" : "waiting"}>
      <Icon
        aria-hidden="true"
        className={`mt-0.5 size-4 shrink-0 ${ticked ? "text-success" : "text-muted"}`}
      />
      <span className="min-w-0">
        <span className={ticked ? "font-medium" : "text-muted"}>{label}</span>
        <span className="sr-only">: {t(ticked ? "isRead" : "notReadYet")}</span>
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

/** How the scan is doing, said as it changes; what went wrong, with a way on. */
function ScanStatus({ note, words, pasted }: { note: ScanNote; words: ScanWords; pasted: boolean }) {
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
  if (note.kind === "page") return <Message tone="info">{t("page")}</Message>;
  if (note.kind === "waiting") return null;
  if (note.kind === "read")
    return (
      <p className="text-muted text-sm">
        <span role="status">{t("read", { count: note.count })}</span>
        {/* Said once as it comes, apart from the count, which changes with every field. */}
        <span aria-live="polite" data-scan-cue={note.cue ?? ""} className="text-base-content font-medium">
          {note.cue && " · "}
          {/* The tick the field rows have: enough is the same green. */}
          {note.cue === "enough" && (
            <Check aria-hidden="true" className="text-success mr-1 inline size-4 align-text-bottom" />
          )}
          {note.cue && t(note.cue === "turn" ? "turnMore" : "enough")}
        </span>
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
