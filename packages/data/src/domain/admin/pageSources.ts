// Where a public page's view came from, as the browser sends it and the server
// takes it. Client-safe, and no imports: the client's entry loads this file
// (`@caretook/data/pageSources`), and anything imported would come with it.

/**
 * The sources of a public page's view that aren't a host name: not an arrival
 * from outside the site, an arrival with no site named, and one past the day's
 * cap on hosts. A host always has a dot, so it is never one of these.
 */
export const PAGE_SOURCE = { none: "none", unknown: "unknown", other: "other" } as const;

const MAX_HOST_LENGTH = 253;

// Lowercase labels joined by dots, the last one starting with a letter, so an
// IP address in any of its spellings is no host name.
const HOST_NAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Whether a sending site's host name is one we count. */
export const isSourceHost = (host: string) => host.length <= MAX_HOST_LENGTH && HOST_NAME.test(host);

/** Whether a view may be sent with this source. `other` is the server's own word, never sent. */
export const isSentSource = (source: string) =>
  source === PAGE_SOURCE.none || source === PAGE_SOURCE.unknown || isSourceHost(source);
