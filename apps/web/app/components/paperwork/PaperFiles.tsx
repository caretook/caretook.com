import { common, entrySections, profilePages } from "@caretook/data/i18n";
import { Camera, FileUp, Images, Plus } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { useRef, useState } from "react";
import { GetAppLink } from "~/components/install/GetAppLink";
import { Button, ChipList, toast } from "~/components/ui";
import { useAppOffer } from "~/lib/app-shell/appOffer";
import { useText } from "~/lib/i18n/useText";
import { papersPdfOnly, saysPdf } from "~/lib/paperwork/pdfOnly";
import { PDF_ACCEPT, PICTURE_ACCEPT } from "~/lib/scan/readStill";

/** A file chosen for a paper; `id` is the pick's own. `stored`: it is the paper's already, only read again. */
export type PickedPaper = { id: string; file: File; stored?: true };

/** What just happened to a file: taken out, with the way to put it back, or not taken (these names). */
export type PaperSaid = { name: string; undo: () => void } | { refused: readonly string[] };

/**
 * The one way to choose a paper's files, before the paper is saved: "Choose
 * PDF" first, then "Take Photo" (the phone's own camera, through a file
 * field with `capture`: never the live scanner) and "Choose Photos", which
 * takes many at once; with a file there they stand behind "Add a file". What was chosen shows by name, in
 * the order chosen, each with a small Remove that is undone from its toast
 * (the file goes back where it was), or on a line here in a dialog; "A PDF reads better." stands under the
 * three. On the website (`papersPdfOnly`) "Choose PDF" is the one way, with a file there too, and a photo that
 * still comes is refused by name, where a Remove is said. Several photos stay one paper: the caller stores every file on one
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
   * In a scan's dialog, which a toast would lie under: a Remove, with its Undo, or a refusal is said here. The caller holds
   * it (a `useState`), for a check read again draws this anew.
   */
  undoHere?: readonly [PaperSaid | null, (said: PaperSaid | null) => void];
  /** On the files' own line, after them: a choice about them ("Keep this document"). */
  beside?: ReactNode;
}) {
  const t = useText(entrySections);
  const c = useText(common);
  const docs = useText(profilePages);
  const pdfOnly = papersPdfOnly();
  const offer = useAppOffer();
  const [said, setSaid] = undoHere ?? [null, () => undefined];
  /** With a file there, the three ways to choose stand behind "Add a file". */
  const [choosing, setChoosing] = useState(false);
  const pdf = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const photos = useRef<HTMLInputElement>(null);

  const refusal = (name: string) => `${name}: ${docs("documents.refused.websitePdfOnly")}`;
  const picked = (input: HTMLInputElement) => {
    const all = [...(input.files ?? [])];
    input.value = "";
    if (!all.length) return;
    const chosen = pdfOnly ? all.filter(saysPdf) : all;
    const refused = all.filter((file) => !chosen.includes(file)).map((file) => file.name);
    setSaid(null);
    if (chosen.length) {
      setChoosing(false);
      onChange((now) => [...now, ...chosen.map((file) => ({ id: crypto.randomUUID(), file }))]);
    }
    if (!refused.length) return;
    if (undoHere) setSaid({ refused });
    else refused.forEach((name) => toast({ message: refusal(name) }));
  };
  const remove = (pick: PickedPaper) => {
    const index = files.findIndex((p) => p.id === pick.id);
    onChange((now) => now.filter((p) => p.id !== pick.id));
    const undo = () =>
      onChange((now) =>
        now.some((p) => p.id === pick.id) ? [...now] : [...now.slice(0, index), pick, ...now.slice(index)],
      );
    if (undoHere) setSaid({ name: pick.file.name, undo });
    else
      toast({
        message: t("paperFiles.removed", { name: pick.file.name }),
        undo,
        data: { "data-paper-file-removed": pick.id },
      });
  };
  const look = { variant: "outlined", size: "sm", disabled } as const;

  return (
    <div className="space-y-2" data-paper-files="">
      <PickField ref={pdf} how="pdf" onPick={picked} />
      {!pdfOnly && <PickField ref={camera} how="camera" onPick={picked} />}
      {!pdfOnly && <PickField ref={photos} how="photos" onPick={picked} />}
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
        {said && "refused" in said && (
          <div className="text-error min-w-0 wrap-anywhere" data-paper-refused="">
            {said.refused.map((name, i) => (
              <p key={i}>{refusal(name)}</p>
            ))}
          </div>
        )}
        {said && "undo" in said && (
          <>
            <span className="min-w-0 wrap-anywhere">{t("paperFiles.removed", { name: said.name })}</span>
            <Button
              size="sm"
              variant="ghost"
              data-paper-file-undo=""
              onClick={() => {
                said.undo();
                setSaid(null);
              }}
            >
              {c("kit.undo")}
            </Button>
          </>
        )}
      </div>
      {pdfOnly && (
        <Button
          {...look}
          variant={files.length ? "ghost" : "outlined"}
          icon={FileUp}
          onClick={() => pdf.current?.click()}
          data-paper-pick="pdf"
        >
          {t("paperFiles.pdf")}
        </Button>
      )}
      {pdfOnly && !files.length && (
        <p className="text-muted flex flex-wrap items-center gap-x-1 text-sm" data-paper-website="">
          {t("paperFiles.websitePdfOnly")}
          {offer && <span>{t("paperFiles.appPhotos")}</span>}
          {offer && <GetAppLink offer={offer} />}
        </p>
      )}
      {!pdfOnly && files.length > 0 && (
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
      {!pdfOnly && (!files.length || choosing) && (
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

/** The hidden file field behind one button. */
function PickField({
  ref,
  how,
  onPick,
}: {
  ref: Ref<HTMLInputElement>;
  how: "pdf" | "camera" | "photos";
  onPick: (input: HTMLInputElement) => void;
}) {
  return (
    <input
      ref={ref}
      type="file"
      hidden
      accept={how === "pdf" ? PDF_ACCEPT : PICTURE_ACCEPT}
      multiple={how === "photos"}
      capture={how === "camera" ? "environment" : undefined}
      data-paper-input={how}
      onChange={(e) => onPick(e.currentTarget)}
    />
  );
}
