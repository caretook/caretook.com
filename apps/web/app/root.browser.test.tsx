import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { afterEach, describe, expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { applyLanguage } from "./lib/i18n/language";
import { Layout, links } from "./root";

// The document head's install tags, on every page.

const head = () => {
  // Inside the stub, which gives Layout's <Meta>, <Links> and <Scripts> their router.
  const Stub = createRoutesStub([{ path: "/", Component: () => <Layout>{null}</Layout> }]);
  const html = renderToStaticMarkup(<Stub />);
  return new DOMParser().parseFromString(html, "text/html").head;
};

describe("the root document", () => {
  test("links the manifest once", () => {
    expect(links().filter((l) => "rel" in l && l.rel === "manifest")).toEqual([
      { rel: "manifest", href: "/site.webmanifest" },
    ]);
  });

  test("carries the web-app meta tags iOS reads", () => {
    const content = (name: string) => head().querySelector(`meta[name="${name}"]`)?.getAttribute("content");
    expect(content("mobile-web-app-capable")).toBe("yes");
    expect(content("apple-mobile-web-app-capable")).toBe("yes");
    expect(content("apple-mobile-web-app-title")).toBe("Caretook");
    expect(content("apple-mobile-web-app-status-bar-style")).toBe("default");
  });
});

describe("the document's language", () => {
  const Stub = createRoutesStub([{ path: "/", Component: () => <Layout>{null}</Layout> }]);
  const frame = document.createElement("iframe");
  afterEach(() => {
    frame.remove();
    document.documentElement.lang = "en";
  });

  test("is sent as the one on screen", async () => {
    const sent = () => /<html lang="([^"]*)"/.exec(renderToStaticMarkup(<Stub />))?.[1];
    expect(sent()).toBe("en");
    await applyLanguage("es");
    expect(sent()).toBe("es");
  });

  test("corrects a page sent in another language, and follows a switch", async () => {
    // The whole document renders into a frame's; the attribute it corrects is the page's own.
    document.body.append(frame);
    document.documentElement.lang = "es";
    const container = frame.contentDocument as unknown as HTMLElement;
    const screen = await render(<Stub />, { container, baseElement: container });
    await expect.poll(() => document.documentElement.lang).toBe("en");
    await applyLanguage("es");
    await expect.poll(() => document.documentElement.lang).toBe("es");
    await screen.unmount();
  });
});
