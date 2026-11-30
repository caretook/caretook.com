// The text a request is rendered in: an instance of its own, in the language
// its cookie or its browser asks for. React reads it from the provider; a
// route's `meta`, which can't use a hook, through the request's storage.
import { AsyncLocalStorage } from "node:async_hooks";

import type { i18n } from "i18next";
import { languageFromCookies, parseAcceptLanguage, resolveLanguage } from "@caretook/data/language";
import { serverText } from "@caretook/data/i18n/server";
import { readRequestText } from "../lib/i18n/text";

const storage = new AsyncLocalStorage<i18n>();
readRequestText(() => storage.getStore());

export const textForRequest = (request: Request): i18n =>
  serverText(
    resolveLanguage({
      cookie: languageFromCookies(request.headers.get("Cookie")),
      browserLanguages: parseAcceptLanguage(request.headers.get("Accept-Language")),
    }),
    { throwOnMissing: !import.meta.env.PROD },
  );

/** Runs a render under its request's text, its later content included. */
export const withText = <T>(text: i18n, render: () => T): T => storage.run(text, render);
