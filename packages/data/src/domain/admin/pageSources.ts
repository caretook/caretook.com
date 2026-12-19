/**
 * The sources of a public page's view that aren't a host name: not an arrival
 * from outside the site, an arrival with no site named, and one past the day's
 * cap on hosts. A host always has a dot, so it is never one of these.
 */
export const PAGE_SOURCE = { none: "none", unknown: "unknown", other: "other" } as const;
