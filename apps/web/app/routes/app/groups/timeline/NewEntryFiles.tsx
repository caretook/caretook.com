import { entrySections, profilePages } from "@caretook/data/i18n";
import { useEffect, useRef, useState } from "react";
import { ChipList, Message } from "~/components/ui";
import { prepareFile } from "~/lib/documents/documentFile";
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
 * after each pick, so the same file can be picked again. A file is checked
 * when picked (the save's own preparation, its result dropped): one that would
 * be refused leaves the picked files and is named with its reason under them,
 * until the next pick. A check that throws refuses nothing, and a save that
 * comes before the check ends is caught after it (`attachSymptomFile`).
 */
export function NewEntryFiles({ busy }: { busy: boolean }) {
  const t = useText(entrySections);
  const docs = useText(profilePages);
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<PickedFile[]>([]);
  const [refused, setRefused] = useState<{ name: string; reason: string } | null>(null);
  const live = useRef(picked);
  const [key] = useState(() => crypto.randomUUID());

  useEffect(() => {
    live.current = picked;
  }, [picked]);

  // `formdata` fires when the form is read to be posted, so not for a submit the symptom gate stops.
  useEffect(() => {
    const form = input.current?.form;
    const files = picked.map((p) => p.file);
    const handOver = ({ formData }: FormDataEvent) => formData.set("pickedFiles", handOverFiles(key, files));
    form?.addEventListener("formdata", handOver);
    return () => form?.removeEventListener("formdata", handOver);
  }, [key, picked]);

  /** Whether the file would be refused, run without waiting; a throw refuses nothing. */
  const check = async (id: string, file: File) => {
    const result = await prepareFile(file).catch(() => null);
    if (!result || !("refusal" in result)) return;
    // Only a pick still in the list is named; one removed meanwhile says nothing.
    if (!live.current.some((p) => p.id === id)) return;
    setPicked((now) => now.filter((p) => p.id !== id));
    setRefused({ name: file.name, reason: docs(`documents.refused.${result.refusal}`) });
  };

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
          setRefused(null);
          if (!file) return;
          const id = crypto.randomUUID();
          setPicked((now) => [...now, { id, file }]);
          void check(id, file);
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
      <Message tone="error" className="break-words" data-file-refused="">
        {refused && `${refused.name}: ${refused.reason}`}
      </Message>
    </div>
  );
}
