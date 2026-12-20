import { common, profilePages } from "@caretook/data/i18n";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** Deleted while open (here or on another device). */
export function AllergyGone({ onClose }: { onClose: () => void }) {
  const t = useText(profilePages);
  const kit = useText(common);
  return (
    <div className="space-y-3" data-allergy-gone="">
      <p>{t("allergies.gone")}</p>
      <div className="flex justify-end">
        <Button onClick={onClose}>{kit("kit.close")}</Button>
      </div>
    </div>
  );
}
