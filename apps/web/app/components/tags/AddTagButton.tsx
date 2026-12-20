import { tags as tagText } from "@caretook/data/i18n";
import { TagPlus } from "lucide-react";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** The icon-only "Add tag", which opens the picker: the same on a stored record and on an add form. */
export function AddTagButton({ onClick }: { onClick: () => void }) {
  const t = useText(tagText);
  return (
    <Button
      variant="ghost"
      size="xs"
      icon={TagPlus}
      label={t("chips.add")}
      onClick={onClick}
      aria-haspopup="dialog"
      data-quick-tag-add=""
    />
  );
}
