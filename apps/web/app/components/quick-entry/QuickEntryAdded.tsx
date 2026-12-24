import type { RecentAction } from "~/lib/app-shell/recentActions";

import { common } from "@caretook/data/i18n";
import { useState } from "react";
import { Button, Message } from "~/components/ui";
import { undoAction } from "~/lib/app-shell/recentActions";
import { useText } from "~/lib/i18n/useText";

/**
 * What scans added while Jot is open: a line per save ("9 medications added · Undo"), newest on top, all of
 * them (full-screen Jot has the room, and its list scrolls). Jot's own lines, not toasts (a modal sheet keeps a toast out of reach, and ten
 * scans would be ten toasts), in the look of its "Scan removed" line. They stay until Jot closes; nothing on a
 * line leads away. Undo takes that save back and its line with it.
 */
export function QuickEntryAdded({
  added,
  onUndone,
}: {
  added: readonly RecentAction[];
  onUndone: (id: string) => void;
}) {
  const c = useText(common);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState("");
  if (!added.length) return null;
  const undo = async (id: string) => {
    setBusy(id);
    setFailed("");
    const result = await undoAction(id);
    setBusy(null);
    // Null: it was undone elsewhere, or its time ran out; either way the line has nothing left to undo.
    if (result && !result.ok) return setFailed(result.error);
    onUndone(id);
  };
  const line = (action: RecentAction) => (
    <li
      key={action.id}
      className="rounded-box bg-info/10 flex items-center justify-between gap-3 px-3 py-2 text-sm"
      data-quick-added=""
    >
      <span id={`added-${action.id}`}>{action.label}</span>
      <Button
        variant="ghost"
        size="sm"
        busy={busy === action.id}
        aria-describedby={`added-${action.id}`}
        onClick={() => void undo(action.id)}
      >
        {c("kit.undo")}
      </Button>
    </li>
  );
  return (
    <div className="space-y-2" role="status" aria-live="polite" data-quick-added-list="">
      <ul className="space-y-2">{added.map(line)}</ul>
      <Message tone="error">{failed}</Message>
    </div>
  );
}
