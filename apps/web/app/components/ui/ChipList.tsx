import type { ReactNode } from "react";
import type { To } from "react-router";

import { X } from "lucide-react";
import { Link } from "react-router";
import { buttonClass } from "./buttonClass";
import { common } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

/**
 * A chip that stands for something (a linked provider): a link to it, or
 * plain text when `to` is null; `muted` greys it. `leading` is a decorative
 * node before the label (an avatar). A label too long for a line wraps. With `onRemove`, an × button named
 * `removeLabel` sits at its end.
 */
export type ListChip = {
  id: string;
  label: string;
  to: To | null;
  muted?: boolean;
  leading?: ReactNode;
  removeLabel?: string;
  onRemove?: () => void;
};

// A card's fill in light; in dark the neutral soft grey, lighter than any card (app.css).
const CHIP =
  "border-base-300 bg-list-chip inline-flex min-h-8 max-w-full items-center rounded-full border text-sm";

/**
 * A wrapping list of chips, named `label` (a `ul`). Unlike `ChipGroup`
 * (filters and suggestions), each chip here is a thing that's already
 * chosen: it opens it, and may be removed.
 */
export function ChipList({
  label,
  chips,
  className = "",
}: {
  label: string;
  chips: readonly ListChip[];
  className?: string;
}) {
  const t = useText(common);
  return (
    <ul aria-label={label} className={`flex max-w-full min-w-0 flex-wrap items-center gap-1.5 ${className}`}>
      {chips.map((chip) => (
        <li key={chip.id} className={`${CHIP} ${chip.muted ? "text-faint" : ""}`} data-chip={chip.id}>
          {chip.leading && <span className="-mr-1.5 ml-1.5 inline-flex">{chip.leading}</span>}
          {chip.to === null ? (
            <span className={`min-w-0 px-3 break-words ${chip.onRemove ? "pr-1" : ""}`}>{chip.label}</span>
          ) : (
            <Link
              to={chip.to}
              className={`min-w-0 rounded-full px-3 py-1 break-words hover:underline ${chip.onRemove ? "pr-1" : ""}`}
            >
              {chip.label}
            </Link>
          )}
          {chip.onRemove && (
            <button
              type="button"
              aria-label={chip.removeLabel ?? t("kit.remove", { label: chip.label })}
              title={chip.removeLabel ?? t("kit.remove", { label: chip.label })}
              onClick={chip.onRemove}
              className={`${buttonClass({ variant: "ghost", size: "xs", shape: "round" })} mr-1 shrink-0`}
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
