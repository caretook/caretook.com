import type * as Root from "./root";

import { createPortal } from "react-dom";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { WaysIn } from "./routes/account/WaysIn";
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
    const screen = await render(createPortal(<Stub />, frame.contentDocument as unknown as Element));
    await expect.poll(() => document.documentElement.lang).toBe("en");
    await applyLanguage("es");
    await expect.poll(() => document.documentElement.lang).toBe("es");
    await screen.unmount();
  });
});

describe("in the app's build", () => {
  afterEach(() => void vi.unstubAllEnvs());

  test("the root hands sign-in the waitlist's dialog, for Ask to join", async () => {
    vi.stubEnv("BUILD_TARGET", "native");
    // A copy of its own: the module reads the target as it loads.
    // @ts-expect-error TypeScript finds no file by a name with a query.
    const { default: App } = (await import("./root?native")) as typeof Root;
    const Stub = createRoutesStub([
      { path: "/", Component: App, children: [{ path: "sign-in", Component: WaysIn }] },
    ]);
    const screen = await render(<Stub initialEntries={["/sign-in"]} />);
    await userEvent.click(screen.getByRole("button", { name: "Ask to join" }));
    await expect.element(screen.getByRole("dialog")).toBeVisible();
  });
});
