import type { Reading, ScanTarget } from "@caretook/data/domain";
import type { ScanNote } from "~/lib/scan/useScan";

import { profilePages, scan as scanText } from "@caretook/data/i18n";
import { Check, Circle, CircleQuestionMark, FileUp } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { openPhoneSettings } from "~/lib/native/textCapture";
import { useScan } from "~/lib/scan/useScan";
import { ReaderNotice, readerNoticeDue } from "./ReaderNotice";

/** What a file input takes: what `prepareFile` can read. */
const FILE_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,application/pdf";

/** The words a target's caller gives its scan. */
export type ScanWords<Key extends string> = {
  title: string;
  /** One line: how to hold what is scanned. */
  how: string;
  /** A field's label. Quiet fields show nowhere. */
  label: (key: Key) => string;
  /** How a value is said, when not as read. */
  value?: (key: Key, value: string) => string;
};

/**
 * Scans what is printed for `target`, the whole screen: the camera on the top
 * half with a box over each line it reads, the target's fields below, ticking.
 * A photo or a PDF works in the camera's place. Done, at any moment, hands over
 * the draft of what was read; nothing is saved here. It knows no form: a new
 * target needs only its fields and `words`.
 *
 * A native dialog, so it opens over a sheet. While the camera runs, everything
 * but this screen is hidden (app.css), and the camera shows behind it.
 */
export function ScanScreen<Key extends string, Draft>({
  target,
  words,
  onDone,
  onCancel,
}: {
  target: ScanTarget<Key, Draft>;
  words: ScanWords<Key>;
  onDone: (draft: Draft) => void;
  onCancel: () => void;
}) {
  const t = useText(scanText);
  const [noticeDue, setNoticeDue] = useState(readerNoticeDue);
  const { windowRef, running, live, busy, lines, reading, note, readFile, finish, startOver } = useScan({
    target,
    ready: !noticeDue,
    onDone,
  });
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const titleId = useId();
  useEffect(() => {
    const own = dialog.current;
    own?.showModal();
    return () => own?.close();
  }, []);
  const shown = target.fields.filter((field) => !field.quiet);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      data-scan-screen=""
      data-sheet-aside=""
      className="text-base-content fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 backdrop:bg-transparent"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onKeyDown={(e) => e.key === "Escape" && e.stopPropagation()}
    >
      {noticeDue ? (
        <ReaderNotice titleId={titleId} onStart={() => setNoticeDue(false)} onCancel={onCancel} />
      ) : (
        <div className="flex h-full flex-col landscape:flex-row">
          {/* Half the screen, less on a short one so ten read fields fit under it (26.5rem), but enough for a label. */}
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
          <div className="bg-base-100 flex min-h-0 grow flex-col">
            <div className="min-h-0 grow space-y-2 overflow-y-auto px-4 pt-2">
              <h2 id={titleId} className="text-lg font-semibold">
                {words.title}
              </h2>
              <ScanStatus note={note} />
              <ul className="grid grid-cols-2 gap-x-4 gap-y-1" data-scan-fields="">
                {shown.map(({ key, unsureShows }) => (
                  <ScanFieldRow
                    key={key}
                    label={words.label(key)}
                    value={valueOf(reading, key, words)}
                    doubt={reading.doubt?.includes(key)}
                    unsure={unsureShows && reading.values[unsureShows]}
                  />
                ))}
              </ul>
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
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  e.target.value = "";
                  if (picked) void readFile(picked);
                }}
              />
              {/* The ways in, on a row of their own: one row at a phone's width, so a short phone's ten fields fit. */}
              <span data-scan-ways="" className="flex w-full flex-wrap justify-end gap-2">
                <Button icon={FileUp} disabled={busy} onClick={() => file.current?.click()}>
                  {t("file")}
                </Button>
              </span>
              <span className="flex w-full justify-end gap-2">
                <Button disabled={note.kind === "sorting"} onClick={startOver}>
                  {live ? t("startOver") : t("camera")}
                </Button>
                <Button onClick={onCancel}>{t("cancel")}</Button>
                <Button variant="primary" disabled={busy} onClick={() => void finish()}>
                  {t("done")}
                </Button>
              </span>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}

const valueOf = <Key extends string>(reading: Reading<Key>, key: Key, words: ScanWords<Key>) => {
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

/** How the scan is doing, said as it changes; what went wrong, with a way on. */
function ScanStatus({ note }: { note: ScanNote }) {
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
