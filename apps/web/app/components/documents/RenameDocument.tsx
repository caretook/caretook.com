import { DOCUMENT_NAME_MAX } from "@caretook/data/schema";
import { common, profilePages } from "@caretook/data/i18n";
import { useState } from "react";
import { Button, Field, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * A file's name in a box with Save and Cancel: an empty name says so, an
 * unchanged one just closes, else `onSave` gets the trimmed name. `error` (a
 * refused save) shows under it; Save waits while `busy`, and with no connection (`offline`).
 */
export function RenameDocument({
  name: current,
  busy,
  offline = false,
  error,
  onSave,
  onDone,
}: {
  name: string;
  busy: boolean;
  offline?: boolean;
  error: string | null;
  onSave: (name: string) => void;
  onDone: () => void;
}) {
  const t = useText(profilePages);
  const shared = useText(common);
  const [name, setName] = useState(current);
  const [empty, setEmpty] = useState(false);

  const save = () => {
    const trimmed = name.trim();
    setEmpty(!trimmed);
    if (!trimmed) return;
    if (trimmed === current) return onDone();
    onSave(trimmed);
  };
  const shown = empty ? t("errors.enterName") : error;

  return (
    <div className="space-y-2" data-document-rename="" data-sheet-unsaved={name !== current ? "" : undefined}>
      <Field label={t("documents.rename.field")} kind="input">
        {(control) => (
          <input
            {...control}
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the box opens from its pencil, so focus belongs in it
            autoFocus
            autoComplete="off"
            enterKeyHint="done"
            maxLength={DOCUMENT_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              } else if (e.key === "Escape") {
                e.preventDefault();
                onDone();
              }
            }}
            data-document-rename-input=""
          />
        )}
      </Field>
      {shown && (
        <Message tone="error" data-document-rename-error="">
          {shown}
        </Message>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" busy={busy} disabled={offline} onClick={save} data-rename-save="">
          {t("documents.rename.save")}
        </Button>
        <Button size="sm" onClick={onDone} data-rename-cancel="">
          {shared("kit.cancel")}
        </Button>
      </div>
    </div>
  );
}
