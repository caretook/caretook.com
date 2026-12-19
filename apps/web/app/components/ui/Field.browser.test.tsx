import { describe, expect, test } from "vitest";

import { renderInRouter } from "../../../test/device";
import { DateTimeField } from "./date";
import { CheckField, ChoiceGroup, Field } from "./index";
import { ComboBox } from "./combobox";

const UNITS = [
  { value: "mg", label: "mg" },
  { value: "ml", label: "ml" },
] as const;

/** The `*` after the label in `scope` (the field's wrapper), if it has one. */
const markIn = (scope: Element | null) => scope?.querySelector("[data-required-mark]") ?? null;

describe("required fields", () => {
  test("Field, ChoiceGroup, CheckField and DateTimeField mark a required one with a hidden * and aria-required, never natively required; an error sets aria-invalid", async () => {
    const { screen } = await renderInRouter(
      <>
        <Field label="Name" kind="input" required>
          {(control) => <input {...control} name="name" />}
        </Field>
        <Field label="Nickname" kind="input">
          {(control) => <input {...control} name="nickname" />}
        </Field>
        <Field label="Email" kind="input" error="Enter an email address.">
          {(control) => <input {...control} name="email" />}
        </Field>
        <Field label="Condition" required>
          {(control) => (
            <ComboBox
              label="Condition"
              options={[]}
              inputValue=""
              onInputChange={() => undefined}
              onSelect={() => undefined}
              control={{ ...control, name: "condition" }}
            />
          )}
        </Field>
        <ChoiceGroup
          name="unit"
          label="Unit"
          options={UNITS}
          value={null}
          onChange={() => undefined}
          required
        />
        <ChoiceGroup name="other" label="Other unit" options={UNITS} defaultValue="mg" />
        <CheckField label="I know them" name="attested" required />
        <CheckField label="Email me too" name="copy" />
        <div data-field="starts">
          <DateTimeField label="Starts" defaultValue="2027-06-09T17:00:00.000Z" required />
        </div>
        <div data-field="ends">
          <DateTimeField label="Ends" defaultValue="2027-06-09T18:00:00.000Z" />
        </div>
      </>,
    );
    // Field: a hidden * after the label; the control is aria-required, not required.
    const name = screen.getByRole("textbox", { name: "Name", exact: true });
    await expect.element(name).toHaveAttribute("aria-required", "true");
    await expect.element(name).not.toHaveAttribute("required");
    const nameLabel = document.querySelector('label[for="' + name.element().id + '"]')!;
    expect(nameLabel.textContent).toBe("Name*");
    expect(markIn(nameLabel)?.getAttribute("aria-hidden")).toBe("true");

    const nickname = screen.getByRole("textbox", { name: "Nickname" });
    await expect.element(nickname).not.toHaveAttribute("aria-required");
    await expect.element(nickname).not.toHaveAttribute("required");
    expect(markIn(nickname.element().closest("fieldset"))).toBeNull();

    await expect
      .element(screen.getByRole("textbox", { name: "Email" }))
      .toHaveAttribute("aria-invalid", "true");

    // A ComboBox inside a required Field takes the control's aria-required.
    const condition = document.querySelector('[name="condition"]')!;
    expect(condition.getAttribute("aria-required")).toBe("true");
    expect(condition.hasAttribute("required")).toBe(false);

    // ChoiceGroup marks its label and its radiogroup; without it, neither.
    const group = screen.getByRole("radiogroup", { name: "Unit", exact: true });
    await expect.element(group).toHaveAttribute("aria-required", "true");
    const groupLabel = document.getElementById(group.element().getAttribute("aria-labelledby")!)!;
    expect(groupLabel.textContent).toBe("Unit*");
    expect(markIn(groupLabel)?.getAttribute("aria-hidden")).toBe("true");
    for (const radio of group.element().querySelectorAll("input")) expect(radio.required).toBe(false);
    const other = screen.getByRole("radiogroup", { name: "Other unit" });
    await expect.element(other).not.toHaveAttribute("aria-required");
    expect(markIn(other.element().parentElement)).toBeNull();

    // CheckField marks its label and its input (aria-required, not required); without it, neither.
    const box = screen.getByRole("checkbox", { name: "I know them" });
    await expect.element(box).toHaveAttribute("aria-required", "true");
    await expect.element(box).not.toHaveAttribute("required");
    const boxLabel = document.querySelector('label[for="' + box.element().id + '"]')!;
    expect(boxLabel.textContent).toBe("I know them*");
    expect(markIn(boxLabel)?.getAttribute("aria-hidden")).toBe("true");
    const plain = screen.getByRole("checkbox", { name: "Email me too" });
    await expect.element(plain).not.toHaveAttribute("aria-required");
    await expect.element(plain).not.toHaveAttribute("required");
    expect(markIn(plain.element().parentElement)).toBeNull();

    // DateTimeField marks its label and its segments; without it, neither.
    const starts = document.querySelector('[data-field="starts"]')!;
    const label = starts.querySelector(".fieldset-legend")!;
    expect(label.textContent).toBe("Starts*");
    expect(markIn(label)?.getAttribute("aria-hidden")).toBe("true");
    const segments = [...starts.querySelectorAll('[role="spinbutton"]')];
    expect(segments.length).toBeGreaterThan(0);
    for (const segment of segments) expect(segment.getAttribute("aria-required")).toBe("true");
    // Only React Aria's hidden form input is natively required (it posts the value and stops the
    // browser's popup itself); nothing the user sees or focuses is.
    expect(starts.querySelector("[required]:not([hidden])")).toBeNull();
    const ends = document.querySelector('[data-field="ends"]')!;
    expect(markIn(ends)).toBeNull();
    expect(ends.querySelector('[aria-required="true"], [required]')).toBeNull();
  });
});

describe("help", () => {
  test("a ChoiceGroup with help is described by it (then its error); one without has no aria-describedby", async () => {
    const { screen } = await renderInRouter(
      <>
        <ChoiceGroup
          name="dose"
          label="Dose unit"
          help="As on the label"
          options={UNITS}
          value={null}
          onChange={() => undefined}
        />
        <ChoiceGroup
          name="refill"
          label="Refill unit"
          help="As on the label"
          error="Pick one."
          options={UNITS}
          value={null}
          onChange={() => undefined}
        />
        <ChoiceGroup name="bare" label="Bare unit" options={UNITS} defaultValue="mg" />
      </>,
    );
    await expect
      .element(screen.getByRole("radiogroup", { name: "Dose unit" }))
      .toHaveAccessibleDescription("As on the label");
    await expect
      .element(screen.getByRole("radiogroup", { name: "Refill unit" }))
      .toHaveAccessibleDescription("As on the label Pick one.");
    await expect
      .element(screen.getByRole("radiogroup", { name: "Bare unit" }))
      .not.toHaveAttribute("aria-describedby");
  });
});
