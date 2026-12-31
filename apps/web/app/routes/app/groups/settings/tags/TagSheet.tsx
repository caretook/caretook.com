import type { FormEvent } from "react";
import type { Refusal } from "~/lib/core/api";
import type { TagRow } from "~/lib/tags/tags.sync";

import { common, tags as tagText } from "@caretook/data/i18n";
import { TAG_COLORS, tagName } from "@caretook/data/schema";
import { useState } from "react";
import {
  Field,
  FormFooter,
  Message,
  Sheet,
  Swatch,
  SwatchGroup,
  tagColorClass,
  holdSheets,
} from "~/components/ui";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { editTag } from "~/lib/tags/tags.sync";

const isTagColor = (color: string | null): color is string =>
  (TAG_COLORS as readonly (string | null)[]).includes(color);

/**
 * A tag's name and color in one sheet, for whoever `canRenameTag` allows (the
 * write checks again). One Save writes both on this device, only what changed
 * here, with one Undo; a taken name is refused at the field and nothing is
 * written. A tag with no palette color (older than colors, or an unknown id)
 * opens with none picked, and stays so until one is.
 */
export function TagSheet({ tag, onClose }: { tag: TagRow; onClose: () => void }) {
  const t = useText(tagText);
  const actions = useText(common);
  // As it was when the sheet opened: a change that syncs in meanwhile isn't put back.
  const [before] = useState({ name: tag.name, color: isTagColor(tag.color) ? tag.color : null });
  const [name, setName] = useState(before.name);
  const [color, setColor] = useState(before.color);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const atName = refused?.issues.find((issue) => issue.path === "name")?.message;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setRefused(null);
    const db = getSync();
    const typed = tagName(name);
    const after = {
      ...(typed === before.name ? {} : { name: typed }),
      ...(color === before.color ? {} : { color }),
    };
    if (!Object.keys(after).length) return onClose();
    const res = await editTag(db, tag.id, after);
    if (!res.ok) return setRefused(res);
    recordEdit<{ name?: string; color?: string | null }>({
      groupId: tag.group_id,
      name: typed,
      key: `tag:${tag.id}`,
      before,
      after,
      write: (prior) => editTag(db, tag.id, prior),
    });
    onClose();
  };

  return (
    <Sheet
      guardChanges
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={t("settings.edit", { name: before.name })}
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(event) => void holdSheets(save(event))}
        data-tag-sheet=""
      >
        <Field label={t("settings.name")} kind="input" error={atName}>
          {(control) => (
            <input
              {...control}
              name="name"
              autoComplete="off"
              enterKeyHint="done"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <SwatchGroup label={t("settings.colorField")}>
          {TAG_COLORS.map((id) => (
            <Swatch
              key={id}
              name="tag-color"
              label={t(`settings.color.${id}`)}
              checked={color === id}
              onChange={() => setColor(id)}
              className={tagColorClass(id) ?? ""}
            />
          ))}
        </SwatchGroup>
        {refused && !atName && <Message tone="error">{refused.error}</Message>}
        <FormFooter
          submitLabel={actions("actions.save")}
          cancel={{ label: actions("kit.cancel"), onCancel: onClose }}
        />
      </form>
    </Sheet>
  );
}
