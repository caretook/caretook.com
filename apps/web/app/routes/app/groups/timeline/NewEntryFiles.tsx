import { entryMembers, entrySections, profilePages } from "@caretook/data/i18n";
import { useEffect, useRef, useState } from "react";
import { ChipList, FormRow, Message } from "~/components/ui";
import { type FileRefusal, prepareFile } from "~/lib/documents/documentFile";
import { useText } from "~/lib/i18n/useText";
import { AddFileButton } from "../entry/EntryFiles";
import { DOCUMENT_ACCEPT } from "../profile/documents/DocumentForm";
import { handOverFiles } from "./pickedFiles";

type PickedFile = { id: string; file: File };

/**
 * The files of the form logging a new symptom, vital or dose: a Files row (`FormRow`) with the band's compact
 * Add, and under it what was picked so far by name, each with Remove (not while the form saves). They are kept in
 * memory while this is mounted; each submit hands them over to the action
 * (`pickedFiles.ts`), which stores them once the entry has saved. The hidden
 * `pickedFiles` posts their key; until then it holds their names, for the
 * sheet's "Discard changes?", which reads fields: the picker itself is emptied
 * after each pick, so the same file can be picked again. A file is checked
 * when picked (the save's own preparation, its result dropped): one that would
 * be refused leaves the picked files and is named with its reason under them
 * (each of several whose checks overlap), until the next pick. A check that
 * throws refuses nothing (it is logged), and a save that comes before the
 * check ends is caught after it (`attachEntryFile`).
 */
export function NewEntryFiles({ busy }: { busy: boolean }) {
  const t = useText(entrySections);
  const docs = useText(profilePages);
  const members = useText(entryMembers);
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<PickedFile[]>([]);
  /** What was picked, as of now: a check that ends reads it, never a render's copy. */
  const live = useRef<PickedFile[]>([]);
  const [refused, setRefused] = useState<{ id: string; name: string; refusal: FileRefusal }[]>([]);
  const [key] = useState(() => crypto.randomUUID());

  const change = (next: (now: PickedFile[]) => PickedFile[]) => {
    live.current = next(live.current);
    setPicked(live.current);
  };

  // `formdata` fires when the form is read to be posted, so not for a submit the symptom gate stops.
  useEffect(() => {
    const form = input.current?.form;
    const files = picked.map((p) => p.file);
    const handOver = ({ formData }: FormDataEvent) => formData.set("pickedFiles", handOverFiles(key, files));
    form?.addEventListener("formdata", handOver);
    return () => form?.removeEventListener("formdata", handOver);
  }, [key, picked]);

  /** Whether the pick would be refused, run without waiting; a throw refuses nothing (the save decides). */
  const check = async ({ id, file }: PickedFile) => {
    let result: Awaited<ReturnType<typeof prepareFile>>;
    try {
      result = await prepareFile(file);
    } catch (error) {
      // Never the file's name or bytes: the pick's own id and the error.
      console.warn(`New entry files: couldn't check pick ${id}; the save will`, error);
      return;
    }
    if (!("refusal" in result)) return;
    // Only a pick still in the list is named; one removed meanwhile says nothing.
    if (!live.current.some((p) => p.id === id)) return;
    const { refusal } = result;
    change((now) => now.filter((p) => p.id !== id));
    setRefused((now) => [...now, { id, name: file.name, refusal }]);
  };

  return (
    <div className="space-y-2" data-new-entry-files="">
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
          setRefused([]);
          if (!file) return;
          const pick = { id: crypto.randomUUID(), file };
          change((now) => [...now, pick]);
          void check(pick);
        }}
      />
      <FormRow
        title={t("files.title")}
        none={picked.length === 0 && members("sections.none")}
        control={<AddFileButton compact disabled={busy} onClick={() => input.current?.click()} />}
      />
      {picked.length > 0 && (
        <ChipList
          label={t("files.title")}
          chips={picked.map(({ id, file }) => ({
            id,
            label: file.name,
            to: null,
            onRemove: busy ? undefined : () => change((now) => now.filter((p) => p.id !== id)),
          }))}
        />
      )}
      <Message tone="error" className="break-words" data-file-refused="">
        {refused.map(({ id, name, refusal }) => (
          <span key={id} className="block">
            {name}: {docs(`documents.refused.${refusal}`)}
          </span>
        ))}
      </Message>
    </div>
  );
}
