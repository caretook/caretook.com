import { entrySections } from "@caretook/data/i18n";
import { useRef, useState } from "react";
import { ChipList } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { AddFileButton } from "../entry/EntryFiles";
import { useAddEntryFile } from "../entry/useAddEntryFile";
import { DOCUMENT_ACCEPT } from "../profile/documents/DocumentForm";

type PickedFile = { id: string; file: File };

const HOLD = { whenOffline: "wait", hold: true } as const;

/**
 * The files picked for an entry that isn't saved yet, kept in memory, and the
 * id the entry will have (`entryId`, one per new entry). `store`, once the
 * entry has saved, puts each in the outbox under that id, online too: the
 * entry may not have reached the server, and closing the tab can't lose them.
 * One that can't be stored says why in a toast and the rest go on. After it
 * the next entry starts, with a new id and no files.
 */
export function useNewEntryFiles() {
  const [entryId, setEntryId] = useState(() => crypto.randomUUID() as string);
  const [picked, setPicked] = useState<PickedFile[]>([]);
  const addFile = useAddEntryFile(entryId, HOLD);
  return {
    entryId,
    picked,
    add: (file: File) => setPicked((now) => [...now, { id: crypto.randomUUID(), file }]),
    remove: (id: string) => setPicked((now) => now.filter((p) => p.id !== id)),
    clear: () => setPicked([]),
    store: async () => {
      for (const { file } of picked) await addFile(file);
      setPicked([]);
      setEntryId(crypto.randomUUID());
    },
  };
}

/**
 * The new symptom form's files: the Files band's Add, and what was picked so
 * far by name, each with Remove (not while the form saves). The hidden
 * `pickedFiles` is for the sheet's "Discard changes?", which reads fields: the
 * picker itself is emptied after each pick, so the same file can be picked again.
 */
export function NewEntryFiles({
  files,
  busy,
}: {
  files: ReturnType<typeof useNewEntryFiles>;
  busy: boolean;
}) {
  const t = useText(entrySections);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-2 py-2" data-new-entry-files="">
      <input type="hidden" name="pickedFiles" value={files.picked.map((p) => p.file.name).join("\n")} />
      <input
        ref={input}
        type="file"
        accept={DOCUMENT_ACCEPT}
        hidden
        data-file-input=""
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) files.add(file);
        }}
      />
      <AddFileButton disabled={busy} onClick={() => input.current?.click()} />
      {files.picked.length > 0 && (
        <ChipList
          label={t("files.title")}
          chips={files.picked.map(({ id, file }) => ({
            id,
            label: file.name,
            to: null,
            onRemove: busy ? undefined : () => files.remove(id),
          }))}
        />
      )}
    </div>
  );
}
