import type { ReactNode } from "react";

import { scan as scanText } from "@caretook/data/i18n";
import { ClipboardPaste, FileUp } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button, Field } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** Which files the sheet takes: a PDF alone (the website), a photo or a PDF (a phone that scans), or none. */
export type PasteFiles = { accept: string; pdfOnly: boolean } | null;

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
  inline = false,
  files,
  privacy,
  busy,
  status,
  children,
  foot,
  onText,
  onFile,
}: {
  titleId: string;
  /** Named for its place ("Add from a lab report"). */
  title: string;
  /** It stands in a page as content (full-screen Jot), not in a modal: it takes no focus as it shows. */
  inline?: boolean;
  files: PasteFiles;
  /** The line that says where the words go, word for word as its place has it. */
  privacy: string;
  /** A reading is under way: nothing more is taken until it ends. */
  busy: boolean;
  /** How the reading is doing, and what went wrong: said in the area, where the eye is. Null at rest. */
  status: ReactNode;
  /** What was read and still shows here (a label's fields). */
  children?: ReactNode;
  /** The sheet's buttons, Cancel among them. */
  foot: ReactNode;
  onText: (text: string) => void;
  onFile: (file: File) => void;
}) {
  const t = useText(scanText);
  const heading = useRef<HTMLHeadingElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const input = useRef<HTMLInputElement>(null);
  /** The box holds words: it has grown, and "Read it" is there. */
  const [typed, setTyped] = useState(false);
  const [over, setOver] = useState(false);
  // A finger drops nothing: only where there is a mouse does the area ask for a drop.
  const [touch] = useState(() => window.matchMedia("(pointer: coarse)").matches);

  // The title takes the focus as the sheet opens, never the box: a phone's keyboard stays down.
  useEffect(() => {
    if (inline) return;
    const frame = requestAnimationFrame(() => heading.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [inline]);

  const pasted = useEffectEvent((e: ClipboardEvent) => {
    if (busy) return;
    // A paste into another box (Jot's own, beside an inline step) is that box's.
    const into = e.target instanceof Element ? e.target : null;
    if (into && !sheet.current?.contains(into) && into.closest("input, textarea, [contenteditable]")) return;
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

  return (
    <div ref={sheet} className={inline ? "space-y-3" : "space-y-3 p-4 sm:p-6"} data-scan-sheet="">
      <div className="space-y-3">
        {inline ? (
          <h3 id={titleId} className="font-semibold">
            {title}
          </h3>
        ) : (
          <h2 ref={heading} id={titleId} tabIndex={-1} className="text-lg font-semibold outline-none">
            {title}
          </h2>
        )}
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
          <ClipboardPaste aria-hidden="true" className="text-primary size-6" />
          <p className="font-medium">
            {t(
              !files
                ? "paste.only"
                : !files.pdfOnly
                  ? "paste.orFile"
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
              <Button
                variant={typed ? undefined : "primary"}
                icon={FileUp}
                disabled={busy}
                className="w-full max-w-xs"
                onClick={() => input.current?.click()}
              >
                {t(files.pdfOnly ? "paste.choosePdf" : "paste.choose")}
              </Button>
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
          {typed && (
            <Button
              variant="primary"
              disabled={busy}
              className="w-full max-w-xs"
              data-scan-read=""
              onClick={read}
            >
              {t("paste.read")}
            </Button>
          )}
        </div>
        <p className="text-muted text-sm" data-scan-privacy="">
          {privacy}
        </p>
        {children}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">{foot}</div>
    </div>
  );
}
