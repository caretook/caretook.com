import { House, Hospital, Pill } from "lucide-react";
import { useState } from "react";
import { ChoiceGroup, IconChip } from "../../index";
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

const ICON_PLACES = [
  { value: "home", label: "Home", icon: <IconChip icon={House} accent="teal" size="sm" /> },
  { value: "clinic", label: "Clinic", icon: <IconChip icon={Hospital} accent="indigo" size="sm" /> },
] as const;

const MEDICATIONS = [
  { value: "a", label: "Metformin 500 mg", icon: <IconChip icon={Pill} accent="indigo" size="sm" /> },
  {
    value: "b",
    label: "Budesonide and formoterol fumarate dihydrate inhaler 160 mcg/4.5 mcg",
    icon: <IconChip icon={Pill} accent="teal" size="sm" />,
  },
] as const;

const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((label) => ({ value: label, label }));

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
      <Example label="Grid with icons">
        <ChoiceGroup
          name="place-icons"
          label="Where is care now?"
          layout="grid"
          options={ICON_PLACES}
          defaultValue="home"
        />
      </Example>
      <Example label="List: one a row, for names of any length">
        <ChoiceGroup
          name="medication"
          label="Medication"
          layout="list"
          options={MEDICATIONS}
          defaultValue="a"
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
      <Example label="Five and seven in one row, and a large row">
        <div className="w-full space-y-3">
          <ChoiceGroup name="five" label="Meals" layout="five" options={SCALE.slice(1, 6)} defaultValue="2" />
          <ChoiceGroup name="seven" label="Day" layout="seven" options={DAYS} defaultValue="Tu" />
          <ChoiceGroup name="units-large" label="Units" size="lg" options={UNITS} defaultValue="metric" />
        </div>
      </Example>
      <Example label="One that can't be changed now">
        <div className="w-full space-y-3">
          <ChoiceGroup name="units-off" label="Units" options={UNITS} defaultValue="metric" disabled />
          <ChoiceGroup
            name="place-off"
            label="Where is care now?"
            layout="grid"
            options={PLACES}
            defaultValue="home"
            disabled
          />
        </div>
      </Example>
    </>
  );
}
