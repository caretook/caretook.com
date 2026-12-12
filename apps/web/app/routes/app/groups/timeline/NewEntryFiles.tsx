import { entrySections } from "@caretook/data/i18n";
import { useEffect, useRef, useState } from "react";
import { ChipList } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { AddFileButton } from "../entry/EntryFiles";
import { DOCUMENT_ACCEPT } from "../profile/documents/DocumentForm";
import { handOverFiles } from "./pickedFiles";

type PickedFile = { id: string; file: File };

/**
 * The new symptom form's files: the Files band's Add, and what was picked so
 * far by name, each with Remove (not while the form saves). They are kept in
 * memory while this is mounted; each submit hands them over to the action
 * (`pickedFiles.ts`), which stores them once the symptom has saved. The hidden
 * `pickedFiles` posts their key; until then it holds their names, for the
 * sheet's "Discard changes?", which reads fields: the picker itself is emptied
 * after each pick, so the same file can be picked again.
 */
export function NewEntryFiles({ busy }: { busy: boolean }) {
  const t = useText(entrySections);
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<PickedFile[]>([]);
  const [key] = useState(() => crypto.randomUUID());

  // `formdata` fires when the form is read to be posted, so not for a submit the symptom gate stops.
  useEffect(() => {
    const form = input.current?.form;
    const files = picked.map((p) => p.file);
    const handOver = ({ formData }: FormDataEvent) => formData.set("pickedFiles", handOverFiles(key, files));
    form?.addEventListener("formdata", handOver);
    return () => form?.removeEventListener("formdata", handOver);
  }, [key, picked]);

  return (
    <div className="space-y-2 py-2" data-new-entry-files="">
      <input type="hidden" name="pickedFiles" value={picked.map((p) => p.file.name).join("\n")} />
      <input
        ref={input}
        type="file"
        accept={DOCUMENT_ACCEPT}
        hidden
        data-file-input=""
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) setPicked((now) => [...now, { id: crypto.randomUUID(), file }]);
        }}
      />
      <AddFileButton disabled={busy} onClick={() => input.current?.click()} />
      {picked.length > 0 && (
        <ChipList
          label={t("files.title")}
          chips={picked.map(({ id, file }) => ({
            id,
            label: file.name,
            to: null,
            onRemove: busy ? undefined : () => setPicked((now) => now.filter((p) => p.id !== id)),
          }))}
        />
      )}
    </div>
  );
}
