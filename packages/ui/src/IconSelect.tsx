import type { LucideIcon } from "lucide-react";

import { ChevronDown } from "lucide-react";
import { Field } from "./Field";
import { Menu } from "./Menu";

export type IconOption = { value: string; label: string; icon: LucideIcon };

/**
 * A labelled single choice from a dropdown whose options each have an icon
 * (the kind of place): a `Field` whose control looks like its input fields,
 * showing the chosen option's icon and name (`placeholder`, muted, before a
 * pick) and a chevron; the list is a `Menu` of `menuitemradio` rows as wide as
 * the control, a tick on the chosen one. A hidden input `name` carries the
 * value ("" before a pick). `error` makes the control `aria-invalid`; its
 * name is the label and the chosen option.
 */
export function IconSelect({
  name,
  label,
  options,
  value,
  onChange,
  placeholder,
  required,
  error,
  className,
  ...data
}: {
  name: string;
  label: string;
  options: readonly IconOption[];
  /** The chosen option's value, "" for none. */
  value: string;
  onChange: (value: string) => void;
  /** What shows before a pick. */
  placeholder: string;
  required?: boolean;
  error?: string;
  /** Classes for the field (the outer element). */
  className?: string;
  /** `data-*` attributes for the field's control. */
  [data: `data-${string}`]: string | undefined;
}) {
  const chosen = options.find((o) => o.value === value);
  const Icon = chosen?.icon;
  return (
    <Field label={label} kind="input" error={error} required={required} className={className}>
      {(control) => (
        <>
          <input type="hidden" name={name} value={value} />
          <Menu
            control={control}
            label={`${label}: ${chosen?.label ?? placeholder}`}
            menuLabel={label}
            className="cursor-pointer text-start"
            placement="bottom start"
            width="trigger"
            items={[
              {
                type: "section",
                id: name,
                ariaLabel: label,
                selection: { selected: value, onChange },
                items: options.map((o) => ({ id: o.value, label: o.label, icon: o.icon })),
              },
            ]}
            {...data}
          >
            {Icon && <Icon aria-hidden="true" className="size-5 shrink-0" />}
            <span className={`min-w-0 grow truncate ${chosen ? "" : "text-muted"}`}>
              {chosen?.label ?? placeholder}
            </span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
          </Menu>
        </>
      )}
    </Field>
  );
}
