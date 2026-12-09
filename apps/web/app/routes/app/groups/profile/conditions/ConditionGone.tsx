import { common, setup } from "@caretook/data/i18n";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** Deleted while open (here or on another device). */
export function ConditionGone({ onClose }: { onClose: () => void }) {
  const t = useText(setup);
  const kit = useText(common);
  return (
    <div className="space-y-3" data-condition-gone="">
      <p>{t("conditions.gone")}</p>
      <div className="flex justify-end">
        <Button onClick={onClose}>{kit("kit.close")}</Button>
      </div>
    </div>
  );
}
