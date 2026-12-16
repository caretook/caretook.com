import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { apiCalls, refusal } from "../../../../test/api";
import { renderWithDevice } from "../../../../test/device";
import { labelled } from "../../../../test/required";
import { ERRORS } from "@caretook/data/errors";
import { authMessages } from "~/lib/auth/authMessages";
import { homeContent } from "./content";
import { DemoStart, demoStartAction } from "./DemoStart";

// The demo build's start page: one email field in the account card, one `demo.start` call, then "check
// your inbox" naming the address. The server's side (the account, the emailed link) is demo.int.test.ts's.

const open = (api: Record<string, (input: unknown) => unknown>) =>
  renderWithDevice({
    route: { path: "/", module: { default: DemoStart, clientAction: demoStartAction } },
    url: "/",
    role: null,
    api,
  });

const email = () => page.getByLabelText(labelled("Email"));
const submit = () => page.getByRole("button", { name: "Email me a link" });

describe("the demo's start page", () => {
  test("asks only for an address: no acceptance box, and the button waits for one", async () => {
    await open({});
    await expect.element(email()).toBeVisible();
    expect(page.getByRole("textbox").all()).toHaveLength(1);
    expect(page.getByRole("checkbox").all()).toHaveLength(0);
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
    expect(calls.of("demo.start")).toEqual([{ email: "Visitor.Example@example.com", language: "en" }]);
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

  test("offline, it says it couldn't reach Caretook", async () => {
    await open({});
    await userEvent.fill(email(), "visitor.example@example.com");
    await userEvent.click(submit());
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
  });
});
