/**
 * Where a visit came from: decided from the page's referrer, then carried in the
 * address (`?arrived=`) when the browser is sent to its other-language page, and
 * kept in memory for the first page it loaded. Nothing is stored on the device.
 *
 * Pure and client-safe, with nothing run on load: the client entry reads it,
 * and the native build drops it. Its one import is as small, and holds the
 * check the count's call makes too, so no view is refused for its source.
 */
import { isSentSource, isSourceHost, PAGE_SOURCE } from "@caretook/data/pageSources";

const ARRIVED = "arrived";

const bareHost = (host: string) =>
  host
    .toLowerCase()
    .replace(/:\d+$/, "")
    .replace(/\.$/, "")
    .replace(/^www\./, "");

/**
 * The source of an arrival: `none` when the page wasn't freshly navigated to or
 * came from our own site, `unknown` when nothing usable says where from, else
 * the sending site's host name. `loaded` is the navigation entry's type.
 */
export function sourceOf({ referrer, host, loaded }: { referrer: string; host: string; loaded: string }) {
  if (loaded !== "navigate") return PAGE_SOURCE.none;
  let from: string;
  try {
    const url = new URL(referrer);
    // An app's link (`android-app:`) names a package, not a website.
    if (url.protocol !== "http:" && url.protocol !== "https:") return PAGE_SOURCE.unknown;
    from = bareHost(url.hostname);
  } catch {
    return PAGE_SOURCE.unknown;
  }
  if (!isSourceHost(from)) return PAGE_SOURCE.unknown;
  const ours = bareHost(host);
  if (from === ours || from.endsWith(`.${ours}`) || ours.endsWith(`.${from}`)) return PAGE_SOURCE.none;
  return from;
}

/**
 * The query string (with its `?`, or empty) without `arrived`, and that value:
 * null when there is none, `unknown` for one the count's call would refuse.
 */
export function takeArrival(search: string) {
  const parts = search.replace(/^\?/, "").split("&");
  const isArrival = (part: string) => part === ARRIVED || part.startsWith(`${ARRIVED}=`);
  const arrival = parts.find(isArrival);
  if (arrival === undefined) return { source: null, search };
  const rest = parts.filter((part) => !isArrival(part)).join("&");
  // URLSearchParams decodes this one value; the rest stays exactly as written.
  const value = new URLSearchParams(arrival).get(ARRIVED) || null;
  const source = value === null || isSentSource(value) ? value : PAGE_SOURCE.unknown;
  return { source, search: rest && `?${rest}` };
}

/** The query string with `arrived=<source>` added, the rest of it kept. */
export function withArrival(search: string, source: string) {
  const rest = takeArrival(search).search.replace(/^\?/, "");
  const arrival = `${ARRIVED}=${encodeURIComponent(source)}`;
  return rest ? `?${rest}&${arrival}` : `?${arrival}`;
}

let loadedArrival: { path: string; source: string } | undefined;

/** Keeps the loaded page's path and source until its first count asks. */
export function startArrival(path: string, source: string) {
  loadedArrival = { path, source };
}

/**
 * The source, once, for the page the browser loaded; `none` for any other page
 * and every later call. Asking about another page uses the arrival up.
 */
export function arrivalFor(path: string) {
  const arrival = loadedArrival;
  loadedArrival = undefined;
  return arrival?.path === path ? arrival.source : PAGE_SOURCE.none;
}
