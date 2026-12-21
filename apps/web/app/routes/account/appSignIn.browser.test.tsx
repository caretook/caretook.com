import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub } from "react-router";
import { TWO_FACTOR_ASK } from "./TwoFactorStep";
import * as signIn from "../sign-in";

// Sign-in in an app's name and logo: the brand comes from `redirectTo`'s /accounts/<slug>/ path alone.
// The server is a stubbed fetch: no session, and `app.bySlug` answers from `apps`.

const realFetch = window.fetch.bind(window);

afterEach(() => {
  window.fetch = realFetch;
});

const HARBOR = { slug: "harbor-notes", name: "Harbor Notes", hasLogo: true, enabled: true };

const serve = (apps: Record<string, typeof HARBOR | null>) => {
  window.fetch = (input, init) => {
    // One request: a second built from the first finds its body used.
    const request = new Request(input, init);
    const { pathname } = new URL(request.url);
    if (pathname === "/api/auth/get-session") return Promise.resolve(Response.json(null));
    if (pathname === "/rpc/app/bySlug") {
      return request
        .json()
        .then((body: { json: { slug: string } }) =>
          Response.json({ json: apps[body.json.slug] ?? null, meta: [] }),
        );
    }
    return realFetch(request);
  };
};

const open = (url: string) => {
  const Stub = createRoutesStub([
    {
      path: "/sign-in",
      loader: signIn.clientLoader as never,
      action: signIn.clientAction as never,
      Component: signIn.default as never,
    },
  ]);
  return render(<Stub initialEntries={[url]} />);
};

const to = (redirectTo: string, extra = "") =>
  `/sign-in?${extra}redirectTo=${encodeURIComponent(redirectTo)}`;
const CAN = "This is a Caretook account. It works in Caretook too.";

describe("sign-in under an app's path", () => {
  test("shows the app's name, logo and the Caretook-account line, keeps them on the password step, and on the two-factor step", async () => {
    serve({ "harbor-notes": HARBOR });
    await open(to("/accounts/harbor-notes/continue"));
    await expect.element(page.getByText("Harbor Notes", { exact: true })).toBeVisible();
    await expect.element(page.getByText(CAN)).toBeVisible();
    await expect
      .element(page.getByRole("img", { name: "Harbor Notes" }))
      .toHaveAttribute("src", "/accounts/harbor-notes/logo");
    await expect.element(page.getByRole("button", { name: "Continue" })).toBeVisible();

    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.click(page.getByRole("button", { name: "Continue" }));
    await expect.element(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
    await expect.element(page.getByText("Harbor Notes", { exact: true })).toBeVisible();
    await expect.element(page.getByText(CAN)).toBeVisible();
  });

  test("the two-factor step carries the brand", async () => {
    serve({ "harbor-notes": HARBOR });
    await open(to("/accounts/harbor-notes/continue", "step=two-factor&"));
    await expect.element(page.getByText(TWO_FACTOR_ASK)).toBeVisible();
    await expect.element(page.getByText("Harbor Notes", { exact: true })).toBeVisible();
  });

  test("an unknown or turned-off app shows the plain Caretook page", async () => {
    serve({ "old-app": { ...HARBOR, slug: "old-app", name: "Old App", enabled: false } });
    for (const slug of ["nobody", "old-app"]) {
      const { unmount } = await open(to(`/accounts/${slug}/continue`));
      await expect.element(page.getByRole("button", { name: "Continue" })).toBeVisible();
      expect(page.getByText(CAN).elements()).toHaveLength(0);
      expect(page.getByText("Old App").elements()).toHaveLength(0);
      await unmount();
    }
  });

  test("any other redirectTo leaves the page unchanged", async () => {
    serve({ "harbor-notes": HARBOR });
    await open(to("/app/groups/g-1/planner"));
    await expect.element(page.getByRole("button", { name: "Continue" })).toBeVisible();
    expect(page.getByText(CAN).elements()).toHaveLength(0);
    expect(page.getByRole("img").elements()).toHaveLength(0);
  });
});
