import type { SubmitGuard } from "../sections/PublicForm";

import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { apiCalls } from "../../../../test/api";
import { fixClock } from "../../../../test/found";
import { address, goBack, goTo, openMarketing } from "../marketingWorld";
import { waitlistSource } from "../sections/forms";
import { usePublicForm } from "../sections/PublicForm";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";
import { labelled } from "../../../../test/required";
import { HONEYPOT_FIELD, MIN_FORM_MS } from "@caretook/data/domain";

// The waitlist dialog on one device: when the address opens and closes it,
// with focus and the query, what a submit sends (the fields, the page and its UTM parameters, the
// honeypot and the time on the page), the polite thanks in place of the form,
// and a field error linked to its field. What the server does with it (one
// entry per email in any case, nothing stored for a honeypot or a too-fast
// submit, the rate limit) is packages/api/src/marketing/publicForms.int.test.ts's;
// one real join through the server stays in the browser check.

const copy = homeContent.waitlist.form;
const JOIN = "public.waitlist.join";

const box = () => document.getElementById(homeContent.waitlist.id);
const dialog = () => box()?.closest("dialog") ?? null;
const isOpen = () => dialog()?.open ?? false;
const holdsFocus = () => !!box()?.contains(document.activeElement);

/** A page with the waitlist's dialog open, from the address. */
const openWaitlist = async (
  at = "/#waitlist",
  options: Parameters<typeof openMarketing>[1] = {},
): ReturnType<typeof openMarketing> => {
  const device = await openMarketing(at, options);
  await expect.poll(isOpen).toBe(true);
  return device;
};

/** Set a field as typing would, through the native setter: the honeypot is out of reach of a click. */
const setField = (name: string, value: string) => {
  const input = box()?.querySelector<HTMLInputElement>(`[name="${name}"]`);
  if (!input) throw new Error(`no ${name} field`);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

/** An oRPC input-validation refusal, as the server sends one. */
const invalid = (issues: { path: string[]; message: string }[]) =>
  Response.json(
    {
      json: {
        defined: false,
        code: "BAD_REQUEST",
        status: 400,
        message: "Input validation failed",
        data: { issues },
      },
      meta: [],
    },
    { status: 400 },
  );

describe("the waitlist dialog", () => {
  test("/es?utm_source=x#waitlist opens it with focus inside; the button and Escape close it and take the hash away, not the query", async () => {
    const [at, left, words] = ["/es?utm_source=x#waitlist", "/es?utm_source=x", homeContentEs.waitlist];
    const { screen } = await openWaitlist(at);
    await expect.element(screen.getByRole("dialog", { name: words.heading })).toBeVisible();
    await expect.poll(holdsFocus).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: words.close }));
    await expect.poll(address).toBe(left);
    expect(isOpen()).toBe(false);

    await goTo(at);
    await expect.poll(isOpen).toBe(true);
    await expect.poll(holdsFocus).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(address).toBe(left);
    expect(isOpen()).toBe(false);
  });

  test("going to another address closes it, and that address stays; Back opens it again", async () => {
    await openWaitlist();
    await goTo("/faq#waitlist-questions");
    await expect.poll(isOpen).toBe(false);
    expect(address()).toBe("/faq#waitlist-questions");
    await goBack();
    await expect.poll(isOpen).toBe(true);
    expect(address()).toBe("/#waitlist");
  });

  test("the form is there from the load: a wait before opening it counts, and the email alone is enough; reopened, it keeps the thanks", async () => {
    fixClock();
    const calls = apiCalls();
    const { screen } = await openMarketing("/", { api: calls.record({ [JOIN]: () => ({ ok: true }) }) });
    expect(box()?.querySelector("form")).not.toBeNull();
    expect(isOpen()).toBe(false);
    vi.setSystemTime(Date.now() + MIN_FORM_MS + 500);
    await goTo("/#waitlist");
    await expect.poll(isOpen).toBe(true);
    await userEvent.fill(screen.getByLabelText(labelled(copy.email.label)), "robin+wl@example.com");
    await userEvent.click(screen.getByRole("button", { name: copy.submit }));
    const thanks = screen.getByRole("status").getByText(copy.thanks.heading);
    await expect.element(thanks).toBeVisible();
    const [sent] = calls.of(JOIN) as Record<string, unknown>[];
    expect(sent).toMatchObject({
      email: "robin+wl@example.com",
      firstName: "",
      caringFor: "",
      heardFrom: "",
    });
    expect(sent?.elapsedMs).toBeGreaterThanOrEqual(MIN_FORM_MS);

    await userEvent.keyboard("{Escape}");
    await expect.poll(address).toBe("/");
    await goTo("/#waitlist");
    await expect.element(thanks).toBeVisible();
    expect(box()?.querySelector("form")).toBeNull();
  });
});

describe("the waitlist dialog's size", () => {
  /** The screen's width less the gutter kept for a desktop scrollbar (a phone has none). */
  const across = () => dialog()?.getBoundingClientRect().width ?? 0;
  /** The box's place, and whether what is in it scrolls. */
  const fit = () => {
    const el = box();
    if (!el) throw new Error("no waitlist dialog");
    const { left, top, width, height } = el.getBoundingClientRect();
    return { left, top, width, height, scrolls: el.scrollHeight > el.clientHeight };
  };

  // An iPhone 17 at the height Safari leaves with its bars showing, in Spanish: the longest words in the least room.
  test("/es#waitlist at 402x700 covers the screen and doesn't scroll", async () => {
    const height = 700;
    await openWaitlist("/es#waitlist", { width: 402, height });
    await expect.poll(fit).toEqual({ left: 0, top: 0, width: across(), height, scrolls: false });
  });

  test("on a desktop it's a centred box", async () => {
    await openWaitlist("/#waitlist", { width: 1280, height: 900 });
    const { left, top, width, height } = fit();
    expect(width).toBeLessThan(640);
    expect(height).toBeLessThan(900);
    expect(left).toBeCloseTo((across() - width) / 2, 0);
    expect(top).toBeCloseTo((900 - height) / 2, 0);
  });
});

describe("the waitlist form", () => {
  test("joining sends what was typed with the page, the empty honeypot and the time on the page, then thanks politely", async () => {
    fixClock();
    const calls = apiCalls();
    const { screen } = await openWaitlist("/#waitlist", {
      api: calls.record({ [JOIN]: () => ({ ok: true }) }),
    });
    await userEvent.fill(screen.getByLabelText(labelled(copy.email.label)), "robin+wl@example.com");
    await userEvent.fill(screen.getByLabelText(copy.firstName.label, { exact: false }), "Robin");
    await userEvent.selectOptions(screen.getByLabelText(copy.caringFor.label, { exact: false }), "parent");
    await userEvent.fill(screen.getByLabelText(copy.heardFrom.label, { exact: false }), "A friend");
    vi.setSystemTime(Date.now() + MIN_FORM_MS + 500);
    await userEvent.click(screen.getByRole("button", { name: copy.submit }));

    const thanks = screen.getByRole("status").filter({ hasText: copy.thanks.heading });
    await expect.element(thanks.getByText(copy.thanks.heading)).toBeVisible();
    await expect.element(thanks).toHaveAttribute("aria-live", "polite");
    expect(box()?.querySelector("form"), "the thanks replaces the form").toBeNull();
    const [sent, ...more] = calls.of(JOIN) as Record<string, unknown>[];
    expect(more).toHaveLength(0);
    expect(sent).toMatchObject({
      email: "robin+wl@example.com",
      firstName: "Robin",
      caringFor: "parent",
      heardFrom: "A friend",
      source: waitlistSource(window.location.pathname, window.location.search),
      [HONEYPOT_FIELD]: "",
    });
    expect(sent?.elapsedMs).toBeGreaterThanOrEqual(MIN_FORM_MS);
  });

  test("a filled honeypot and a fast submit go to the server as they are, for it to judge, and are thanked", async () => {
    const calls = apiCalls();
    const { screen } = await openWaitlist("/#waitlist", {
      api: calls.record({ [JOIN]: () => ({ ok: true }) }),
    });
    await userEvent.fill(screen.getByLabelText(labelled(copy.email.label)), "bot+wl@example.com");
    setField(HONEYPOT_FIELD, "https://spam.example");
    await userEvent.click(screen.getByRole("button", { name: copy.submit }));
    await expect.element(screen.getByRole("status").getByText(copy.thanks.heading)).toBeVisible();
    const [sent] = calls.of(JOIN) as Record<string, unknown>[];
    expect(sent).toMatchObject({ [HONEYPOT_FIELD]: "https://spam.example" });
    expect(sent?.elapsedMs).toBeLessThan(MIN_FORM_MS);
  });

  test("a field error is linked to its labelled field, which gets focus, under the form's alert", async () => {
    const message = "Enter an email address like name@example.com.";
    const { screen } = await openWaitlist("/#waitlist", {
      api: { [JOIN]: () => invalid([{ path: ["email"], message }]) },
    });
    const email = screen.getByLabelText(labelled(copy.email.label));
    await userEvent.fill(email, "not-an-email");
    await userEvent.click(screen.getByRole("button", { name: copy.submit }));

    await expect.element(screen.getByText(message)).toBeVisible();
    await expect.element(email).toHaveAttribute("aria-invalid", "true");
    await expect.element(email).toHaveAccessibleDescription(message);
    await expect.element(email).toHaveFocus();
    await expect.element(screen.getByRole("alert")).toBeVisible();
  });

  test("a press on the submit while it's sending keeps the focus and sends nothing more", async () => {
    const calls = apiCalls();
    let answer = () => {};
    const answered = new Promise<{ ok: true }>((resolve) => (answer = () => resolve({ ok: true })));
    const { screen } = await openWaitlist("/#waitlist", { api: calls.record({ [JOIN]: () => answered }) });
    await userEvent.fill(screen.getByLabelText(labelled(copy.email.label)), "robin+wl@example.com");
    await userEvent.click(screen.getByRole("button", { name: copy.submit }));
    const sending = screen.getByRole("button", { name: copy.sending });
    await expect.element(sending).toHaveAttribute("aria-disabled", "true");
    const el = sending.element();
    let presses = 0;
    el.addEventListener("click", () => presses++);
    // Real presses, not waiting for the button to be enabled.
    await userEvent.click(sending, { force: true });
    await userEvent.click(sending, { force: true });
    expect(presses).toBe(2);
    expect(document.activeElement).toBe(el);
    answer();
    await expect.element(screen.getByRole("status").getByText(copy.thanks.heading)).toBeVisible();
    expect(calls.of(JOIN)).toHaveLength(1);
  });
});

describe("a prerendered form", () => {
  test("counts the time the page was there before its code, in whole ms as the API takes them", async () => {
    const sent = vi.fn<(guard: SubmitGuard) => void>();
    const Form = () => (
      <form onSubmit={usePublicForm((_, guard) => Promise.resolve(sent(guard)), "en").onSubmit}>
        <button>Send</button>
      </form>
    );
    // A browser's clock gives fractions of a ms.
    const clock = vi.spyOn(performance, "now").mockReturnValue(MIN_FORM_MS + 0.3);
    const host = document.createElement("div");
    host.innerHTML = renderToString(<Form />);
    document.body.append(host);
    const root = hydrateRoot(host, <Form />);
    try {
      await expect
        .poll(() => {
          host.querySelector("button")?.click();
          return sent.mock.calls.length;
        })
        .toBeGreaterThan(0);
      const elapsed = sent.mock.calls[0]?.[0].elapsedMs;
      expect(elapsed).toBeGreaterThanOrEqual(MIN_FORM_MS);
      expect(Number.isInteger(elapsed), String(elapsed)).toBe(true);
    } finally {
      clock.mockRestore();
      root.unmount();
      host.remove();
    }
  });
});
