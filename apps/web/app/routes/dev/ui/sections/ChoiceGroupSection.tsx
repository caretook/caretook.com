import { useState } from "react";
import { ChoiceGroup } from "~/components/ui";
import { Example } from "../Example";

const UNITS = [
  { value: "imperial", label: "°F, lb" },
  { value: "metric", label: "°C, kg" },
] as const;

const PLACES = [
  { value: "home", label: "Home" },
  { value: "clinic", label: "Clinic" },
  { value: "rehab", label: "Rehab or skilled nursing" },
  { value: "other", label: "Other" },
] as const;

const SCALE = Array.from({ length: 11 }, (_, n) => ({ value: String(n), label: String(n) }));

export function ChoiceGroupSection() {
  const [units, setUnits] = useState<"imperial" | "metric" | null>(null);
  const [place, setPlace] = useState<(typeof PLACES)[number]["value"] | null>("home");
  const [rating, setRating] = useState<string | null>("3");
  return (
    <>
      <Example label="Controlled, none chosen yet">
        <ChoiceGroup name="units" label="Units" options={UNITS} value={units} onChange={setUnits} />
      </Example>
      <Example label="With an error">
        <ChoiceGroup
          name="units-error"
          label="Units"
          options={UNITS}
          value={null}
          onChange={() => undefined}
          error="Pick one."
        />
      </Example>
      <Example label="Grid: two equal columns for a longer list">
        <ChoiceGroup
          name="place"
          label="Where is care now?"
          layout="grid"
          options={PLACES}
          value={place}
          onChange={setPlace}
        />
      </Example>
      <Example label="Large grid (easy mode): one column when a label needs more than two lines">
        <ChoiceGroup
          name="place-large"
          label="Where is care now?"
          layout="grid"
          size="lg"
          options={PLACES}
          value={place}
          onChange={setPlace}
        />
      </Example>
      <Example label="Scale: numbers, six to a row (four on a very narrow phone), with help">
        <ChoiceGroup
          name="rating"
          label="How strong, 0 to 10?"
          help="0 means none · 10 means the worst"
          layout="scale"
          options={SCALE}
          value={rating}
          onChange={setRating}
        />
      </Example>
    </>
  );
}
