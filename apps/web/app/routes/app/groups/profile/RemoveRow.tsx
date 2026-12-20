import { Trash2 } from "lucide-react";
import { Button } from "~/components/ui";

/** An edit sheet's Remove, in a ruled row of its own under Save. It acts at once, with Undo in the toast. */
export function RemoveRow({
  label,
  disabled,
  onRemove,
}: {
  label: string;
  disabled?: boolean;
  onRemove: () => void;
}) {
  return (
    <div className="border-base-300 mt-3 border-t pt-3" data-remove-row="">
      <Button variant="dangerQuiet" size="sm" icon={Trash2} disabled={disabled} onClick={onRemove}>
        {label}
      </Button>
    </div>
  );
}
