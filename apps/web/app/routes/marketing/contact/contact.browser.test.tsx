import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { apiCalls } from "../../../../test/api";
import { fixClock } from "../../../../test/found";
import { openMarketing, scrollsSideways } from "../marketingWorld";
import { content } from "./content";
import { contentEs } from "./content.es";
import { labelled } from "../../../../test/required";
import { renderWithDevice } from "../../../../test/device";
import { HELP_SITE } from "~/lib/app-shell/helpSite";
import { applyLanguage } from "~/lib/i18n/language";
import { deviceText } from "~/lib/i18n/text";
import spanish from "../../../../../../packages/data/src/i18n/es/publicForms";
import { FORM_MESSAGES } from "../sections/forms";
import { ContactForm } from "./ContactForm";
import { HONEYPOT_FIELD, MIN_FORM_MS } from "@caretook/data/domain";

// The contact page's form on one device (moved down from marketing.spec.mjs):
// every field a person can reach has a label (the honeypot is out of the tab
// order), and a submit sends the message with the guard, then thanks politely.
// Storing it and mailing SUPPORT_EMAIL (flagged for privacy) are
// packages/api/src/marketing/publicForms.int.test.ts's; one real send through
// the server, to the dev mailbox, stays in the browser check.

const copy = content.form;
const SEND = "public.contact.send";

/** The server refusing the email, as oRPC answers a failed validation. */
const refused = () =>
  Response.json(
    {
      json: {
        defined: false,
        code: "BAD_REQUEST",
        status: 400,
        message: "Input validation failed",
        data: { issues: [{ path: ["email"], message: "Enter an email address" }] },
      },
      meta: [],
    },
    { status: 400 },
  );

/** The form alone in `language`, its send refused, submitted. */
const refusedIn = async (language: "en" | "es") => {
  const { screen } = await renderWithDevice({
    element: <ContactForm copy={copy} language={language} />,
    api: { [SEND]: refused },
  });
  await userEvent.click(screen.getByRole("button", { name: copy.submit }));
  return screen;
};

describe("the contact form", () => {
  test("every field a person can reach has a label; the honeypot is out of the tab order", async () => {
    const { screen } = await openMarketing("/contact");
    await expect.element(screen.getByRole("form")).toBeVisible();
    const form = screen.getByRole("form").element();
    const reachable = [...form.querySelectorAll<HTMLInputElement>("input, select, textarea")].filter(
      (el) => el.tabIndex !== -1,
    );
    expect(reachable.map((el) => el.name)).toEqual(["name", "email", "topic", "message"]);
    for (const el of reachable) expect(el.labels?.[0]?.textContent?.trim(), el.name).toBeTruthy();
    expect(form.querySelector<HTMLInputElement>(`[name="${HONEYPOT_FIELD}"]`)?.tabIndex).toBe(-1);
  });

  // Before any test loads Spanish onto the device: an English device has none of it.
  test("its errors are in the page's language on a device in another: a Spanish page", async () => {
    expect(deviceText.hasResourceBundle("es", "publicForms")).toBe(false);
    const screen = await refusedIn("es");
    await expect.element(screen.getByText(spanish.text.failure.invalid)).toBeVisible();
    await expect.element(screen.getByRole("textbox", { name: labelled(copy.email.label) })).toHaveFocus();
    expect(screen.getByText("Enter an email address").query()).toBeNull();
  });

  test("its errors are in the page's language on a device in another: an English page", async () => {
    await applyLanguage("es");
    const screen = await refusedIn("en");
    await expect.element(screen.getByText(FORM_MESSAGES.invalid)).toBeVisible();
    await expect.element(screen.getByText("Enter an email address")).toBeVisible();
  });

  test("sending passes the message and the guard, then thanks politely in place of the form", async () => {
    fixClock();
    const calls = apiCalls();
    const { screen } = await openMarketing("/contact", {
      api: calls.record({ [SEND]: () => ({ ok: true }) }),
    });
    await userEvent.fill(screen.getByLabelText(labelled(copy.name.label)), "Robin Example");
    await userEvent.fill(screen.getByLabelText(labelled(copy.email.label)), "robin+contact@example.com");
    await userEvent.selectOptions(screen.getByLabelText(labelled(copy.topic.label)), "privacy");
    await userEvent.fill(screen.getByLabelText(labelled(copy.message.label)), "Please delete my data.");
    vi.setSystemTime(Date.now() + MIN_FORM_MS + 500);
    await userEvent.click(screen.getByRole("button", { name: copy.submit }));

    const thanks = screen.getByRole("status");
    await expect.element(thanks.getByText(copy.thanks.heading)).toBeVisible();
    await expect.element(thanks).toHaveAttribute("aria-live", "polite");
    await expect.element(screen.getByRole("form")).not.toBeInTheDocument();
    const [sent, ...more] = calls.of(SEND) as Record<string, unknown>[];
    expect(more).toHaveLength(0);
    expect(sent).toMatchObject({
      name: "Robin Example",
      email: "robin+contact@example.com",
      topic: "privacy",
      message: "Please delete my data.",
      [HONEYPOT_FIELD]: "",
    });
    expect(sent?.elapsedMs).toBeGreaterThanOrEqual(MIN_FORM_MS);
  });
});

// Last: the Spanish page loads Spanish onto the device, which a test above needs absent.
test.each([
  ["/contact", content],
  ["/es/contact", contentEs],
])("%s links the help site in a note and fits at 320", async (url, words) => {
  const { screen } = await openMarketing(url, { width: 320 });
  const name = words.notes.find((note) => note.help)!.help!.link;
  const link = screen.getByRole("main").getByRole("link", { name, exact: false });
  await expect.element(link).toBeVisible();
  await expect.element(link).toHaveAttribute("href", HELP_SITE);
  expect(scrollsSideways()).toBe(false);
});
