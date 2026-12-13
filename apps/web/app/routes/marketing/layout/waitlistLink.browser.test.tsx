import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { apiCalls } from "../../../../test/api";
import { renderWithDevice } from "../../../../test/device";
import { labelled } from "../../../../test/required";
import * as signIn from "../../sign-in";
import { homeContent } from "../home/content";
import { homeContentEs } from "../home/content.es";
import { address, openMarketing } from "../marketingWorld";
import { MARKETING_LINKS } from "../site/pages";
import { layoutContent } from "./content";
import { layoutContentEs } from "./content.es";

// A waitlist link inside the frame opens the dialog where the visitor is, the address unchanged; it
// stays a real link to `/#waitlist` (`/es#waitlist`), and outside the frame it only links.

const JOIN = "public.waitlist.join";
const dialog = () => document.getElementById(homeContent.waitlist.id)?.closest("dialog") ?? null;
const isOpen = () => dialog()?.open ?? false;

describe("a waitlist link in the frame", () => {
  test("the header's link and the page's call to action open the dialog in place and take focus back; the link keeps its address", async () => {
    const { screen } = await openMarketing("/features", { width: 1280 });
    const header = screen.getByRole("banner").getByRole("link", { name: layoutContent.header.waitlist });
    await expect.element(header).toHaveAttribute("href", "/#waitlist");
    const cta = screen.getByRole("main").getByRole("link", { name: "Join the waitlist" });
    await expect.element(cta).toHaveAttribute("href", "/#waitlist");

    for (const link of [header, cta]) {
      // A scripted click moves no focus, as a press in Safari doesn't: the link has to take it itself.
      (link.element() as HTMLElement).click();
      await expect.poll(isOpen).toBe(true);
      expect(address()).toBe("/features");
      await userEvent.keyboard("{Escape}");
      await expect.poll(isOpen).toBe(false);
      expect(address()).toBe("/features");
      await expect.element(link).toHaveFocus();
    }
  });

  test("with Cmd held the click is left to the browser, not taken to open the dialog", async () => {
    const { screen } = await openMarketing("/features", { width: 1280 });
    const link = screen.getByRole("banner").getByRole("link", { name: layoutContent.header.waitlist });
    // The browser's own new tab is out of this test's reach: stop it, once the link and the router
    // have had the click, and note whether either had taken it.
    let taken: boolean | undefined;
    const stop = (event: Event) => {
      taken = event.defaultPrevented;
      event.preventDefault();
    };
    document.addEventListener("click", stop);
    try {
      link
        .element()
        .dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true }));
    } finally {
      document.removeEventListener("click", stop);
    }
    expect(taken).toBe(false);
  });

  test("on the Spanish FAQ the header link opens it, and a signup carries that page as its source", async () => {
    const calls = apiCalls();
    const { screen } = await openMarketing("/es/faq", {
      width: 1280,
      api: calls.record({ [JOIN]: () => ({ ok: true }) }),
    });
    const link = screen.getByRole("banner").getByRole("link", { name: layoutContentEs.header.waitlist });
    await expect.element(link).toHaveAttribute("href", "/es#waitlist");
    await userEvent.click(link);
    await expect.poll(isOpen).toBe(true);
    expect(address()).toBe("/es/faq");
    await userEvent.fill(
      screen.getByLabelText(labelled(homeContentEs.waitlist.form.email.label)),
      "robin+wl@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: homeContentEs.waitlist.form.submit }));
    await expect
      .element(screen.getByRole("status").getByText(homeContentEs.waitlist.form.thanks.heading))
      .toBeVisible();
    const [sent] = calls.of(JOIN) as { source: { page: string } }[];
    expect(sent?.source.page).toBe("/es/faq");
  });
});

describe("a waitlist link outside the frame", () => {
  test("the sign-in page's header link goes to /#waitlist", async () => {
    const device = await renderWithDevice({
      route: [
        { path: "/sign-in", module: signIn },
        { path: "/", module: { default: () => <p>Home stand-in</p> } },
      ],
      url: "/sign-in",
      role: null,
      api: { "/api/auth/get-session": () => null },
    });
    const link = page.getByRole("banner").getByRole("link", { name: layoutContent.header.waitlist });
    await expect.element(link).toHaveAttribute("href", MARKETING_LINKS.waitlist);
    await userEvent.click(link);
    // The device reports the path only: the link left the page for home, with no dialog there.
    await expect.poll(() => device.location()).toBe("/");
    expect(isOpen()).toBe(false);
  });
});
