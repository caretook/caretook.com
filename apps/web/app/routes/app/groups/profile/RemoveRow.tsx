import { Trash2 } from "lucide-react";
import { Button } from "~/components/ui";

/**
 * An edit sheet's Remove, in a ruled row of its own under Save. It acts at
 * once, with Undo in the toast: `onRemove`, or, with `intent`, as a second
 * submit of the form (`intent` posted as its value), which the sheet's
 * unsaved-changes guard lets close the sheet as it does a save.
 */
export function RemoveRow({
  label,
  disabled,
  onRemove,
  intent,
}: {
  label: string;
  disabled?: boolean;
} & ({ onRemove: () => void; intent?: never } | { intent: string; onRemove?: never })) {
  const action = intent
    ? ({ type: "submit", name: "intent", value: intent } as const)
    : { onClick: onRemove };
  return (
    <div className="border-base-300 mt-3 border-t pt-3" data-remove-row="">
      <Button variant="dangerQuiet" size="sm" icon={Trash2} disabled={disabled} {...action}>
        {label}
      </Button>
    </div>
  );
}
