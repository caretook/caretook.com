import type { DeviceRoute } from "../../../../test/device";

import { useEffect, useLayoutEffect } from "react";
import { useRevalidator } from "react-router";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { apiCalls, refusal } from "../../../../test/api";
import { renderWithDevice } from "../../../../test/device";
import { ERRORS } from "@caretook/data/errors";
import { authMessages } from "~/lib/auth/authMessages";
import { SIGN_IN_ANSWER_MS } from "~/lib/auth/signInLimit";
import { sessionEpoch } from "~/lib/auth/sessionEpoch";
import { CLOSED_CODE } from "./joinPage";
import * as join from "./route";
import { OTHER_USER, sessionOf } from "../../app/settings/account/sessionWorld";
import { labelled } from "../../../../test/required";

// `/join/:code` (groups.mjs steps 1, 1b and 3, on the test device): a code
// that can't be used says so plainly with no form; offline it offers Try
// again; signed in it points at New care group; signed out it's the
// two-step form whose one `accessCode.signUp` call carries the account and
// the group, then the confirmation email and /verify-email. A refusal opens
// the step it's about. The server's side (the account, group and
// redemption in one go, refused codes creating nothing, an existing
// address answered like a new one and emailed) is
// packages/api/src/groups.int.test.ts's; the whole sign-up through the
// emailed link to the new group's timeline is invites.mjs's step 13.

const CODE = "CARE-DEMO-0001";
/** Loads the page's data again, as anything in the app may. */
let reload: () => Promise<void>;
/** The loaded data the page last showed: a new object for each load. */
let onScreen: unknown;
function ReloadProbe({ loaded }: { loaded: unknown }) {
  const { revalidate } = useRevalidator();
  useLayoutEffect(() => {
    onScreen = loaded;
  }, [loaded]);
  useEffect(() => {
    reload = revalidate;
  }, [revalidate]);
  return null;
}
const joinWithReload = {
  ...join,
  default: (props: Parameters<typeof join.default>[0]) => (
    <>
      <join.default {...props} />
      <ReloadProbe loaded={props.loaderData} />
    </>
  ),
};

const ROUTES: DeviceRoute[] = [
  { path: "/join/:code", module: joinWithReload },
  // On through the passkey offer after the new account signs in (B-3117).
  { path: "/passkey-offer", module: { default: () => <h1>Set up a passkey</h1> } },
  {
    path: "/verify-email",
    module: {
      default: () => (
        <main>
          <h1>Confirm your email</h1>
        </main>
      ),
    },
  },
];

const open = (api: Record<string, (input: unknown) => unknown>, code = CODE, more: DeviceRoute[] = []) =>
  renderWithDevice({ route: [...ROUTES, ...more], url: `/join/${code}`, role: null, api });

const serverError = () =>
  Response.json(
    {
      json: { defined: false, code: "INTERNAL_SERVER_ERROR", status: 500, message: "Down", data: {} },
      meta: [],
    },
    { status: 500 },
  );

const usable = {
  "accessCode.preview": () => ({ state: "usable", code: CODE }),
  // Asked on loading and again before signing up: nobody is signed in.
  "/api/auth/get-session": () => null,
};
const heading = () => page.getByRole("heading", { level: 1 });
const step = () => document.querySelector<HTMLElement>("[data-join-form]")?.dataset.joinForm;
const field = (label: string) => page.getByLabelText(labelled(label));
const legalBox = () => page.getByRole("checkbox", { name: /13 or older/ });

/** Fill the account step and press Continue. */
const fillAccount = async (email = "rose.example@example.com", password = "a long fictional passphrase") => {
  await userEvent.fill(field("Your name"), "Rose Example");
  await userEvent.fill(field("Email"), email);
  await userEvent.fill(field("Password"), password);
  await userEvent.fill(field("Password again"), password);
  await userEvent.click(page.getByRole("button", { name: "Continue" }));
};

describe("/join/:code", () => {
  // Every state's own words are joinPage.test.ts's; two states show the page wires them.
  test("a code that can't be used says why, plainly, with no form and a Sign in link", async () => {
    for (const state of ["expired", "unavailable"] as const) {
      const device = await open({ "accessCode.preview": () => ({ state }) }, "CARE-ZZZZ-ZZZZ");
      await expect.element(heading()).toHaveTextContent(CLOSED_CODE[state].title);
      expect(document.querySelector<HTMLElement>("[data-code-state]")?.dataset.codeState).toBe(state);
      expect(document.querySelector("[data-join-form]")).toBeNull();
      await expect.element(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
      await device.screen.unmount();
    }
  });

  test("a code the server calls malformed is not valid", async () => {
    await open({ "accessCode.preview": () => refusal("accessCodeService:invalid") }, "hello");
    await expect.element(heading()).toHaveTextContent(CLOSED_CODE.notFound.title);
  });

  test("a server error on the first load is the error page's, with no form", async () => {
    const ErrorBoundary = () => <p data-error-page="">Something went wrong</p>;
    await renderWithDevice({
      route: [{ path: "/join/:code", module: { ...join, ErrorBoundary } }],
      url: `/join/${CODE}`,
      role: null,
      api: { ...usable, "accessCode.preview": serverError },
    });
    await expect.poll(() => document.querySelector("[data-error-page]")).not.toBeNull();
    expect(document.querySelector("[data-join-form]")).toBeNull();
  });

  test("offline, it says it couldn't reach Caretook and offers Try again", async () => {
    await open({});
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    await expect
      .element(page.getByRole("link", { name: "Try again" }))
      .toHaveAttribute("href", `/join/${CODE}`);
  });

  test("signed in, it says no code is needed and links to New care group", async () => {
    await open({
      ...usable,
      "/api/auth/get-session": () => ({ user: { email: "robin@example.com" }, session: {} }),
    });
    await expect.element(page.getByText("robin@example.com")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "New care group" }))
      .toHaveAttribute("href", "/app/groups/new");
  });

  test("two steps: the account, then who you care for; one signUp call, the confirmation email, then /verify-email", async () => {
    const calls = apiCalls();
    const device = await open(
      calls.record({
        ...usable,
        "accessCode.signUp": () => ({ email: "rose.example@example.com", verified: false }),
        "/api/auth/send-verification-email": () => ({ status: true }),
      }),
    );
    await expect.poll(step).toBe("account");
    // A password manager can read the form: username, new password, one form, a real submit (B-666).
    await expect.element(field("Email")).toHaveAttribute("autocomplete", "username");
    await expect.element(field("Password")).toHaveAttribute("autocomplete", "new-password");
    await expect.element(field("Password again")).toHaveAttribute("autocomplete", "new-password");

    // Continue checks the account step's fields first.
    await userEvent.click(page.getByRole("button", { name: "Continue" }));
    expect(step()).toBe("account");

    await fillAccount();
    await expect.poll(step).toBe("recipient");
    await userEvent.fill(field("Their name"), "Rose Example");
    await userEvent.fill(field("What you call them"), "Nana");
    await expect.element(field("Group name")).toHaveAttribute("placeholder", "Nana's care");
    const form = document.querySelector("[data-join-form]");
    for (const name of ["email", "password", "confirm"]) {
      expect(form?.querySelector(`input[name="${name}"]`)).not.toBeNull();
    }
    expect(form?.querySelector('button[type="submit"]')).toBe(
      page.getByRole("button", { name: "Create care group" }).element(),
    );
    // The three legal links open in a new tab, and the form keeps what was typed.
    for (const [name, href] of [
      ["Terms", "/terms"],
      ["Privacy Policy", "/privacy"],
      ["Consumer Health Data Privacy Policy", "/health-data-privacy"],
    ] as const) {
      const link = page.getByRole("link", { name, exact: true });
      await expect.element(link).toHaveAttribute("href", href);
      await expect.element(link).toHaveAttribute("target", "_blank");
      await expect.element(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    await expect.element(field("Their name")).toHaveValue("Rose Example");
    await userEvent.click(legalBox());

    // Back keeps what was typed.
    await userEvent.click(page.getByRole("button", { name: "Back" }));
    await expect.element(field("Email")).toHaveValue("rose.example@example.com");
    await userEvent.click(page.getByRole("button", { name: "Continue" }));

    await userEvent.click(page.getByRole("button", { name: "Create care group" }));
    await expect
      .poll(device.location)
      .toBe("/verify-email?email=rose.example%40example.com&next=%2Fpasskey-offer");
    expect(calls.of("accessCode.signUp")).toEqual([
      {
        code: CODE,
        name: "Rose Example",
        email: "rose.example@example.com",
        password: "a long fictional passphrase",
        group: {
          recipientName: "Rose Example",
          preferredName: "Nana",
          groupName: "",
          // A new group starts in the zone of the device creating it.
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
        legal: true,
        // Refused if anyone has signed in since the question.
        forNobody: true,
      },
    ]);
    // The confirmation link goes on through the passkey offer (B-3117) to /app, which opens the only group.
    expect(calls.of("/api/auth/send-verification-email")).toEqual([
      { email: "rose.example@example.com", callbackURL: "/passkey-offer" },
    ]);
  });

  test("a waitlist invite's verified account signs straight in and opens /app, with no confirmation email (B-3103)", async () => {
    const calls = apiCalls();
    const device = await open(
      calls.record({
        ...usable,
        "accessCode.signUp": () => ({ email: "rose.example@example.com", verified: true }),
        "/api/auth/sign-in/email": () => ({ user: { email: "rose.example@example.com" } }),
      }),
    );
    await fillAccount();
    await userEvent.fill(field("Their name"), "Rose Example");
    await userEvent.click(legalBox());
    await userEvent.click(page.getByRole("button", { name: "Create care group" }));
    await expect.poll(device.location).toBe("/passkey-offer");
    expect(calls.of("/api/auth/sign-in/email")).toEqual([
      { email: "rose.example@example.com", password: "a long fictional passphrase" },
    ]);
    expect(calls.of("/api/auth/send-verification-email")).toEqual([]);
  });

  test("a server that never answers the verified account's sign-in: on to the sign-in page, the request called off", async () => {
    const device = await open(
      {
        ...usable,
        "accessCode.signUp": () => ({ email: "rose.example@example.com", verified: true }),
      },
      undefined,
      [{ path: "/sign-in", module: { default: () => <h1>Sign in</h1> } }],
    );
    const answering = window.fetch.bind(window);
    onTestFinished(() => void (window.fetch = answering));
    let signal: AbortSignal | null | undefined;
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.endsWith("/api/auth/sign-in/email")) return answering(input, init);
      signal = init?.signal;
      return new Promise(() => {});
    };
    const wait = window.setTimeout.bind(window);
    const timers = vi
      .spyOn(window, "setTimeout")
      .mockImplementation(((run: () => void, ms?: number, ...rest: []) =>
        wait(run, ms === SIGN_IN_ANSWER_MS ? 50 : ms, ...rest)) as typeof window.setTimeout);
    onTestFinished(() => timers.mockRestore());
    await fillAccount();
    await userEvent.fill(field("Their name"), "Rose Example");
    await userEvent.click(legalBox());
    await userEvent.click(page.getByRole("button", { name: "Create care group" }));
    await expect.poll(device.location).toBe("/sign-in");
    expect(signal?.aborted).toBe(true);
  });

  test("a verified account whose sign-in is refused goes to the sign-in page", async () => {
    const calls = apiCalls();
    const device = await open(
      calls.record({
        ...usable,
        "accessCode.signUp": () => ({ email: "rose.example@example.com", verified: true }),
        "/api/auth/sign-in/email": () => Response.json({ code: "UNAUTHORIZED" }, { status: 401 }),
      }),
      undefined,
      [{ path: "/sign-in", module: { default: () => <h1>Sign in</h1> } }],
    );
    await fillAccount();
    await userEvent.fill(field("Their name"), "Rose Example");
    await userEvent.click(legalBox());
    await userEvent.click(page.getByRole("button", { name: "Create care group" }));
    await expect.poll(device.location).toBe("/sign-in");
    expect(calls.of("/api/auth/send-verification-email")).toEqual([]);
  });

  test("refused, the form stays: without the box, passwords that differ, then a code used up meanwhile", async () => {
    const calls = apiCalls();
    let signUp: () => unknown = () => ({ email: "x@example.com", verified: false });
    const device = await open(calls.record({ ...usable, "accessCode.signUp": () => signUp() }));
    const create = () => userEvent.click(page.getByRole("button", { name: "Create care group" }));

    // Passwords that differ pass Continue; without the box Create can't be submitted.
    await userEvent.fill(field("Your name"), "Rose Example");
    await userEvent.fill(field("Email"), "rose.example@example.com");
    await userEvent.fill(field("Password"), "a long fictional passphrase");
    await userEvent.fill(field("Password again"), "a different passphrase");
    await userEvent.click(page.getByRole("button", { name: "Continue" }));
    await userEvent.fill(field("Their name"), "Rose Example");
    await create();
    await expect.element(legalBox()).not.toBeChecked();
    expect(document.querySelector<HTMLInputElement>("[data-legal-box]")?.validity.valueMissing).toBe(true);
    expect(calls.of("accessCode.signUp")).toEqual([]);
    expect(device.location()).toBe(`/join/${CODE}`);

    // With the box, the passwords that don't match are refused on the account step, before any call.
    await userEvent.click(legalBox());
    await create();
    await expect.poll(step).toBe("account");
    await expect.element(page.getByRole("alert").first()).toBeVisible();
    expect(calls.of("accessCode.signUp")).toEqual([]);

    // A code used up meanwhile is refused with the server's message.
    signUp = () => refusal("accessCodeService:unusable");
    await userEvent.fill(field("Password again"), "a long fictional passphrase");
    await userEvent.click(page.getByRole("button", { name: "Continue" }));
    await expect.poll(step).toBe("recipient");
    if (!legalBox().element().matches(":checked")) await userEvent.click(legalBox());
    await create();
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(ERRORS["accessCodeService:unusable"].message);
    expect(device.location()).toBe(`/join/${CODE}`);
    await expect.element(field("Their name")).toHaveValue("Rose Example");
  });

  test("offline at Create, it says so and keeps the form", async () => {
    const device = await open({ ...usable });
    await fillAccount();
    await userEvent.fill(field("Their name"), "Rose Example");
    await userEvent.click(legalBox());
    await userEvent.click(page.getByRole("button", { name: "Create care group" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    expect(device.location()).toBe(`/join/${CODE}`);
  });
});

describe("Create care group on a stale tab, someone signed in since the page was shown signed out", () => {
  const shownStep = () =>
    document.querySelector<HTMLElement>("[data-join-form]:not([hidden])")?.dataset.joinForm;
  const create = () => userEvent.click(page.getByRole("button", { name: "Create care group" }));
  /** The person comes back to this tab from another. */
  const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));

  /** Both steps filled in, signed out; `world` is what the server answers from then on. */
  const filled = async (api: Record<string, (input: unknown) => unknown> = {}) => {
    const calls = apiCalls();
    const world = { session: () => null as unknown, preview: usable["accessCode.preview"] as () => unknown };
    const device = await open(
      calls.record({
        "accessCode.signUp": () => ({ email: "rose.example@example.com", verified: false }),
        "/api/auth/send-verification-email": () => ({ status: true }),
        "accessCode.preview": () => world.preview(),
        "/api/auth/get-session": () => world.session(),
        ...api,
      }),
    );
    await fillAccount();
    await userEvent.fill(field("Their name"), "Rose Example");
    await userEvent.fill(field("Group name"), "Garden care");
    await userEvent.click(legalBox());
    return { calls, device, world };
  };
  const nothingMade = ({ calls, device }: Awaited<ReturnType<typeof filled>>) => {
    expect(calls.of("accessCode.signUp")).toEqual([]);
    expect(calls.of("/api/auth/send-verification-email")).toEqual([]);
    for (const path of ["/api/auth/sign-in/email", "/api/auth/sign-out"]) expect(calls.of(path)).toEqual([]);
    expect(device.location()).toBe(`/join/${CODE}`);
  };
  const input = (name: string) =>
    document.querySelector<HTMLInputElement>(`[data-join-form] input[name="${name}"]`);
  const passwords = () => ["password", "confirm"].map((name) => input(name)?.value);
  const TYPED = "a long fictional passphrase";
  /** Never hidden: everything as it was typed. */
  const asTyped = async () => {
    await expect.poll(shownStep).toBe("recipient");
    await expect.element(field("Their name")).toHaveValue("Rose Example");
    await expect.element(field("Group name")).toHaveValue("Garden care");
    await expect.element(legalBox()).toBeChecked();
    expect(passwords()).toEqual([TYPED, TYPED]);
  };
  /** Hidden since: everything but the passwords, which the form asks for before it goes on. */
  const askedAgain = async () => {
    await expect.poll(shownStep).toBe("account");
    await expect.element(field("Your name")).toHaveValue("Rose Example");
    await expect.element(field("Email")).toHaveValue("rose.example@example.com");
    expect(passwords()).toEqual(["", ""]);
    await userEvent.click(page.getByRole("button", { name: "Continue" }));
    expect(shownStep()).toBe("account");
    expect(input("password")?.validity.valueMissing).toBe(true);
    expect(document.activeElement).toBe(input("password"));
    await userEvent.fill(field("Password"), TYPED);
    await userEvent.fill(field("Password again"), TYPED);
    await userEvent.click(page.getByRole("button", { name: "Continue" }));
    await asTyped();
  };
  const refused = async () => {
    const opened = await filled();
    opened.world.session = () => sessionOf(OTHER_USER);
    await create();
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    return opened;
  };
  const asOther = async () => {
    await expect
      .element(page.getByRole("link", { name: "New care group" }))
      .toHaveAttribute("href", "/app/groups/new");
    await expect.element(page.getByRole("button", { name: "Create care group" })).not.toBeInTheDocument();
    expect(shownStep()).toBeUndefined();
    // Behind their view: what was typed and the step, with no password.
    expect(step()).toBe("recipient");
    expect(passwords()).toEqual(["", ""]);
    expect(input("name")?.value).toBe("Rose Example");
    expect(input("email")?.value).toBe("rose.example@example.com");
    expect(input("recipientName")?.value).toBe("Rose Example");
  };

  test("nothing is made, and the page says who is signed in; once they're out, what was typed is there and the password is asked for", async () => {
    const opened = await refused();
    await asOther();
    nothingMade(opened);

    opened.world.session = () => null;
    comeBack();
    await askedAgain();
    nothingMade(opened);

    await create();
    await expect
      .poll(opened.device.location)
      .toBe("/verify-email?email=rose.example%40example.com&next=%2Fpasskey-offer");
    expect(opened.calls.of("accessCode.signUp")).toHaveLength(1);
  });

  /** Signed in between the page's question and the call: the server refuses it, as it does any session. */
  const refusedAtTheCall = async (then: () => unknown) => {
    let calls = 0;
    const opened = await filled({
      "accessCode.signUp": () => {
        if (calls++) return { email: "rose.example@example.com" };
        opened.world.session = then;
        return Response.json(
          { json: { defined: false, code: "UNAUTHORIZED", status: 401, message: "No", data: {} }, meta: [] },
          { status: 401 },
        );
      },
    });
    const epoch = sessionEpoch();
    await create();
    await expect.poll(() => sessionEpoch()).toBe(epoch + 1);
    expect(opened.calls.of("accessCode.signUp")).toHaveLength(1);
    expect(opened.calls.of("/api/auth/send-verification-email")).toEqual([]);
    return opened;
  };
  const unreached = () => {
    throw new TypeError("Failed to fetch");
  };

  test("someone signs in after the question: the server's refusal is handled as the question's answer", async () => {
    const opened = await refusedAtTheCall(() => sessionOf(OTHER_USER));
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    await asOther();

    opened.world.session = () => null;
    comeBack();
    await askedAgain();
    await create();
    await expect
      .poll(opened.device.location)
      .toBe("/verify-email?email=rose.example%40example.com&next=%2Fpasskey-offer");
    expect(opened.calls.of("accessCode.signUp")).toHaveLength(2);
  });

  test("the server's refusal, then no word of who it is: the form as it was, and the offline message", async () => {
    await refusedAtTheCall(unreached);
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    await asTyped();
  });

  /** Comes back, and waits for the page to have shown what it heard. */
  const backHeard = async ({ calls, device }: Awaited<ReturnType<typeof filled>>) => {
    const asked = () => calls.of("accessCode.preview").length;
    const before = asked();
    const shownBefore = onScreen;
    await reload();
    await expect.poll(() => onScreen !== shownBefore).toBe(true);
    expect(asked()).toBe(before + 1);
    expect(device.location()).toBe(`/join/${CODE}`);
  };

  test("the code but no word of the session on the way back: still behind their view, and it goes on asking", async () => {
    const opened = await refused();
    opened.world.session = unreached;
    await backHeard(opened);
    await asOther();
    expect(page.getByText(OTHER_USER.email).query()).not.toBeNull();
    await backHeard(opened);
    await asOther();
    const asked = opened.calls.of("accessCode.preview").length;
    comeBack();
    await expect.poll(() => opened.calls.of("accessCode.preview").length).toBeGreaterThan(asked);
    await asOther();

    // Another person since: covered for them.
    const third = {
      ...OTHER_USER,
      id: "00000000-0000-4000-8000-0000000000c3",
      email: "ana.diaz@example.com",
    };
    opened.world.session = () => sessionOf(third);
    comeBack();
    await expect.element(page.getByText(third.email)).toBeVisible();
    await asOther();

    opened.world.session = () => null;
    comeBack();
    await askedAgain();
    nothingMade(opened);
  });

  test("no word of the code or the session, then only of the code: their view again, not the form", async () => {
    const opened = await refused();
    opened.world.session = unreached;
    opened.world.preview = unreached;
    await backHeard(opened);
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    expect(shownStep()).toBeUndefined();

    opened.world.preview = usable["accessCode.preview"];
    await userEvent.click(page.getByRole("link", { name: "Try again" }));
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    await asOther();

    opened.world.session = () => null;
    comeBack();
    await askedAgain();
    nothingMade(opened);
  });

  test("a cover that names nobody stays with no word of the session, and nobody's answer lifts it", async () => {
    const opened = await refused();
    opened.world.session = () => null;
    opened.world.preview = unreached;
    await backHeard(opened);
    await expect.element(page.getByRole("link", { name: "Try again" })).toBeVisible();

    opened.world.session = unreached;
    opened.world.preview = usable["accessCode.preview"];
    await backHeard(opened);
    await expect.element(page.getByRole("link", { name: "Try again" })).toBeVisible();
    expect(shownStep()).toBeUndefined();

    opened.world.session = () => null;
    comeBack();
    await askedAgain();
    nothingMade(opened);
  });

  // One closed state stands for all: each one's words are joinPage.test.ts's.
  for (const state of ["revoked"] as const) {
    test(`a code now ${state}, with no word of the session: it covers the form and says so`, async () => {
      const opened = await refused();
      opened.world.session = unreached;
      opened.world.preview = () => ({ state });
      await backHeard(opened);
      await expect.element(heading()).toHaveTextContent(CLOSED_CODE[state].title);
      expect(shownStep()).toBeUndefined();

      // Usable again, still no word of the session: no less covered.
      opened.world.preview = usable["accessCode.preview"];
      await backHeard(opened);
      await asOther();

      opened.world.session = () => null;
      comeBack();
      await askedAgain();
      nothingMade(opened);
    });
  }

  test("a form never covered stays on screen when the session has no answer", async () => {
    const opened = await filled();
    opened.world.session = unreached;
    await backHeard(opened);
    await asTyped();
    nothingMade(opened);
  });

  test("a form uncovered again stays on screen when the session has no answer", async () => {
    const opened = await refused();
    opened.world.session = () => null;
    comeBack();
    await askedAgain();
    opened.world.session = unreached;
    await backHeard(opened);
    await asTyped();
    nothingMade(opened);
  });

  test("back the moment the page says who is signed in: it's heard, and the form is back", async () => {
    const opened = await filled();
    opened.world.session = () => sessionOf(OTHER_USER);
    let heard = 0;
    // Runs right after the commit that covers the form, before anything React leaves for later.
    const seen = new MutationObserver(() => {
      if (heard || !document.querySelector("[data-join-form][hidden]")) return;
      heard++;
      opened.world.session = () => null;
      comeBack();
    });
    onTestFinished(() => seen.disconnect());
    seen.observe(document.body, { childList: true, subtree: true, attributes: true });
    await create();
    await expect.poll(() => heard).toBe(1);
    await askedAgain();
    nothingMade(opened);
  });

  test("back while the page is still finding out who is signed in: it asks again, and the form is as it was", async () => {
    const opened = await filled();
    let asked = 0;
    let answer: (session: unknown) => void = () => undefined;
    // The action's question is answered; the reload's waits.
    opened.world.session = () => {
      asked++;
      if (asked === 1) return sessionOf(OTHER_USER);
      if (asked === 2) return new Promise((resolve) => (answer = resolve));
      return null;
    };
    await create();
    await expect.poll(() => asked).toBe(2);
    // The reload asks before React shows the refusal, and that changes nothing to wait on: come back until heard.
    await expect
      .poll(() => {
        comeBack();
        return asked;
      })
      .toBeGreaterThan(2);
    answer(sessionOf(OTHER_USER));
    await asTyped();
    expect(page.getByText(OTHER_USER.email).query()).toBeNull();
    nothingMade(opened);
  });

  test("the code unreachable on the way back: Try again, and then the form is back", async () => {
    const opened = await refused();
    opened.world.preview = () => {
      throw new TypeError("Failed to fetch");
    };
    comeBack();
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    expect(shownStep()).toBeUndefined();

    opened.world.preview = usable["accessCode.preview"];
    opened.world.session = () => null;
    await userEvent.click(page.getByRole("link", { name: "Try again" }));
    await askedAgain();
    nothingMade(opened);
  });

  test("a server error on the way back: the form is kept, and the next return asks again", async () => {
    const opened = await refused();
    opened.world.preview = serverError;
    const asked = () => opened.calls.of("accessCode.preview").length;
    const before = asked();
    comeBack();
    await expect.poll(asked).toBe(before + 1);
    // No word of who is signed in either: still theirs, as far as the page knows.
    opened.world.session = () => {
      throw new TypeError("Failed to fetch");
    };
    await expect
      .poll(() => {
        comeBack();
        return asked();
      })
      .toBeGreaterThan(before + 1);
    await asOther();

    opened.world.preview = usable["accessCode.preview"];
    opened.world.session = () => null;
    comeBack();
    await askedAgain();
    nothingMade(opened);
  });

  test("a server error as the page finds out who is signed in: the form says so, and the next return asks again", async () => {
    const opened = await filled();
    let asked = 0;
    opened.world.session = () => (asked++ === 0 ? sessionOf(OTHER_USER) : null);
    opened.world.preview = serverError;
    await create();
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    await asTyped();

    opened.world.preview = usable["accessCode.preview"];
    opened.world.session = () => sessionOf(OTHER_USER);
    comeBack();
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    await asOther();
    opened.world.session = () => null;
    comeBack();
    await askedAgain();
    nothingMade(opened);
  });

  test("a server error, someone else signed in: the page says who, and the form waits behind with no password", async () => {
    const opened = await filled();
    opened.world.session = () => sessionOf(OTHER_USER);
    opened.world.preview = serverError;
    await create();
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    await asOther();
    opened.world.session = () => null;
    comeBack();
    await askedAgain();
    nothingMade(opened);
  });

  test("a form on screen, refused nothing: a reload's server error keeps it, and the next return asks again", async () => {
    const opened = await filled();
    opened.world.preview = serverError;
    const asked = () => opened.calls.of("accessCode.preview").length;
    const before = asked();
    await reload();
    expect(asked()).toBe(before + 1);
    await asTyped();
    await expect
      .poll(() => {
        comeBack();
        return asked();
      })
      .toBeGreaterThan(before + 1);
    await asTyped();

    // Someone else signed in by then: kept behind their view, as a refused one is.
    opened.world.preview = usable["accessCode.preview"];
    opened.world.session = () => sessionOf(OTHER_USER);
    comeBack();
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    await asOther();
    nothingMade(opened);
  });

  test("refused, but then no word of who it is: the form stays as it was, and says so", async () => {
    const opened = await filled();
    let asked = 0;
    opened.world.session = () => {
      if (asked++ === 0) return sessionOf(OTHER_USER);
      throw new TypeError("Failed to fetch");
    };
    await create();
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    await asTyped();
    nothingMade(opened);
  });

  test("a check with no answer ends as an unreached sign-up does: offline, the account step, nothing made", async () => {
    const opened = await filled();
    opened.world.session = () => {
      throw new TypeError("Failed to fetch");
    };
    await create();
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    await expect.poll(shownStep).toBe("account");
    await expect.element(field("Email")).toHaveValue("rose.example@example.com");
    nothingMade(opened);
  });
});
