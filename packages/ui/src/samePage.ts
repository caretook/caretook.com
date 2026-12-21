// A URL replace that gives the page shown its own name (a draft's first save)
// is no leave: an open sheet isn't closed, held or asked about. The replace
// says so in its history state, naming the path it replaces. Only a REPLACE
// from that path counts, so Back or Forward onto the same history entry, or a
// link that carries its state on, is a navigation like any other.

const KEY = "samePageAs";

/** The history state (merged into `extra`) for a replace that renames the page at `path`. */
export const samePageState = (path: string, extra?: object) => ({ ...extra, [KEY]: path });

/** Whether the navigation from `path` to `to`, made by `action`, only renamed the page. */
export const isSamePage = (path: string, to: { state: unknown }, action: string) =>
  action === "REPLACE" && (to.state as Record<string, unknown> | null)?.[KEY] === path;
