import { Component, type ReactNode } from "react";
import { timeZoneZSchema } from "@caretook/data/schema";
import { auth, defineNamespace } from "@caretook/data/i18n";
import { createRoutesStub } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Field } from "~/components/ui/plain";
import { AppKit } from "~/components/ui/AppKit";
import { cacheSettings, forgetSettings } from "~/lib/app-shell/me";
import { AuthCard } from "~/routes/account/AuthCard";
import * as signIn from "~/routes/sign-in";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";
import { labelled } from "../../../test/required";
import { RichText } from "./RichText";
import { chooseLanguage } from "./chooseLanguage";
import { applyLanguage, LANGUAGE_KEY, readDevice, startLanguage } from "./language";
import { useSavedLanguage } from "./savedLanguage";
import { deviceText } from "./text";
import { useText } from "./useText";

// Nobody is signed in, and the password is always wrong.
const realFetch = window.fetch.bind(window);
beforeEach(() => {
  window.fetch = (input, init) => {
    const { pathname } = new URL(new Request(input, init).url);
    if (pathname === "/api/auth/get-session") return Promise.resolve(Response.json(null));
    if (pathname === "/api/auth/sign-in/email")
      return Promise.resolve(Response.json({ code: "INVALID_EMAIL_OR_PASSWORD" }, { status: 401 }));
    return realFetch(input, init);
  };
});
afterEach(() => {
  window.fetch = realFetch;
});

const open = (url: string) => {
  const Stub = createRoutesStub([
    {
      path: "/sign-in",
      loader: signIn.clientLoader as never,
      action: signIn.clientAction as never,
      Component: signIn.default as never,
    },
  ]);
  return render(<Stub initialEntries={[url]} />);
};

const heading = () => page.getByRole("heading", { level: 1 });
const SPANISH = "Inicia sesión en Caretook";

describe("sign-in in Spanish", () => {
  test("with the cookie set, the page is Spanish", async () => {
    document.cookie = `${LANGUAGE_KEY}=es; Path=/`;
    await startLanguage();
    await open("/sign-in");
    await expect.element(heading()).toHaveTextContent(SPANISH);
    await userEvent.fill(page.getByLabelText(labelled("Correo electrónico")), "someone@example.com");
    await userEvent.click(page.getByRole("button", { name: "Continuar" }));
    await expect.element(page.getByLabelText(labelled("Contraseña"))).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Iniciar sesión", exact: true })).toBeVisible();
    await expect.element(page.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toBeVisible();
  });

  test("the picker, outside the form, switches the page in place and keeps the choice on this device", async () => {
    await open("/sign-in");
    await userEvent.fill(page.getByLabelText(labelled("Email")), "someone@example.com");
    const picker = page.getByRole("radiogroup", { name: "Language" });
    expect(picker.element().closest("form")).toBeNull();
    await expect.element(picker.getByRole("radio", { name: "English" })).toBeChecked();
    await userEvent.click(picker.getByRole("radio", { name: "Español" }));
    await expect.element(heading()).toHaveTextContent(SPANISH);
    const inSpanish = page.getByRole("radiogroup", { name: "Idioma" });
    await expect.element(inSpanish.getByRole("radio", { name: "Español" })).toBeChecked();
    // The same page, not a reload: what was typed is still there.
    await expect
      .element(page.getByLabelText(labelled("Correo electrónico")))
      .toHaveValue("someone@example.com");
    expect(document.cookie).toContain(`${LANGUAGE_KEY}=es`);
    expect(readDevice()).toMatchObject({ saved: "es" });
  });

  test("an error from a schema is Spanish with only the public text loaded", async () => {
    // Before any test here that loads the app's text: what's loaded stays.
    await chooseLanguage("es");
    expect(deviceText.hasResourceBundle("es", "errors")).toBe(true);
    expect(deviceText.hasResourceBundle("es", "labels")).toBe(false);
    const error = timeZoneZSchema.safeParse("Nowhere").error?.issues[0]?.message;
    const Form = () => (
      <AuthCard title="Account">
        <Field label="Zone" kind="input" error={error}>
          {(control) => <input {...control} />}
        </Field>
      </AuthCard>
    );
    const Stub = createRoutesStub([{ path: "/sign-in", Component: Form }]);
    // The root's kit settings (`AppKit`), as on the real page.
    await render(
      <AppKit>
        <Stub initialEntries={["/sign-in"]} />
      </AppKit>,
    );
    await expect
      .element(page.getByRole("textbox", { name: "Zone" }))
      .toHaveAccessibleDescription("Zona horaria desconocida");
  });

  test("its second step is Spanish too", async () => {
    await applyLanguage("es");
    await open("/sign-in?step=two-factor");
    await expect.element(page.getByLabelText(labelled("Código de autenticación"))).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Usar un código de respaldo" }));
    await expect.element(page.getByLabelText(labelled("Código de respaldo"))).toBeVisible();
  });

  test("a switch changes the page in place, an error on it included", async () => {
    await open("/sign-in");
    await userEvent.fill(page.getByLabelText(labelled("Email")), "someone@example.com");
    await userEvent.click(page.getByRole("button", { name: "Continue" }));
    await userEvent.fill(page.getByLabelText(labelled("Password")), "not the password");
    await userEvent.click(page.getByRole("button", { name: "Sign in", exact: true }));
    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/^That email and password don't match an account\./);
    await applyLanguage("es");
    await expect.element(heading()).toHaveTextContent(SPANISH);
    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/^Ese correo y esa contraseña no coinciden con ninguna cuenta\./);
    // Still the password step, for the address typed.
    await expect.element(page.getByText(/^Inicias sesión como someone@example.com/)).toBeVisible();
    await expect.element(page.getByLabelText(labelled("Contraseña"))).toHaveValue("not the password");
  });
});

describe("the text of a component", () => {
  class Caught extends Component<{ children: ReactNode }, { message?: string }> {
    state: { message?: string } = {};
    static getDerivedStateFromError(error: Error) {
      return { message: error.message };
    }
    render() {
      return this.state.message ? <p role="alert">{this.state.message}</p> : this.props.children;
    }
  }

  test("a missing key throws", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    // @ts-expect-error -- not a key: the catalogs' types refuse it
    const Missing = () => <p>{useText(auth)("no.such.key")}</p>;
    await render(
      <Caught>
        <Missing />
      </Caught>,
    );
    await expect.element(page.getByRole("alert")).toHaveTextContent("No text for auth:no.such.key");
    quiet.mockRestore();
  });

  test("RichText puts a link inside its sentence", async () => {
    // A namespace of the test's own: its name and keys aren't in the catalogs, so `t` can't check them.
    const sample = defineNamespace("sample", { ask: "Read the <terms>terms</terms> first, {{name}}." });
    await render(
      <RichText
        of={sample as never}
        k={"ask" as never}
        parts={{ terms: <a href="/terms">x</a> }}
        values={{ name: "Rosa" }}
      />,
    );
    await expect.element(page.getByRole("link", { name: "terms" })).toHaveAttribute("href", "/terms");
    await expect.element(page.getByText("Read the terms first, Rosa.")).toBeVisible();
    deviceText.removeResourceBundle("en", "sample");
  });
});

describe("the account's saved language", () => {
  const Saved = () => {
    useSavedLanguage(TEST_USER.id);
    return <p>{useText(auth)("signIn.submit")}</p>;
  };
  afterEach(() => forgetSettings());

  test("shows at once when it's saved, and stays on the device", async () => {
    await render(<Saved />);
    await expect.element(page.getByText("Sign in")).toBeVisible();
    cacheSettings(TEST_USER.id, { language: "es" });
    await expect.element(page.getByText("Iniciar sesión")).toBeVisible();
    expect(readDevice()).toMatchObject({ saved: "es" });
    expect(document.cookie).toContain(`${LANGUAGE_KEY}=es`);
  });

  test("leaves the device's alone when the account has none", async () => {
    localStorage.setItem(LANGUAGE_KEY, "es");
    await startLanguage();
    await render(<Saved />);
    await expect.element(page.getByText("Iniciar sesión")).toBeVisible();
    expect(readDevice().saved).toBe("es");
  });

  test("shows in the app, whose layout follows it", async () => {
    cacheSettings(TEST_USER.id, { language: "es" });
    await renderWithDevice({ route: PROBE, url: `/app/groups/${TEST_GROUP.id}/timeline`, frame: true });
    await expect.poll(() => deviceText.language).toBe("es");
    expect(readDevice()).toMatchObject({ saved: "es" });
  });
});
