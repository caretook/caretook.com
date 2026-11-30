import type { i18n } from "i18next";
import { auth } from "@caretook/data/i18n";
import { afterEach, describe, expect, it, vi } from "vitest";

/** The device's text as a build has it: the module reads the mode as it loads. */
const textIn = async (production: boolean) => {
  vi.stubEnv("PROD", production);
  vi.resetModules();
  return import("./text");
};

afterEach(() => vi.unstubAllEnvs());

describe("a key with no text", () => {
  const spanish = async (text: i18n) => {
    // Spanish with one key only.
    text.addResourceBundle("es", "auth", { signIn: { heading: "Inicia sesión en Caretook" } });
    await text.changeLanguage("es");
  };

  it("shows English in production, where only the Spanish is missing", async () => {
    const { deviceText, textOf } = await textIn(true);
    await spanish(deviceText);
    const t = textOf(auth);
    expect(t("signIn.heading")).toBe("Inicia sesión en Caretook");
    expect(t("signIn.title")).toBe("Sign in · Caretook");
  });

  it("shows the key in production, where English is missing too", async () => {
    const { textOf } = await textIn(true);
    // @ts-expect-error -- not a key: the catalogs' types refuse it
    expect(textOf(auth)("no.such.key")).toBe("no.such.key");
  });

  it("throws in development and tests", async () => {
    const { textOf } = await textIn(false);
    // @ts-expect-error -- not a key: the catalogs' types refuse it
    expect(() => textOf(auth)("no.such.key")).toThrow("No text for auth:no.such.key");
  });
});
