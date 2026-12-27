import { common, entrySections } from "@caretook/data/i18n";
import { Camera, FileUp, Images, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { Button, ChipList, toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** A file chosen for a paper; `id` is the pick's own. `stored`: it is the paper's already, only read again. */
export type PickedPaper = { id: string; file: File; stored?: true };

/** A file just taken out, with the way to put it back. */
export type PaperGone = { name: string; undo: () => void };

/** What the two photo buttons take: the photos a file may be (HEIC too, converted on the device). */
const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/heic";

/**
 * The one way to choose a paper's files, before the paper is saved: "Choose a
 * PDF" first, then "Take a photo" (the phone's own camera, through a file
 * field with `capture`: never the live scanner) and "Choose photos", which
 * takes many at once; with a file there they stand behind "Add a file". What was chosen shows by name, in
 * the order chosen, each with a small Remove that is undone from its toast
 * (the file goes back where it was), or on a line here in a dialog; "A PDF reads better." stands under the
 * three. Several photos stay one paper: the caller stores every file on one
 * entry. Nothing is stored or read here: the caller holds `files` and stores
 * them once the entry is written. Each field is emptied after a pick, so the
 * same file can be chosen again.
 */
export function PaperFiles({
  files,
  onChange,
  disabled = false,
  undoHere,
  beside,
}: {
  files: readonly PickedPaper[];
  /** The list after a pick, a Remove or its Undo. */
  onChange: (next: (now: readonly PickedPaper[]) => PickedPaper[]) => void;
  /** No picking or removing (while the caller saves). */
  disabled?: boolean;
  /**
   * In a scan's dialog, which a toast would lie under: a Remove is said here, with its Undo. The caller holds
   * it (a `useState`), for a check read again draws this anew.
   */
  undoHere?: readonly [PaperGone | null, (gone: PaperGone | null) => void];
  /** On the files' own line, after them: a choice about them ("Keep this document"). */
  beside?: ReactNode;
}) {
  const t = useText(entrySections);
  const c = useText(common);
  const [gone, setGone] = undoHere ?? [null, () => undefined];
  /** With a file there, the three ways to choose stand behind "Add a file". */
  const [choosing, setChoosing] = useState(false);
  const pdf = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const photos = useRef<HTMLInputElement>(null);

  const picked = (input: HTMLInputElement) => {
    const chosen = [...(input.files ?? [])].map((file) => ({ id: crypto.randomUUID(), file }));
    input.value = "";
    if (chosen.length) {
      setGone(null);
      setChoosing(false);
      onChange((now) => [...now, ...chosen]);
    }
  };
  const remove = (pick: PickedPaper) => {
    const index = files.findIndex((p) => p.id === pick.id);
    onChange((now) => now.filter((p) => p.id !== pick.id));
    const undo = () =>
      onChange((now) =>
        now.some((p) => p.id === pick.id) ? [...now] : [...now.slice(0, index), pick, ...now.slice(index)],
      );
    if (undoHere) setGone({ name: pick.file.name, undo });
    else
      toast({
        message: t("paperFiles.removed", { name: pick.file.name }),
        undo,
        data: { "data-paper-file-removed": pick.id },
      });
  };
  const field = (ref: typeof pdf, how: "pdf" | "camera" | "photos") => (
    <input
      ref={ref}
      type="file"
      hidden
      accept={how === "pdf" ? "application/pdf" : PHOTO_ACCEPT}
      multiple={how === "photos"}
      capture={how === "camera" ? "environment" : undefined}
      data-paper-input={how}
      onChange={(e) => picked(e.currentTarget)}
    />
  );
  const look = { variant: "outlined", size: "sm", disabled } as const;

  return (
    <div className="space-y-2" data-paper-files="">
      {field(pdf, "pdf")}
      {field(camera, "camera")}
      {field(photos, "photos")}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 empty:hidden">
        {files.length > 0 && (
          <ChipList
            label={t("paperFiles.chosen")}
            chips={files.map((pick) => ({
              id: pick.id,
              label: pick.file.name,
              to: null,
              // One on the paper is removed from its own sheet.
              onRemove: disabled || pick.stored ? undefined : () => remove(pick),
            }))}
          />
        )}
        {beside}
      </div>
      <div role="status" className="flex flex-wrap items-center gap-x-2 text-sm empty:hidden">
        {gone && (
          <>
            <span className="min-w-0 wrap-anywhere">{t("paperFiles.removed", { name: gone.name })}</span>
            <Button
              size="sm"
              variant="ghost"
              data-paper-file-undo=""
              onClick={() => {
                gone.undo();
                setGone(null);
              }}
            >
              {c("kit.undo")}
            </Button>
          </>
        )}
      </div>
      {files.length > 0 && (
        <Button
          size="sm"
          variant="ghost"
          icon={Plus}
          disabled={disabled}
          aria-expanded={choosing}
          data-paper-another=""
          onClick={() => setChoosing((now) => !now)}
        >
          {t("paperFiles.another")}
        </Button>
      )}
      {(!files.length || choosing) && (
        <>
          <div className="flex flex-wrap gap-2">
            <Button {...look} icon={FileUp} onClick={() => pdf.current?.click()} data-paper-pick="pdf">
              {t("paperFiles.pdf")}
            </Button>
            <Button {...look} icon={Camera} onClick={() => camera.current?.click()} data-paper-pick="camera">
              {t("paperFiles.camera")}
            </Button>
            <Button {...look} icon={Images} onClick={() => photos.current?.click()} data-paper-pick="photos">
              {t("paperFiles.photos")}
            </Button>
          </div>
          <p className="text-muted text-sm">{t("paperFiles.pdfBetter")}</p>
        </>
      )}
    </div>
  );
}
