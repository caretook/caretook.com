import type { ReactNode } from "react";

import { scan as scanText } from "@caretook/data/i18n";
import { ClipboardPaste, FileUp } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button, Field } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { pasteRow } from "~/lib/scan/scanRow";
import { ScanFoot } from "./ScanFoot";

/**
 * Which files the sheet takes: a PDF alone (the website), a photo or a PDF (a phone that scans), or none.
 * `pdfFirst`: what the place takes mostly comes as a PDF, so the area's words and icon lead with it.
 */
export type PasteFiles = { accept: string; pdfOnly: boolean; pdfFirst?: boolean } | null;

/**
 * The one step for text that isn't scanned by the camera, in every place a scan is, a modal's content (the
 * size of what it holds, never the whole screen): paste it, drop a file or
 * choose one, and the reading starts by itself. A paste anywhere on the sheet is read at once, with no button
 * after it; the one-line box is there for a phone, whose Paste needs a field to press on. Only text typed or
 * mended by hand needs "Read it", and the box grows for it. Nothing here reads the clipboard: the words are
 * what the person pasted or typed. It knows no reader: `onText` and `onFile` hand on what it was given.
 */
export function PasteSheet({
  titleId,
  title,
  files,
  privacy,
  busy,
  status,
  children,
  other,
  onCancel,
  onDone,
  onText,
  onFile,
}: {
  titleId: string;
  /** Named for its place ("Add from a lab report"). */
  title: string;
  files: PasteFiles;
  /** The line that says where the words go, word for word as its place has it. */
  privacy: string;
  /** A reading is under way: nothing more is taken until it ends. */
  busy: boolean;
  /** How the reading is doing, and what went wrong: said in the area, where the eye is. Null at rest. */
  status: ReactNode;
  /** What was read and still shows here (a label's fields). */
  children?: ReactNode;
  /** Another way in, in the area (the camera): the row under it is the sheet's own (`pasteRow`). */
  other?: ReactNode;
  onCancel: () => void;
  /** With it, a record was read and shows: Done hands it over. */
  onDone?: () => void;
  onText: (text: string) => void;
  onFile: (file: File) => void;
}) {
  const t = useText(scanText);
  const heading = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const input = useRef<HTMLInputElement>(null);
  /** The box holds words: it has grown, and "Read it" is there. */
  const [typed, setTyped] = useState(false);
  const [over, setOver] = useState(false);
  // A finger drops nothing: only where there is a mouse does the area ask for a drop.
  const [touch] = useState(() => window.matchMedia("(pointer: coarse)").matches);

  // The title takes the focus as the sheet opens, never the box: a phone's keyboard stays down.
  useEffect(() => {
    const frame = requestAnimationFrame(() => heading.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  const pasted = useEffectEvent((e: ClipboardEvent) => {
    if (busy) return;
    // Words pasted among words being mended by hand go where the cursor is, and are read on "Read it".
    if (e.target === box.current && box.current?.value.trim()) return;
    const file = e.clipboardData?.files[0];
    const text = e.clipboardData?.getData("text/plain") ?? "";
    if (!text.trim() && !(file && files)) return;
    e.preventDefault();
    if (!text.trim() && file) return onFile(file);
    // What was read stays in the box, to mend and read again when nothing was found in it.
    if (box.current) box.current.value = text;
    setTyped(true);
    onText(text);
  });
  useEffect(() => {
    document.addEventListener("paste", pasted);
    return () => document.removeEventListener("paste", pasted);
  }, []);

  const read = () => {
    const text = box.current?.value ?? "";
    if (text.trim()) onText(text);
  };
  const picked = (field: HTMLInputElement) => {
    const one = field.files?.[0];
    field.value = "";
    if (one) onFile(one);
  };
  const drops = !!files && !busy;
  const AreaIcon = files?.pdfFirst ? FileUp : ClipboardPaste;

  return (
    <div className="space-y-3 p-4 sm:p-6" data-scan-sheet="">
      <div className="space-y-3">
        <h2 ref={heading} id={titleId} tabIndex={-1} className="text-lg font-semibold outline-none">
          {title}
        </h2>
        <div
          className={`rounded-box flex flex-col items-center gap-3 border-2 border-dashed px-4 py-6 text-center ${
            over ? "border-primary bg-base-200" : "border-base-300"
          }`}
          data-scan-drop={over ? "over" : ""}
          onDragOver={(e) => {
            if (!drops) return;
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            if (!drops) return;
            e.preventDefault();
            setOver(false);
            const one = e.dataTransfer.files[0];
            if (one) onFile(one);
          }}
        >
          <AreaIcon aria-hidden="true" className="text-primary size-6" />
          <p className="font-medium">
            {t(
              !files
                ? "paste.only"
                : !files.pdfOnly
                  ? "paste.orFile"
                  : files.pdfFirst
                    ? touch
                      ? "paste.pdfFirst"
                      : "paste.pdfFirstDrop"
                    : touch
                      ? "paste.orPdf"
                      : "paste.dropPdf",
            )}
          </p>
          {/* One place for both, so nothing under it moves when the reading starts or fails. */}
          <div className="w-full text-sm" data-scan-said="">
            {status ?? <p className="text-muted">{t("paste.starts")}</p>}
          </div>
          {files && (
            <>
              <input
                ref={input}
                type="file"
                accept={files.accept}
                hidden
                data-scan-file=""
                onChange={(e) => picked(e.target)}
              />
              {/* The row's primary, until something typed or read takes that place. */}
              {(typed || onDone) && (
                <Button
                  icon={FileUp}
                  disabled={busy}
                  className="w-full max-w-xs"
                  onClick={() => input.current?.click()}
                >
                  {t(files.pdfOnly ? "paste.choosePdf" : "paste.choose")}
                </Button>
              )}
            </>
          )}
          <Field label={t("paste.here")} labelHidden kind="textarea" className="w-full max-w-xs text-start">
            {(control) => (
              <textarea
                {...control}
                ref={box}
                // A line to paste into, until words are in it: then it is the box they are mended in.
                rows={typed ? 8 : 1}
                className={`${control.className ?? ""} ${typed ? "" : "min-h-0 resize-none"}`}
                placeholder={t("paste.here")}
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                data-scan-paste=""
                onInput={(e) => setTyped(!!e.currentTarget.value.trim())}
              />
            )}
          </Field>
          {other}
        </div>
        <p className="text-muted text-sm" data-scan-privacy="">
          {privacy}
        </p>
        {children}
      </div>
      <ScanFoot
        ways={pasteRow({ typed: typed || !files, read: !!onDone, pdfOnly: !!files?.pdfOnly })}
        working={busy}
        onWay={{
          cancel: onCancel,
          read,
          done: onDone,
          pdf: () => input.current?.click(),
          choose: () => input.current?.click(),
        }}
      />
    </div>
  );
}
