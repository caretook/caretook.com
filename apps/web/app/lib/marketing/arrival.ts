/**
 * Where a visit came from: decided from the page's referrer, then carried in the
 * address (`?arrived=`) when the browser is sent to its other-language page, and
 * kept in memory for the first page it loaded. Nothing is stored on the device.
 *
 * Pure and client-safe, with no imports and nothing run on load: the client
 * entry reads it, and the native build drops it.
 */

const ARRIVED = "arrived";

const bareHost = (host: string) =>
  host
    .toLowerCase()
    .replace(/:\d+$/, "")
    .replace(/^www\./, "");

const isIpAddress = (host: string) => host.startsWith("[") || /^\d+(\.\d+){3}$/.test(host);

/**
 * The source of an arrival: `none` when the page wasn't freshly navigated to or
 * came from our own site, `unknown` when nothing usable says where from, else
 * the sending site's host name. `loaded` is the navigation entry's type.
 */
export function sourceOf({ referrer, host, loaded }: { referrer: string; host: string; loaded: string }) {
  if (loaded !== "navigate") return "none";
  let from: string;
  try {
    from = bareHost(new URL(referrer).hostname);
  } catch {
    return "unknown";
  }
  if (!from.includes(".") || isIpAddress(from)) return "unknown";
  const ours = bareHost(host);
  if (from === ours || from.endsWith(`.${ours}`) || ours.endsWith(`.${from}`)) return "none";
  return from;
}

/** The query string (with its `?`, or empty) without `arrived`, and that value. */
export function takeArrival(search: string) {
  const parts = search.replace(/^\?/, "").split("&");
  const isArrival = (part: string) => part === ARRIVED || part.startsWith(`${ARRIVED}=`);
  const arrival = parts.find(isArrival);
  if (arrival === undefined) return { source: null, search };
  const rest = parts.filter((part) => !isArrival(part)).join("&");
  // URLSearchParams decodes this one value; the rest stays exactly as written.
  const source = new URLSearchParams(arrival).get(ARRIVED) || null;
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
  return arrival?.path === path ? arrival.source : "none";
}
