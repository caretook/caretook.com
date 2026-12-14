// React Router's default Node entry, plus the security headers: every
// document gets a fresh nonce, used by React Router's and
// React's inline scripts and named in its Content-Security-Policy. `.data`
// responses get the same headers here; web-only resource routes get them from
// the `web` layout route's middleware (routes/web/route.ts). All of it comes
// from .server/securityHeaders.ts.
//
// With APP_ENV set, every request first passes the deploy
// env check (.server/deployEnv.ts), answering 503 until it's fixed; and on
// Vercel, background email runs under `waitUntil`. A document in another
// language than English names its text chunks in a `Link` header (.server/textPreload.ts).
import { PassThrough } from "node:stream";

import type {
  EntryContext,
  HandleDataRequestFunction,
  HandleErrorFunction,
  RouterContextProvider,
} from "react-router";
import { I18nextProvider } from "react-i18next";
import { createReadableStreamFromReadable } from "@react-router/node";
import { ServerRouter } from "react-router";
import { isbot } from "isbot";
import { renderToPipeableStream, type RenderToPipeableStreamOptions } from "react-dom/server";
import { attachDatabasePool, waitUntil } from "@vercel/functions";

import { setCalendarBackgroundRunner, setPoolHook } from "./.server/data";
import { deployEnvRefusal } from "./.server/deployEnv";
import { logRenderError, logRequestError } from "./.server/errorLog";
import { setBackgroundRunner } from "./.server/notifications";
import { textForRequest, withText } from "./.server/text";
import { preloadLink, textPreloads } from "./.server/textPreload";
import { applySecurityHeaders, contentSecurityPolicy, envOptions, newNonce } from "./.server/securityHeaders";
import { AppVersionContext } from "./lib/app-shell/appVersion";
import { groupsOf } from "./lib/i18n/language";
import { CspContext } from "./lib/security-headers/csp";

export const streamTimeout = 5_000;

// Once, at server start. Vercel freezes a function when its response is sent:
// `waitUntil` keeps a background send (sign-in email) alive until it's done.
// Elsewhere (dev, check builds, Node) the default fire-and-forget runner stays.
if (process.env.VERCEL) setBackgroundRunner((work) => waitUntil(work));
// The same for a Google Calendar push right after a save.
if (process.env.VERCEL) setCalendarBackgroundRunner((work) => waitUntil(work));
// And the database pool (B-342): `attachDatabasePool` keeps a suspended
// function alive long enough to close the pool's idle clients cleanly.
if (process.env.VERCEL) setPoolHook((pool) => attachDatabasePool(pool));

export default function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
  _loadContext: RouterContextProvider,
) {
  // Not while the native SPA's shell is prerendered at build: that's no deploy.
  const refusal = routerContext.isSpaMode ? null : deployEnvRefusal(request);
  if (refusal) {
    applySecurityHeaders(refusal.headers);
    return refusal;
  }

  const options = envOptions();
  const nonce = newNonce();
  responseHeaders.delete("Content-Security-Policy");
  applySecurityHeaders(responseHeaders, { ...options, nonce });
  // The document is in the language these ask for: no cache may hand one reader's to another.
  responseHeaders.append("Vary", "Accept-Language, Cookie");
  // The same policy as a <meta>, first in <head>: a prerendered page or the
  // native SPA is served as a file, without this response's headers.
  const csp = { nonce, policy: contentSecurityPolicy({ ...options, nonce, meta: true }) };

  // https://httpwg.org/specs/rfc9110.html#HEAD
  if (request.method.toUpperCase() === "HEAD") {
    return new Response(null, { status: responseStatusCode, headers: responseHeaders });
  }

  // The page's text in its language, when that isn't English, starts downloading beside the entry.
  const text = textForRequest(request);
  const preloads = preloadLink(textPreloads(text.language, groupsOf(new URL(request.url).pathname)));
  if (preloads) responseHeaders.append("Link", preloads);

  return new Promise((resolve, reject) => {
    let shellRendered = false;
    // What React has reported for this document, each error once however many boundaries throw it.
    // Until the shell is ready they're held: a boundary's is then logged, a shell's goes to handleError.
    const renderErrors = new Set<unknown>();
    const userAgent = request.headers.get("user-agent");

    // Bots and SPA Mode renders wait for all content to load before responding.
    const waitForAll = (userAgent && isbot(userAgent)) || routerContext.isSpaMode;

    // Abort the rendering stream after `streamTimeout`, leaving time to flush rejected boundaries.
    let timeoutId: ReturnType<typeof setTimeout> | undefined = setTimeout(
      () => abort(),
      streamTimeout + 1000,
    );

    const respond = () => {
      const body = new PassThrough({
        final(callback) {
          clearTimeout(timeoutId);
          timeoutId = undefined;
          callback();
        },
      });
      const stream = createReadableStreamFromReadable(body);

      responseHeaders.set("Content-Type", "text/html");

      pipe(body);

      resolve(new Response(stream, { headers: responseHeaders, status: responseStatusCode }));
    };

    const document = (
      <CspContext value={csp}>
        <AppVersionContext value={import.meta.env.APP_VERSION}>
          <I18nextProvider i18n={text}>
            <ServerRouter context={routerContext} url={request.url} nonce={nonce} />
          </I18nextProvider>
        </AppVersionContext>
      </CspContext>
    );
    const render = (options: RenderToPipeableStreamOptions) =>
      withText(text, () => renderToPipeableStream(document, options));
    const { pipe, abort } = render({
      nonce,
      onShellReady() {
        // In every mode, so an error in later content is logged even when the response waits.
        shellRendered = true;
        for (const error of renderErrors) logRenderError(error, request);
        if (!waitForAll) respond();
      },
      onAllReady() {
        if (waitForAll) respond();
      },
      onShellError(error: unknown) {
        // React Router hands the rejection to handleError, then renders the document again
        // with its error boundary. The held errors were in the document that's thrown away.
        renderErrors.clear();
        reject(error instanceof Error ? error : new Error(String(error)));
      },
      onError(error: unknown) {
        responseStatusCode = 500;
        if (renderErrors.has(error)) return;
        renderErrors.add(error);
        if (shellRendered) logRenderError(error, request);
      },
    });
  });
}

export const handleDataRequest: HandleDataRequestFunction = (response, { request }) => {
  const refusal = deployEnvRefusal(request);
  if (refusal) {
    applySecurityHeaders(refusal.headers);
    return refusal;
  }
  applySecurityHeaders(response.headers);
  return response;
};

// React Router's default prints every error raw (docs/domain/api.md, Logging).
export const handleError: HandleErrorFunction = (error, { request }) => logRequestError(error, request);
