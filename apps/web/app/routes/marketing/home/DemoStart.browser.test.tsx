import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { apiCalls, refusal } from "../../../../test/api";
import { renderWithDevice } from "../../../../test/device";
import { labelled } from "../../../../test/required";
import { ERRORS } from "@caretook/data/errors";
import { authMessages } from "~/lib/auth/authMessages";
import spanish from "../../../../../../packages/data/src/i18n/es/auth";
import { tickedAtStart } from "~/lib/marketing/demoWaitlistRecord";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";
import { DemoStart, demoStartAction } from "./DemoStart";

// The demo build's start page: one email field in the account card, one `demo.start` call, then "check
// your inbox" naming the address. The server's side (the account, the emailed link) is demo.int.test.ts's.

const open = (api: Record<string, (input: unknown) => unknown>, path: "/" | "/es" = "/") =>
  renderWithDevice({
    route: {
      path,
      // A translated page's route id starts with its language, as routes/marketing/routes.ts names them.
      id: path === "/es" ? "es/home" : "home",
      module: { default: DemoStart, clientAction: demoStartAction },
    },
    url: path,
    role: null,
    api,
  });

/** The rate limit's answer, as oRPC sends it. */
const tooManyTries = () =>
  Response.json(
    {
      json: { defined: false, code: "TOO_MANY_REQUESTS", status: 429, message: "Too many requests" },
      meta: [],
    },
    { status: 429 },
  );

const email = () => page.getByLabelText(labelled("Email"));
const submit = () => page.getByRole("button", { name: "Email me a link" });

describe("the demo's start page", () => {
  test("warns about real data and deletion, and asks only for an address (the button waits for it) and an unticked waitlist box", async () => {
    await open({});
    await expect.element(email()).toBeVisible();
    await expect.element(page.getByText(homeContent.demoStart.warning)).toBeVisible();
    expect(page.getByRole("textbox").all()).toHaveLength(1);
    await expect
      .element(page.getByRole("checkbox", { name: homeContent.demoStart.joinWaitlist }))
      .not.toBeChecked();
    await expect.element(submit()).toBeDisabled();
    await userEvent.fill(email(), "visitor.example@example.com");
    await expect.element(submit()).toBeEnabled();
  });

  test("one submit, even a double tap, calls demo.start once in the page's language and says to check the inbox", async () => {
    const calls = apiCalls();
    await open(calls.record({ "demo.start": () => ({ email: "visitor.example@example.com" }) }));
    await userEvent.fill(email(), "Visitor.Example@example.com");
    await userEvent.dblClick(submit());
    await expect.element(page.getByRole("heading", { level: 1 })).toHaveTextContent("Check your inbox");
    await expect
      .element(page.getByRole("status"))
      .toHaveTextContent(homeContent.demoStart.sent("visitor.example@example.com"));
    expect(calls.of("demo.start")).toEqual([
      { email: "Visitor.Example@example.com", language: "en", joinWaitlist: false },
    ]);
  });

  test("a ticked waitlist box sends joinWaitlist: true, and this device remembers it", async () => {
    vi.stubEnv("DEMO_BUILD", "true");
    const calls = apiCalls();
    await open(calls.record({ "demo.start": () => ({ email: "visitor.example@example.com" }) }));
    await userEvent.fill(email(), "visitor.example@example.com");
    await userEvent.click(page.getByRole("checkbox", { name: homeContent.demoStart.joinWaitlist }));
    await userEvent.click(submit());
    await expect.element(page.getByRole("heading", { level: 1 })).toHaveTextContent("Check your inbox");
    expect(calls.of("demo.start")).toEqual([
      { email: "visitor.example@example.com", language: "en", joinWaitlist: true },
    ]);
    // The app on this device then never asks them to join.
    expect(tickedAtStart()).toBe(true);
    vi.unstubAllEnvs();
  });

  test("an error from the call shows the join page's error, and the form stays", async () => {
    await open({ "demo.start": () => refusal("accessCodeService:invalid") });
    await userEvent.fill(email(), "visitor.example@example.com");
    await userEvent.click(submit());
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(ERRORS["accessCodeService:invalid"].message);
    await expect.element(email()).toBeVisible();
  });

  // The device stays in English: the error words follow the page's address, as its other words do.
  test.for([
    ["/", homeContent.demoStart, authMessages.tooManyTries, authMessages.offline],
    ["/es", homeContentEs.demoStart, spanish.text.messages.tooManyTries, spanish.text.messages.offline],
  ] as const)(
    "on %s, too many tries and offline are said in the page's language",
    async ([path, words, tooMany, offline]) => {
      let refuse = true;
      const answer = () => {
        if (!refuse) throw new TypeError("Failed to fetch");
        return tooManyTries();
      };
      await open({ "demo.start": answer }, path);
      await userEvent.fill(page.getByLabelText(labelled(words.email)), "visitor.example@example.com");
      const send = page.getByRole("button", { name: words.submit });
      await userEvent.click(send);
      await expect.element(page.getByRole("alert")).toHaveTextContent(tooMany);
      refuse = false;
      await userEvent.click(send);
      await expect.element(page.getByRole("alert")).toHaveTextContent(offline);
    },
  );
});
