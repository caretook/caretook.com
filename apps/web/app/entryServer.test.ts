import { createElement, Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type * as ReactRouter from "react-router";
import { RouterContextProvider, type EntryContext } from "react-router";

const MARKER = "Ibuprofen for Rosa";
const URL_MARKER = "secret-token";

/** What the document renders in place of React Router's tree. */
let tree: ReactNode = null;
vi.mock("react-router", async (original) => ({
  ...(await original<typeof ReactRouter>()),
  ServerRouter: () => tree,
}));

const { default: handleRequest, handleError } = await import("./entry.server");

const requestFor = (signal?: AbortSignal) =>
  new Request(`https://caretook.test/entries/1?token=${URL_MARKER}`, { signal });

/** A document whose shell renders, then whose content throws `thrown`. */
const streamThrowing = async (thrown: unknown, request = requestFor(), beforeThrow = () => {}) => {
  let settled = false;
  const pending = Promise.resolve().then(() => new Promise((resolve) => setTimeout(resolve, 5)));
  const Late = () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- Suspense waits on a thrown promise
    if (!settled) throw pending.then(() => void (settled = true));
    beforeThrow();
    throw thrown;
  };
  tree = createElement(
    "html",
    null,
    createElement("body", null, createElement(Suspense, { fallback: "…" }, createElement(Late))),
  );
  const context = { isSpaMode: false } as EntryContext;
  const response = await handleRequest(request, 200, new Headers(), context, new RouterContextProvider());
  await (response as Response).text();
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
