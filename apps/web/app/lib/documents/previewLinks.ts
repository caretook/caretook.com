import { PREVIEW_LINKS_MAX } from "@caretook/data/domain";
import { rpc } from "../core/rpc";

// The previews' download links, asked for together: a page's thumbnails start
// loading at once, each looks for this device's own copy first, and the links
// of those with none go in one call, sent when none is still looking.

/** The longest a link waits for the thumbnails still looking at the device's copies, ms. */
const LONGEST_WAIT = 100;

/** An asker's promise, with what settles it. */
type Link = { promise: Promise<string>; resolve: (url: string) => void; reject: (error: unknown) => void };

const newLink = (): Link => {
  let resolve!: Link["resolve"];
  let reject!: Link["reject"];
  const promise = new Promise<string>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};

/** The links asked for and not answered yet, by document id. */
const asked = new Map<string, Link>();
/** Those of `asked` no call has gone out for. */
let waiting: string[] = [];
let looking = 0;
let longest: ReturnType<typeof setTimeout> | undefined;

/** One call's answer, given to each of its askers. */
async function send(ids: string[]) {
  const settle = (id: string, how: (link: Link) => void) => {
    const link = asked.get(id);
    asked.delete(id);
    if (link) how(link);
  };
  try {
    const { previews } = await rpc.documents.previewLinks({ ids });
    const urls = new Map(previews.map(({ id, previewUrl }) => [id, previewUrl]));
    for (const id of ids) {
      const url = urls.get(id);
      settle(id, (link) =>
        url === undefined
          ? link.reject(new Error("The server gave no link to the preview"))
          : link.resolve(url),
      );
    }
  } catch (error) {
    for (const id of ids) settle(id, (link) => link.reject(error));
  }
}

function sendWaiting() {
  clearTimeout(longest);
  longest = undefined;
  const ids = waiting;
  waiting = [];
  for (let at = 0; at < ids.length; at += PREVIEW_LINKS_MAX) void send(ids.slice(at, at + PREVIEW_LINKS_MAX));
}

/**
 * A thumbnail starts looking for its preview on this device. It then calls
 * `link` for the server's (rejects when there is none, or the call fails), or
 * `done` when it needs none; `done` after either does nothing.
 */
export function startLooking() {
  let over = false;
  looking++;
  const done = () => {
    if (over) return;
    over = true;
    looking--;
    // After the thumbnails that start in this same task.
    queueMicrotask(() => {
      if (looking === 0) sendWaiting();
    });
  };
  const link = (id: string) => {
    let entry = asked.get(id);
    if (!entry) {
      asked.set(id, (entry = newLink()));
      waiting.push(id);
      longest ??= setTimeout(sendWaiting, LONGEST_WAIT);
    }
    done();
    return entry.promise;
  };
  return { link, done };
}
