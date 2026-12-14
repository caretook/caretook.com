import { PROBLEM_PICTURE_MAX_BYTES } from "@caretook/data/domain";
import { problemReport } from "@caretook/data/i18n";
import { ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, Message, Notice } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** Why a picked file isn't taken, in words. */
type Refusal = "notAllowedType" | "heicUnsupported" | "tooLarge" | "unreadable";

/**
 * The picture a report may carry: the warning (before anything is picked), an
 * "Add a picture" button on a hidden file input, and the picked picture shown
 * whole with Remove. The file is redrawn as a JPEG by the app's photo step,
 * which drops its location and other metadata; what `onChange` hands over is
 * that redrawn picture, kept in memory only. Offline it can't be added.
 */
export function ReportPicture({
  picture,
  onChange,
  offline,
  busy,
}: {
  picture: Uint8Array<ArrayBuffer> | null;
  onChange: (picture: Uint8Array<ArrayBuffer> | null) => void;
  offline: boolean;
  busy: boolean;
}) {
  const t = useText(problemReport);
  const input = useRef<HTMLInputElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [reading, setReading] = useState(false);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!picture) return setUrl(null);
    const made = URL.createObjectURL(new Blob([picture], { type: "image/jpeg" }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [picture]);

  // The sheet's "Discard changes?" reads fields, and counts a change only if a
  // press or an edit caused it: this lands after the picture was prepared.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else hidden.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [picture]);

  const pick = async (file: File) => {
    setRefusal(null);
    setReading(true);
    try {
      // Loaded on the first pick: the photo step isn't part of the app's frame.
      const { prepareFile } = await import("~/lib/documents/documentFile");
      const prepared = await prepareFile(file);
      if ("refusal" in prepared) setRefusal(prepared.refusal);
      else if (prepared.mime !== "image/jpeg") setRefusal("notAllowedType");
      else if (prepared.bytes.byteLength > PROBLEM_PICTURE_MAX_BYTES) setRefusal("tooLarge");
      else onChange(prepared.bytes);
    } catch (error) {
      console.warn("A report's picture couldn't be read", error instanceof Error ? error.name : "unknown");
      setRefusal("unreadable");
    } finally {
      setReading(false);
    }
  };

  return (
    <div className="space-y-2" data-report-picture="">
      <Notice tone="warning">{t("picture.warning")}</Notice>
      <input
        type="hidden"
        ref={hidden}
        name="picture"
        value={picture ? String(picture.byteLength) : ""}
        readOnly
      />
      <input
        ref={input}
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
      {picture && url ? (
        <div className="space-y-2">
          <img src={url} alt={t("picture.alt")} className="max-h-64 w-full rounded-box object-contain" />
          <Button variant="outlined" size="sm" disabled={busy} onClick={() => onChange(null)}>
            {t("picture.remove")}
          </Button>
        </div>
      ) : (
        <Button
          variant="outlined"
          size="sm"
          icon={ImagePlus}
          disabled={offline || busy || reading}
          onClick={() => input.current?.click()}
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
