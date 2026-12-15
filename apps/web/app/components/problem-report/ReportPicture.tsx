import type { FileRefusal } from "~/lib/documents/documentFile";
import type { Picture } from "./preparePicture";

import { problemReport } from "@caretook/data/i18n";
import { ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, Message, Notice } from "~/components/ui";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";
import { useText } from "~/lib/i18n/useText";

/**
 * The picture a report may carry: the warning (before anything is picked), an
 * "Add a picture" button on a hidden file input, and the picked picture shown
 * whole with Remove. What `onChange` hands over is the redrawn picture
 * (`preparePicture.ts`), never the file. Offline it can't be added. `reading`
 * while a picked one is prepared; `busy` while the report is sent.
 */
export function ReportPicture({
  picture,
  onChange,
  reading,
  onReading,
  offline,
  busy,
}: {
  picture: Picture | null;
  onChange: (picture: Picture | null) => void;
  reading: boolean;
  onReading: (reading: boolean) => void;
  offline: boolean;
  busy: boolean;
}) {
  const t = useText(problemReport);
  const picker = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [refusal, setRefusal] = useState<FileRefusal | "unreadable" | null>(null);

  // The sheet's "Discard changes?" reads fields, and takes a new value for the
  // person's only with an edit: a picture lands well after its press. Said again
  // as it's sent, which else lets the sheet close unasked: nothing keeps a
  // picture's report but the sheet.
  const told = useRef(picture);
  useEffect(() => {
    if (picture === told.current && !(picture && busy)) return;
    told.current = picture;
    field.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [picture, busy]);

  const pick = async (file: File) => {
    setRefusal(null);
    onReading(true);
    try {
      // Optional: a chunk that can't load mustn't reload the page, and the words with it.
      const { preparePicture } = await optionalChunk(() => import("./preparePicture"));
      const prepared = await preparePicture(file);
      if ("refusal" in prepared) setRefusal(prepared.refusal);
      else onChange(prepared);
    } catch (error) {
      console.warn("A report's picture couldn't be read", error instanceof Error ? error.name : "unknown");
      setRefusal("unreadable");
    } finally {
      onReading(false);
    }
  };

  return (
    <div className="space-y-2" data-report-picture="">
      <Notice tone="warning">{t("picture.warning")}</Notice>
      <input type="hidden" ref={field} name="picture" value={picture?.base64.length ?? ""} />
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        data-file-input=""
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void pick(file);
        }}
      />
      {picture ? (
        <>
          <img src={picture.url} alt={t("picture.alt")} className="max-h-64 w-full object-contain" />
          <Button variant="outlined" size="sm" disabled={busy} onClick={() => onChange(null)}>
            {t("picture.remove")}
          </Button>
        </>
      ) : (
        <Button
          variant="outlined"
          size="sm"
          icon={ImagePlus}
          disabled={offline || busy || reading}
          onClick={() => picker.current?.click()}
        >
          {t("picture.add")}
        </Button>
      )}
      {offline && !picture && <Message>{t("picture.needsConnection")}</Message>}
      <Message tone="error" data-picture-refused={refusal ?? undefined}>
        {refusal && t(`picture.refused.${refusal}`)}
      </Message>
    </div>
  );
}
