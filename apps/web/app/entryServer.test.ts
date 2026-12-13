import { createElement, Fragment, Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type * as ReactRouter from "react-router";
import type * as ServerData from "./.server/data";
import { RouterContextProvider, type EntryContext } from "react-router";

const MARKER = "Ibuprofen for Rosa";
const URL_MARKER = "secret-token";

/** What the document renders in place of React Router's tree. */
let tree: ReactNode = null;
vi.mock("react-router", async (original) => ({
  ...(await original<typeof ReactRouter>()),
  ServerRouter: () => tree,
}));

// Counting a logged error writes to the database: here, only whether it's asked.
const { countServerError } = vi.hoisted(() => ({ countServerError: vi.fn(() => Promise.resolve()) }));
vi.mock("./.server/data", async (original) => ({
  ...(await original<typeof ServerData>()),
  countServerError,
}));

// After the mock, like entry.server: these read the same modules it does.
const { auth } = await import("@caretook/data/i18n");
const { textOf } = await import("./lib/i18n/text");
const { useLanguage, useText } = await import("./lib/i18n/useText");
const { default: handleRequest, handleError } = await import("./entry.server");

const requestFor = (signal?: AbortSignal) =>
  new Request(`https://caretook.test/entries/1?token=${URL_MARKER}`, { signal });

/** What differs between documents: a bot's and the SPA shell's wait for all their content. */
interface Mode {
  isSpaMode?: boolean;
  userAgent?: string;
}

const BOT: Mode = { userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" };
const SPA: Mode = { isSpaMode: true };

const render = (content: ReactNode, request: Request, { isSpaMode = false, userAgent }: Mode) => {
  tree = createElement("html", null, createElement("body", null, content));
  if (userAgent) request.headers.set("user-agent", userAgent);
  const context = { isSpaMode } as EntryContext;
  return handleRequest(
    request,
    200,
    new Headers(),
    context,
    new RouterContextProvider(),
  ) as Promise<Response>;
};

/** Content that waits a little, then throws `thrown`. */
const lateThrow = (thrown: unknown, beforeThrow = () => {}) => {
  let settled = false;
  const pending = Promise.resolve().then(() => new Promise((resolve) => setTimeout(resolve, 5)));
  const Late = () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- Suspense waits on a thrown promise
    if (!settled) throw pending.then(() => void (settled = true));
    beforeThrow();
    throw thrown;
  };
  return createElement(Late);
};

/** Content that throws as soon as it renders. */
const Throws = ({ error }: { error: unknown }) => {
  throw error;
};

/** Shell content that waits a little, then runs `beforeReady` and renders. */
const lateContent = (beforeReady: () => void) => {
  let settled = false;
  const pending = new Promise<void>((resolve) =>
    setTimeout(() => {
      settled = true;
      resolve();
    }, 5),
  );
  const Late = () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- Suspense waits on a thrown promise
    if (!settled) throw pending;
    beforeReady();
    return "late";
  };
  return createElement(Late, { key: "late" });
};

/** A document whose shell renders, then whose content throws `thrown`; its status. */
const streamThrowing = async (
  thrown: unknown,
  request = requestFor(),
  beforeThrow = () => {},
  mode: Mode = {},
) => {
  const late = lateThrow(thrown, beforeThrow);
  const response = await render(createElement(Suspense, { fallback: "…" }, late), request, mode);
  await response.text();
  return response.status;
};

/** The entry's handleError, with params that hold a marker too. */
const handle = (error: unknown, request = requestFor()) =>
  handleError(error, {
    request,
    params: { token: URL_MARKER },
    context: new RouterContextProvider(),
  });

const errorResponse = (status: number, error?: Error) => ({
  status,
  statusText: MARKER,
  internal: true,
  data: MARKER,
  error,
});

const leakyError = () =>
  Object.assign(new TypeError(MARKER, { cause: new Error(`cause ${MARKER}`) }), {
    detail: MARKER,
    code: MARKER,
    meta: { title: MARKER },
  });

let spy: MockInstance<typeof console.error>;
beforeEach(() => {
  spy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  spy.mockRestore();
  vi.unstubAllEnvs();
});

/** Everything printed, with each argument's own fields shown. */
const printed = () => spy.mock.calls.map((args) => args.map((arg) => String(arg)).join(" ")).join("\n");

/** One call, with one plain string (a raw object would print its fields), and no marker in it. */
const expectSafe = () => {
  expect(spy).toHaveBeenCalledTimes(1);
  expect(spy.mock.calls[0]).toEqual([expect.any(String)]);
  expect(printed()).not.toContain(MARKER);
  expect(printed()).not.toContain(URL_MARKER);
};

const aborted = () => {
  const controller = new AbortController();
  controller.abort();
  return requestFor(controller.signal);
};

describe("a document's onError", () => {
  it("logs an error's class and cause, and none of its values", async () => {
    await streamThrowing(leakyError());
    expectSafe();
    expect(printed()).toContain("[caretook] web: render failed error=TypeError");
    expect(printed()).toContain("caused by error=Error");
  });

  it("prints no value of a thrown non-Error", async () => {
    await streamThrowing(MARKER);
    expectSafe();
    expect(printed()).toContain("error=string");
  });

  it("prints nothing once the request is aborted", async () => {
    const controller = new AbortController();
    await streamThrowing(leakyError(), requestFor(controller.signal), () => controller.abort());
    expect(spy).not.toHaveBeenCalled();
  });

  it("has answered a normal document with its shell, before its content fails", async () => {
    expect(await streamThrowing(leakyError())).toBe(200);
    expectSafe();
  });

  describe.each([
    ["a bot's document", BOT],
    ["the SPA shell", SPA],
  ])("of %s", (_name, mode) => {
    it("logs an error inside a boundary once, and answers 500", async () => {
      expect(await streamThrowing(leakyError(), requestFor(), undefined, mode)).toBe(500);
      expectSafe();
      expect(printed()).toContain("[caretook] web: render failed error=TypeError");
    });

    it("prints why in the build only", async () => {
      vi.stubEnv("IS_RR_BUILD_REQUEST", "yes");
      const error = leakyError();
      expect(await streamThrowing(error, requestFor(), undefined, mode)).toBe(500);
      expect(spy.mock.calls).toEqual([[error]]);
    });

    it("answers once its content is ready, not with its shell", async () => {
      let ready = false;
      const pending = new Promise<void>((resolve) =>
        setTimeout(() => {
          ready = true;
          resolve();
        }, 5),
      );
      const Late = () => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- Suspense waits on a thrown promise
        if (!ready) throw pending;
        return "content";
      };
      const content = createElement(Suspense, { fallback: "…" }, createElement(Late));
      const response = await render(content, requestFor(), mode);
      expect(ready).toBe(true);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain("content");
      expect(spy).not.toHaveBeenCalled();
    });
  });

  // React reports it before the shell is ready, and the shell then succeeds.
  describe.each([
    ["a normal document", {}],
    ["a bot's document", BOT],
    ["the SPA shell", SPA],
  ])("of %s, for an error inside a boundary on the first pass", (_name, mode) => {
    const inBoundary = (...thrown: unknown[]) =>
      thrown.map((error, key) =>
        createElement(Suspense, { key, fallback: "…" }, createElement(Throws, { error })),
      );

    it("logs it once, and answers 500 with its shell", async () => {
      const response = await render(inBoundary(leakyError()), requestFor(), mode);
      expect(response.status).toBe(500);
      expect(await response.text()).toContain("…");
      expectSafe();
      expect(printed()).toContain("[caretook] web: render failed error=TypeError");
      expect(printed()).toContain("caused by error=Error");
    });

    it("logs it before a normal document is sent, or a waiting one's later content", async () => {
      const late = createElement(
        Suspense,
        { key: "late", fallback: "…" },
        lateThrow(new RangeError(MARKER), () => expectSafe()),
      );
      const response = await render([...inBoundary(leakyError()), late], requestFor(), mode);
      await response.text();
      expect(response.status).toBe(500);
      expect(spy.mock.calls).toEqual([
        [expect.stringContaining("error=TypeError")],
        [expect.stringContaining("error=RangeError")],
      ]);
      expect(printed()).not.toContain(MARKER);
    });

    it("logs each of two errors once", async () => {
      const response = await render(inBoundary(leakyError(), new RangeError(MARKER)), requestFor(), mode);
      await response.text();
      expect(spy.mock.calls).toEqual([
        [expect.stringContaining("error=TypeError")],
        [expect.stringContaining("error=RangeError")],
      ]);
      expect(printed()).not.toContain(MARKER);
    });

    it("logs one error once, though two boundaries throw it", async () => {
      const error = leakyError();
      const response = await render(inBoundary(error, error), requestFor(), mode);
      await response.text();
      expectSafe();
    });

    it("logs one error once, though later content throws it again", async () => {
      const error = leakyError();
      const late = createElement(Suspense, { key: "late", fallback: "…" }, lateThrow(error));
      const response = await render([...inBoundary(error), late], requestFor(), mode);
      await response.text();
      expectSafe();
    });

    it("waits for the shell to log it", async () => {
      let callsBeforeShell: number | undefined;
      const response = await render(
        [...inBoundary(leakyError()), lateContent(() => (callsBeforeShell = spy.mock.calls.length))],
        requestFor(),
        mode,
      );
      await response.text();
      expect(callsBeforeShell).toBe(0);
      expect(response.status).toBe(500);
      expectSafe();
    });

    it.each(["at once", "late"])("logs only the shell's error, thrown %s, by handleError", async (when) => {
      const error = new RangeError(MARKER);
      const shell = when === "late" ? lateThrow(error) : createElement(Throws, { error });
      const content = [...inBoundary(leakyError()), createElement(Fragment, { key: "shell" }, shell)];
      await expect(render(content, requestFor(), mode)).rejects.toBe(error);
      expect(spy).not.toHaveBeenCalled();
    });

    it("prints nothing once the request is aborted, before or after it's thrown", async () => {
      const response = await render(inBoundary(leakyError()), aborted(), mode);
      await response.text();
      const controller = new AbortController();
      const later = await render(
        [...inBoundary(leakyError()), lateContent(() => controller.abort())],
        requestFor(controller.signal),
        mode,
      );
      await later.text();
      expect(spy).not.toHaveBeenCalled();
    });

    it("prints why in the build only", async () => {
      vi.stubEnv("IS_RR_BUILD_REQUEST", "yes");
      const error = leakyError();
      const response = await render(inBoundary(error), requestFor(), mode);
      await response.text();
      expect(response.status).toBe(500);
      expect(spy.mock.calls).toEqual([[error]]);
    });
  });

  describe.each([
    ["a normal document", {}],
    ["a bot's document", BOT],
    ["the SPA shell", SPA],
  ])("leaves %s's shell error to handleError", (_name, mode) => {
    it.each(["at once", "late"])("thrown %s", async (when) => {
      const error = leakyError();
      const Now = () => {
        throw error;
      };
      const content = when === "late" ? lateThrow(error) : createElement(Now);
      await expect(render(content, requestFor(), mode)).rejects.toBe(error);
      expect(spy).not.toHaveBeenCalled();
    });
  });
});

describe("handleError", () => {
  it("logs an error's class and cause, and none of its values", () => {
    handle(leakyError());
    expectSafe();
    expect(printed()).toContain("[caretook] web: request failed error=TypeError");
    expect(printed()).toContain("caused by error=Error");
  });

  it.each([
    ["a string", MARKER],
    ["an object", { title: MARKER }],
    ["nothing", undefined],
  ])("prints no value of a thrown non-Error: %s", (_name, thrown) => {
    handle(thrown);
    expectSafe();
  });

  it("prints nothing for an aborted request", () => {
    handle(leakyError(), aborted());
    expect(spy).not.toHaveBeenCalled();
  });

  it("counts what it logs, and no 4xx or aborted request", () => {
    countServerError.mockClear();
    handle(errorResponse(404, new Error(MARKER)));
    handle(leakyError(), aborted());
    expect(countServerError).not.toHaveBeenCalled();
    handle(errorResponse(500, leakyError()));
    expect(countServerError).toHaveBeenCalledTimes(1);
  });

  it.each([400, 404, 405])("doesn't log a %i ErrorResponse", (status) => {
    handle(errorResponse(status, new Error(MARKER)));
    expect(spy).not.toHaveBeenCalled();
  });

  it("logs a 5xx ErrorResponse by the error it wraps", () => {
    handle(errorResponse(500, leakyError()));
    expectSafe();
    expect(printed()).toContain("error=TypeError");
  });

  it("logs a 5xx ErrorResponse without an error, and none of its data", () => {
    handle(errorResponse(503));
    expectSafe();
  });

  it("prints why a prerender failed, in the build only", () => {
    vi.stubEnv("IS_RR_BUILD_REQUEST", "yes");
    const error = leakyError();
    handle(error);
    expect(spy.mock.calls).toEqual([[error]]);
  });
});

describe("the language of a document", () => {
  // A component reads its text from the provider, a route's `meta` from the request: both must agree.
  const Words = () =>
    createElement(
      "p",
      null,
      `${useLanguage()} | ${useText(auth)("signIn.heading")} | ${textOf(auth)("signIn.title")}`,
    );
  const document = async (headers: Record<string, string>, method = "GET") => {
    tree = createElement("html", null, createElement("body", null, createElement(Words)));
    const response = (await handleRequest(
      new Request("https://caretook.test/sign-in", { headers, method }),
      200,
      new Headers(),
      { isSpaMode: false } as EntryContext,
      new RouterContextProvider(),
    )) as Response;
    return { html: await response.text(), vary: response.headers.get("Vary") };
  };
  const SPANISH = "es | Inicia sesión en Caretook | Iniciar sesión · Caretook";
  const ENGLISH = "en | Sign in to Caretook | Sign in · Caretook";

  it.each([
    ["a Spanish browser's", { "Accept-Language": "es-MX,es;q=0.9,en;q=0.5" }, SPANISH],
    ["the cookie's, over the browser's", { "Accept-Language": "en", Cookie: "caretook:lang=es" }, SPANISH],
    ["English with neither", {}, ENGLISH],
  ])("is %s", async (_, headers: Record<string, string>, words) => {
    expect((await document(headers)).html).toContain(words);
  });

  it("is its own when two are rendered at once", async () => {
    const [spanish, english] = await Promise.all([
      document({ "Accept-Language": "es" }),
      document({ "Accept-Language": "en" }),
    ]);
    expect(spanish.html).toContain(SPANISH);
    expect(english.html).toContain(ENGLISH);
  });

  it.each(["GET", "HEAD"])("varies by what chose it (%s)", async (method) => {
    expect((await document({}, method)).vary).toBe("Accept-Language, Cookie");
  });
});
