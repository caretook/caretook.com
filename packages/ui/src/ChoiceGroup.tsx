import type { ReactNode } from "react";
import type { ChoiceOption } from "./choices";
import { buttonClass } from "./buttonClass";
import { CHOICE_BUTTON, FIELD_ERROR, FIELD_HELP, FIELD_LABEL } from "./styles";
import { fieldControl } from "./fieldIds";
import { RequiredLabel } from "./Required";
import { useFittingColumns, useFittingRow } from "./useFittingColumns";

import { useId, useRef } from "react";
import { useErrorText } from "./kit";

/**
 * One option as a box (`grid`, `list`, `scale`): the label is the box, the radio covers
 * it unseen (so a tap lands on the radio itself), and its text wraps rather
 * than truncates.
 */
const BOX_OPTION =
  "choice-option relative h-auto py-2 leading-snug font-normal whitespace-normal has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus-ring";
const GRID_OPTION = `${BOX_OPTION} justify-start text-start`;

/** An option's classes by `layout` and `size`. */
const OPTION = {
  row: { md: CHOICE_BUTTON, lg: `choice-option join-item ${buttonClass({ size: "lg" })}` },
  grid: {
    md: `${buttonClass({ size: "sm" })} min-h-10 ${GRID_OPTION}`,
    lg: `${buttonClass({ size: "lg" })} min-h-14 ${GRID_OPTION}`,
  },
  // The gap clears a medication icon's type pill, which hangs past its circle.
  list: {
    md: `${buttonClass()} min-h-11 w-full gap-3 ${GRID_OPTION}`,
    lg: `${buttonClass({ size: "lg" })} min-h-14 w-full gap-4 ${GRID_OPTION}`,
  },
  scale: {
    md: `${buttonClass()} min-h-11 px-1 ${BOX_OPTION}`,
    lg: `${buttonClass({ size: "lg" })} min-h-14 px-1 ${BOX_OPTION}`,
  },
  five: {
    md: `${buttonClass()} min-h-11 px-0 text-center ${BOX_OPTION}`,
    lg: `${buttonClass({ size: "lg" })} min-h-14 px-0 text-center ${BOX_OPTION}`,
  },
  seven: {
    md: `${buttonClass()} min-h-11 px-0 text-center ${BOX_OPTION}`,
    lg: `${buttonClass({ size: "lg" })} min-h-14 px-0 text-center ${BOX_OPTION}`,
  },
};

const FIVE = "grid grid-cols-5 gap-2";

const LIST = "grid grid-cols-1 gap-2";

const SEVEN = "grid grid-cols-7 gap-1.5";

/** Six columns, four on a screen under 360px. */
const SCALE = "grid grid-cols-4 gap-2 min-[360px]:grid-cols-6";

const GROUP = {
  row: { md: "join flex-wrap", lg: "join flex-wrap" },
  grid: {
    md: "grid grid-cols-2 gap-2",
    // A word too long for even the whole width breaks (`useFittingColumns` gives it that width first).
    lg: "grid grid-cols-2 gap-2 data-[columns='1']:grid-cols-1 data-[columns='1']:wrap-anywhere",
  },
  list: { md: LIST, lg: LIST },
  scale: { md: SCALE, lg: SCALE },
  five: { md: FIVE, lg: FIVE },
  seven: { md: SEVEN, lg: SEVEN },
};

type Props<T extends string> = {
  /** The radios' form name. */
  name: string;
  options: readonly ChoiceOption<T>[];
  /**
   * The group's visible label. Leave it out and pass `labelledBy` when the
   * page already shows the name (a heading), so it isn't said twice.
   */
  label?: string;
  /** A control right after the `label` (a help ?), outside the element that names the group. */
  labelAside?: ReactNode;
  /** The id of an element on the page that names the group. */
  labelledBy?: string;
  /** A line under the label that says how to choose (a scale's ends); it describes the group. */
  help?: ReactNode;
  /** The message to show; none while the choice is fine. */
  error?: string;
  /** A choice must be made: a `*` after the label, `aria-required` on the group. */
  required?: boolean;
  /** The options can't be changed (offline, or read only). */
  disabled?: boolean;
  /** Classes for the wrapper (the outer element). */
  className?: string;
  /**
   * `row` (the default): joined buttons in a wrapping row, for a few short
   * options. `grid`: two equal columns of boxes, for a longer list (the care
   * period and provider types). `list`: one box a row, full width, at least
   * 44px high (56 at `lg`), for names of any length (Log a dose's
   * medications). `scale`: a run of numbers, each a tappable box
   * at least 44px high, six to a row (four on a very narrow phone). `five`:
   * one row of five equal boxes, their text centred, at least 44px high.
   * `seven`: the same, seven of them, closer together.
   */
  layout?: "row" | "grid" | "list" | "scale" | "five" | "seven";
  /** A `scale`'s: shown in the grid's empty last cell, after the group (not one of its options). */
  trailing?: ReactNode;
  /**
   * `lg`: easy mode's big buttons in large type; a `grid` of them is one
   * column when a label would wrap past two lines in half the width, and a
   * `row` that doesn't fit on one line is one box a row, full width.
   */
  size?: "md" | "lg";
} & (
  | {
      /** Controlled; null is none chosen yet. */ value: T | null;
      onChange: (value: T) => void;
      defaultValue?: never;
    }
  | {
      /** Uncontrolled: read from the form when it posts. */ defaultValue: T;
      value?: never;
      onChange?: never;
    }
);

/**
 * A row of joined buttons that pick one of a few options (or, with `layout`
 * `grid`, two equal columns of them, `list`, one a row, `scale`, rows of numbers, or `five` or
 * `seven`, one row of that many boxes): native radios
 * (`name`, one per option, named by its label) in a `radiogroup`, so the
 * choice posts with its form and arrow keys move it. A `help` line under the
 * label describes the group. With an `error` the group
 * is `aria-invalid`, described by the message, and focusable, so a form can
 * move focus to it. `required` marks the label with a `*` and the group
 * `aria-required`.
 */
export function ChoiceGroup<T extends string>(props: Props<T>) {
  const {
    name,
    options,
    label,
    labelAside,
    labelledBy,
    help,
    error,
    required,
    disabled,
    className = "",
    layout = "row",
    size = "md",
    trailing,
    value,
    onChange,
    defaultValue,
  } = props;
  const said = useErrorText();
  const id = useId();
  const labelId = `${id}-label`;
  const control = fieldControl(id, { help: !!help, error: !!error, required });
  const boxed = layout !== "row";
  const group = useRef<HTMLDivElement>(null);
  const labels = JSON.stringify(options.map((option) => option.label));
  useFittingColumns(group, layout === "grid" && size === "lg", labels);
  useFittingRow(group, layout === "row" && size === "lg", labels);
  const boxes = (
    <div
      ref={group}
      role="radiogroup"
      aria-labelledby={labelledBy ?? (label ? labelId : undefined)}
      aria-invalid={control["aria-invalid"]}
      aria-required={control["aria-required"]}
      aria-describedby={control["aria-describedby"]}
      tabIndex={error ? -1 : undefined}
      className={GROUP[layout][size]}
      data-layout={layout}
    >
      {options.map((option) => {
        const radio = (
          <input
            key={option.value}
            type="radio"
            name={name}
            value={option.value}
            aria-label={option.label}
            disabled={disabled}
            {...(onChange
              ? { checked: value === option.value, onChange: () => onChange(option.value) }
              : { defaultChecked: defaultValue === option.value })}
            className={boxed ? "absolute inset-0 cursor-pointer appearance-none opacity-0" : OPTION.row[size]}
          />
        );
        return boxed ? (
          <label key={option.value} className={OPTION[layout][size]}>
            {radio}
            {/* On the card's own colour, so a tinted icon reads on the chosen option's tint too. */}
            {option.icon && (
              <span aria-hidden="true" data-choice-icon="" className="bg-base-100 flex shrink-0 rounded-full">
                {option.icon}
              </span>
            )}
            <span aria-hidden="true" data-choice-text="" className="min-w-0">
              {option.short ?? option.label}
            </span>
          </label>
        ) : (
          radio
        );
      })}
    </div>
  );
  const labelText = label && (
    <span id={labelId} className={labelAside ? `${FIELD_LABEL} me-0` : FIELD_LABEL}>
      <RequiredLabel required={required}>{label}</RequiredLabel>
    </span>
  );
  return (
    <div className={`fieldset ${className}`}>
      {labelText && labelAside ? (
        <div className="flex items-center gap-2">
          {labelText}
          {labelAside}
        </div>
      ) : (
        labelText
      )}
      {help && (
        <p id={`${id}-help`} className={FIELD_HELP}>
          {help}
        </p>
      )}
      {layout === "scale" && trailing ? (
        <div className="relative">
          {boxes}
          {/* The same columns as the numbers, so the cell lines up with them; taps pass through the rest. */}
          <div className={`${SCALE} pointer-events-none absolute inset-x-0 bottom-0`}>
            <div className="pointer-events-auto col-start-[-2] flex min-h-11 items-center justify-center text-center">
              {trailing}
            </div>
          </div>
        </div>
      ) : (
        boxes
      )}
      {error && (
        <p id={`${id}-error`} className={FIELD_ERROR}>
          {said(error)}
        </p>
      )}
    </div>
  );
}
