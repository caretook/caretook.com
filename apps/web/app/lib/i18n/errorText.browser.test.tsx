import { timeZoneZSchema } from "@caretook/data/schema";
import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Field, Message } from "~/components/ui";
import { applyLanguage, readDevice } from "./language";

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

  test("is English in English", async () => {
    await render(<Form />);
    await save();
    await expect.element(field()).toHaveAccessibleDescription("Unknown time zone");
  });

  test("is Spanish in Spanish, the form's message too, and follows a switch", async () => {
    await applyLanguage("es");
    await render(<Form />);
    await save();
    await expect.element(field()).toHaveAccessibleDescription("Zona horaria desconocida");
    await expect.element(page.getByRole("alert")).toHaveTextContent("Zona horaria desconocida");
    await applyLanguage("en");
    await expect.element(field()).toHaveAccessibleDescription("Unknown time zone");
  });
});

describe("a switch that can't load its text", () => {
  test("says so, and keeps neither the page nor the device in it", async () => {
    vi.resetModules();
    vi.doMock("@caretook/data/i18n", async (original) => ({
      ...(await original<object>()),
      loadTranslations: () => Promise.reject(new TypeError("offline")),
    }));
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { chooseLanguage } = await import("./language");
    expect(await chooseLanguage("es")).toBe("failed");
    expect(readDevice().saved).toBeNull();
    quiet.mockRestore();
    vi.doUnmock("@caretook/data/i18n");
  });
});
