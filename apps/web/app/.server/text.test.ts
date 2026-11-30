import { describe, expect, it } from "vitest";
import { auth } from "@caretook/data/i18n";
import { deviceText, textOf } from "../lib/i18n/text";
import { textForRequest, withText } from "./text";

const request = (headers: Record<string, string>) =>
  new Request("https://caretook.test/sign-in", { headers });

describe("textForRequest", () => {
  it("is in the cookie's language, else the browser's, else English", () => {
    expect(textForRequest(request({ Cookie: "caretook:lang=es", "Accept-Language": "en-US" })).language).toBe(
      "es",
    );
    expect(textForRequest(request({ "Accept-Language": "fr, es-MX;q=0.8, en;q=0.5" })).language).toBe("es");
    expect(textForRequest(request({})).language).toBe("en");
  });

  it("is a new instance for each request", () => {
    expect(textForRequest(request({}))).not.toBe(textForRequest(request({})));
  });
});

describe("withText", () => {
  it("gives each render its own text, across waits, and leaves the device's alone", async () => {
    const title = async (language: string) =>
      withText(textForRequest(request({ Cookie: `caretook:lang=${language}` })), async () => {
        await new Promise((resolve) => setTimeout(resolve, language === "es" ? 5 : 1));
        return textOf(auth)("signIn.title");
      });
    expect(await Promise.all([title("es"), title("en")])).toEqual([
      "Iniciar sesión · Caretook",
      "Sign in · Caretook",
    ]);
    expect(deviceText.language).toBe("en");
  });
});
