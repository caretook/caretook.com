import type { CSSProperties } from "react";

/**
 * One of a few steps in a row, set by dragging: a native range input, 44px to touch, that the arrow keys move
 * too. `says` puts the step it stands on in words: shown above the track, and what a screen reader says as its
 * value. `ends` say where the track leads. Named by the heading `labelledBy` points at.
 */
export function SliderField({
  labelledBy,
  steps,
  value,
  onChange,
  says,
  ends,
}: {
  labelledBy: string;
  /** How many steps there are; `value` is one of them, from 0. */
  steps: number;
  value: number;
  onChange: (value: number) => void;
  says: string;
  ends: readonly [string, string];
}) {
  return (
    <div>
      {/* The input says the same as its value. */}
      <p aria-hidden="true">{says}</p>
      <input
        type="range"
        className="slider"
        aria-labelledby={labelledBy}
        aria-valuetext={says}
        min={0}
        max={steps - 1}
        step={1}
        value={value}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        style={{ "--slider-at": value / (steps - 1) } as CSSProperties}
      />
      <div aria-hidden="true" className="text-muted flex justify-between text-sm">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
    </div>
  );
}
