import { timeZoneZSchema } from "@caretook/data/schema";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Field, Message } from "~/components/ui";
import { AppKit } from "~/components/ui/AppKit";
import { applyLanguage } from "./language";

/** A form that shows its schema's own message, as every form does. */
function Form() {
  const [error, setError] = useState<string>();
  const check = (value: string) => setError(timeZoneZSchema.safeParse(value).error?.issues[0]?.message);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        check("Nowhere");
      }}
    >
      <Field label="Zone" kind="input" error={error}>
        {(control) => <input {...control} />}
      </Field>
      <button type="submit">Save</button>
      {error && <Message tone="error">{error}</Message>}
    </form>
  );
}

describe("a form's validation error", () => {
  const field = () => page.getByRole("textbox", { name: "Zone" });
  const save = () => userEvent.click(page.getByRole("button", { name: "Save" }));

  test("is English in English, Spanish in Spanish (the form's message too), and follows a switch", async () => {
    // The root's kit settings (`AppKit`): the kit's fields show errors through them.
    await render(
      <AppKit>
        <Form />
      </AppKit>,
    );
    await save();
    await expect.element(field()).toHaveAccessibleDescription("Unknown time zone");
    await applyLanguage("es");
    await save();
    await expect.element(field()).toHaveAccessibleDescription("Zona horaria desconocida");
    await expect.element(page.getByRole("alert")).toHaveTextContent("Zona horaria desconocida");
    await applyLanguage("en");
    await expect.element(field()).toHaveAccessibleDescription("Unknown time zone");
  });
});
