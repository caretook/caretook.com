// The help site's build doesn't check its links, so this does, on the pages' source.

/** A code fence or a source comment, whichever opens first: neither holds real links or headings. */
const SKIPPED = /^[ \t]*(`{3,}|~{3,})[\s\S]*?(?:^[ \t]*\1[`~]*[ \t]*$|(?![\s\S]))|\{\/\*[\s\S]*?\*\/\}/gm;

/** A Markdown link or an `href` to this site: an absolute path, or a `#part` of the same page. */
const LINK = /(?:\]\(\s*<?|href=["'])((?:\/(?!\/)|#)[^\s)>"']*)/g;

/**
 * The anchors Starlight gives a page's headings.
 * @param {string} text a page without its frontmatter, comments and code fences
 */
function anchorsOf(text) {
  /** @type {Set<string>} */
  const anchors = new Set();
  for (const [, heading = ""] of text.matchAll(/^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*$/gm)) {
    const slug = heading
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .replaceAll(" ", "-");
    let anchor = slug;
    for (let repeat = 1; anchors.has(anchor); repeat++) anchor = `${slug}-${repeat}`;
    anchors.add(anchor);
  }
  return anchors;
}

/** @param {string} source */
function readPage(source) {
  /** @type {string[]} */
  const comments = [];
  const text = source.replace(/^---\n[\s\S]*?\n---\n/, "").replace(SKIPPED, (skipped) => {
    if (skipped.startsWith("{")) comments.push(skipped.slice(3, -3).trim());
    return "";
  });
  const links = [...text.matchAll(LINK)].map(([, link = ""]) => link);
  return { links, comments, anchors: anchorsOf(text) };
}

/**
 * What is wrong with the help pages' links, one sentence each.
 * @param {Map<string, string>} pages each page's source by its address (`/start/setup/`, `/`)
 * @param {Map<string, string[]>} promised the anchors a page must have once it exists, for links from elsewhere
 * @returns {string[]}
 */
export function helpFaults(pages, promised) {
  const read = new Map([...pages].map(([address, source]) => [address, readPage(source)]));
  /** @type {string[]} */
  const faults = [];
  for (const [address, page] of read) {
    for (const link of page.links) {
      const [path = "", part] = link.split("#");
      const target = path === "" ? page : read.get(path);
      if (!target)
        faults.push(`${address} links to ${link}: no page has that address, closing slash included.`);
      else if (part !== undefined && !target.anchors.has(part))
        faults.push(`${address} links to ${link}: no heading there makes that anchor.`);
    }
    for (const comment of page.comments) {
      if (!comment.startsWith("to come:")) continue;
      for (const [link] of comment.matchAll(/\/[^\s,]*/g)) {
        if (read.has(link.split("#")[0] ?? ""))
          faults.push(`${address} marks ${link} as to come, but the page exists: turn it into a link.`);
      }
    }
  }
  for (const [address, anchors] of promised) {
    const page = read.get(address);
    if (!page) continue;
    for (const anchor of anchors) {
      if (!page.anchors.has(anchor)) faults.push(`${address} is missing the promised anchor #${anchor}.`);
    }
  }
  return faults;
}
