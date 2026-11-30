import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";
import { deviceText } from "~/lib/i18n/text";
import { AppLoading } from "./AppLoading";

// On the server, where there is no document, the start-up screen is in the request's language.

const html = () => renderToString(createElement(createRoutesStub([{ path: "/", Component: AppLoading }])));

describe("the start-up screen on the server", () => {
  it("is in English, and in Spanish when the request is", async () => {
    expect(html()).toContain("Opening Caretook…");
    await deviceText.changeLanguage("es");
    expect(html()).toContain("Abriendo Caretook…");
    await deviceText.changeLanguage("en");
  });

  it("is in English on a page written in English only", async () => {
    await deviceText.changeLanguage("es");
    const Page = createRoutesStub([{ id: "routes/dev/page", path: "/", Component: AppLoading }]);
    expect(renderToString(createElement(Page))).toContain("Opening Caretook…");
    await deviceText.changeLanguage("en");
  });
});
