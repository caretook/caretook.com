import type { VitalType } from "@caretook/data/schema";
import type { ReactNode } from "react";
import type { ButtonSize, ButtonVariant } from "~/components/ui";

import { labelWords, timelineForms } from "@caretook/data/i18n";
import { vital } from "@caretook/data/labels/vitals";
import { VITAL_TYPES } from "@caretook/data/schema";
import { Menu } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";

/**
 * A button that opens the list of vital types. Used by the entry kind
 * picker and "Add a reading". Types in `exclude` (already on the entry)
 * aren't offered.
 */
export function VitalTypeMenu({
  children,
  variant,
  size,
  className,
  exclude = [],
  onSelect,
}: {
  children: ReactNode;
  variant: ButtonVariant;
  size: ButtonSize;
  /** Outer classes for the trigger. */
  className?: string;
  exclude?: VitalType[];
  onSelect: (type: VitalType) => void;
}) {
  const t = useText(timelineForms);
  const words = useWords();
  const types = VITAL_TYPES.filter((t) => !exclude.includes(t));
  return (
    <Menu
      menuLabel={t("vital.menu")}
      variant={variant}
      size={size}
      className={className}
      isDisabled={types.length === 0}
      placement="bottom start"
      width="md"
      scrollable
      items={types.map((type) => ({
        id: type,
        label: labelWords({ vital }, type, words),
        onAction: () => onSelect(type),
      }))}
    >
      {children}
    </Menu>
  );
}
