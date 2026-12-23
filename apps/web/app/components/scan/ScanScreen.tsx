import type { Reading } from "@caretook/data/domain";
import type { FieldWords, ScanFound, ScreenReader } from "~/lib/scan/scanFound";
import type { ScanNote } from "~/lib/scan/useScan";

import { profilePages, scan as scanText } from "@caretook/data/i18n";
import { Camera, Check, Circle, FileUp } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { openPhoneSettings } from "~/lib/native/textCapture";
import { useScan } from "~/lib/scan/useScan";
import { ReaderNotice, readerNoticeDue } from "./ReaderNotice";
import { ScanDialog } from "./ScanDialog";

/** What a file input takes: what `prepareFile` can read. */
const FILE_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,application/pdf";

/** The words a caller gives its scan. */
export type ScanWords = {
  title: string;
  /** One line: how to hold what is scanned, or what to take a photo of. */
  how: string;
  /** What to say of a photo or a file in which no reader found its kind. */
  nothing: string;
};

/**
 * Scans what is printed, the whole screen, for whatever `readers` can read. With a reader of one record (a
 * label) the camera runs on the top half with a box over each line it reads, that reader's fields below,
 * ticking; Done, at any moment, hands over what was read. A whole page (a list) is read from a photo or a PDF
 * only, and handed over as soon as it is read: when the camera sees one, the screen asks for a photo. With no
 * reader of one record there is no camera at all. Nothing is saved here, and it knows no form.
 *
 * While the camera runs, everything but this screen is hidden (app.css), and the camera shows behind it.
 * `takesWords`: text no reader finds its kind in is handed over too, as words.
 */
export function ScanScreen<Kind extends string>({
  readers,
  words,
  takesWords,
  onDone,
  onCancel,
}: {
  readers: readonly ScreenReader<Kind>[];
  words: ScanWords;
  takesWords?: boolean;
  onDone: (found: ScanFound<Kind>) => void;
  onCancel: () => void;
}) {
  const t = useText(scanText);
  const [noticeDue, setNoticeDue] = useState(readerNoticeDue);
  const scan = useScan({ readers, ready: !noticeDue, takesWords, onDone });
  const { windowRef, running, live, hasCamera, busy, lines, shown, reading, note, readFile } = scan;
  const file = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const fields = shown?.target.fields.filter((field) => !field.quiet) ?? [];
  const picked = (input: HTMLInputElement) => {
    const one = input.files?.[0];
    input.value = "";
    if (one) void readFile(one);
  };
  // A page is read from a photo: then that is the way on, and Done has nothing to hand over.
  const photoFirst = !hasCamera || note.kind === "page";

  return (
    <ScanDialog titleId={titleId} behind data-scan-screen="" onCancel={onCancel}>
      {noticeDue ? (
        <ReaderNotice titleId={titleId} onStart={() => setNoticeDue(false)} onCancel={onCancel} />
      ) : (
        <div className="flex h-full flex-col landscape:flex-row">
          {/* Half the screen, less on a short one so ten read fields fit under it (26.5rem), but enough for a label. */}
          {hasCamera && (
            <div
              ref={windowRef}
              className={`relative flex h-[clamp(12.5rem,100dvh-26.5rem-env(safe-area-inset-bottom),50dvh)] shrink-0 items-end landscape:h-full landscape:w-1/2 ${running ? "" : "bg-neutral"}`}
            >
              {running &&
                lines.map(
                  ({ box, id }, i) =>
                    box && (
                      <span
                        key={id ?? i}
                        aria-hidden="true"
                        data-scan-line=""
                        className="border-primary fixed rounded-sm border-2"
                        style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
                      />
                    ),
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
              <ScanStatus note={note} nothing={words.nothing} />
              {shown && (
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
              )}
              {/* Where the list still scrolls, a value cut at its foot never looks like an empty one. */}
              <div aria-hidden="true" className="from-base-100 sticky bottom-0 h-3 bg-linear-to-t" />
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <input
                ref={file}
                type="file"
                accept={FILE_ACCEPT}
                hidden
                data-scan-file=""
                onChange={(e) => picked(e.target)}
              />
              {/* The phone's own camera, for a still of a whole page. */}
              <input
                ref={photo}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                data-scan-photo=""
                onChange={(e) => picked(e.target)}
              />
              {!photoFirst && (
                <Button
                  icon={Camera}
                  label={t("photo")}
                  disabled={busy}
                  onClick={() => photo.current?.click()}
                />
              )}
              <Button icon={FileUp} disabled={busy} onClick={() => file.current?.click()}>
                {t("file")}
              </Button>
              {hasCamera && (
                <Button disabled={note.kind === "sorting"} onClick={scan.startOver}>
                  {live ? t("startOver") : t("camera")}
                </Button>
              )}
              <span className="flex w-full justify-end gap-2">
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
                  <Button
                    variant="primary"
                    disabled={busy || !scan.canFinish}
                    onClick={() => void scan.finish()}
                  >
                    {t("done")}
                  </Button>
                )}
              </span>
            </div>
          </div>
        </div>
      )}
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
function ScanStatus({ note, nothing }: { note: ScanNote; nothing: string }) {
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
  if (note.kind === "noWords" || note.kind === "unreadable")
    return <Message tone="error">{t(note.kind)}</Message>;
  if (note.kind === "nothing") return <Message tone="error">{nothing}</Message>;
  if (note.kind === "page") return <Message tone="info">{t("page")}</Message>;
  if (note.kind === "waiting") return null;
  return (
    <p role="status" className="text-muted text-sm">
      {note.kind === "pages"
        ? t("firstPages", { read: note.read, pages: note.pages })
        : note.kind === "read"
          ? t("read", { count: note.count })
          : t(note.kind)}
    </p>
  );
}
