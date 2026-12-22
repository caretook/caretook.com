// The help site's build doesn't check its links, so this does, on the pages' source.

/** A code fence or a source comment, whichever opens first: neither holds real links or headings. */
const SKIPPED = /^[ \t]*(`{3,}|~{3,})[\s\S]*?(?:^[ \t]*\1[`~]*[ \t]*$|(?![\s\S]))|\{\/\*[\s\S]*?\*\/\}/gm;

/** A Markdown image: its address is a file, not a page. */
const IMAGE = /!\[[^\]]*\]\([^)]*\)/g;

/**
 * A link's address in each form a page can hold: inline Markdown, a reference's definition (in a quote
 * or a list item too), an `href` (a plain string, alone in its braces or without them) and a full
 * help-site address on its own. Any other `href` expression is matched only to be skipped, so a full
 * address inside it (`href={"https://help.caretook.com/c/" + y}`) isn't read as one on its own.
 */
const LINK = new RegExp(
  [
    /\]\(\s*<?(?<inline>[^\s)>]+)/,
    /^(?:[ \t>]|[-*+][ \t]|\d+[.)][ \t])*\[(?!\^)[^\]]+\]:\s*<?(?<reference>[^\s>]+)/,
    /(?<![\w-])href\s*=\s*(?<quote>["'])(?<href>(?:(?!\k<quote>).)*)\k<quote>/,
    /(?<![\w-])href\s*=\s*\{\s*(?<mark>["'`])(?<braced>(?:(?!\k<mark>|\$\{).)*)\k<mark>\s*\}/,
    /(?<expression>(?<![\w-])href\s*=\s*\{[^}]*\})/,
    /(?<bare>https?:\/\/help\.caretook\.com[^\s)\]>"'`*]*)/,
  ]
    .map((form) => form.source)
    .join("|"),
  "gm",
);

const HOST = "help.caretook.com";

/** An address in a "to come" marker: a path where a word starts, not the slash inside "and/or". */
const MARKED = /(?<=^|[\s(<`"',])\/[^\s)>`"',]*/g;
const WELL_FORMED = /^(?:\/[a-z0-9-]+)+\/(?:#[^\s#]+)?$/;

/** The versions `DeviceTabs.astro` gives a page that shows it. */
const DEVICE_ANCHORS = ["iphone", "android"];

/** @param {string} text a page without its frontmatter, comments and code fences */
function linksOf(text) {
  return [...text.replace(IMAGE, "").matchAll(LINK)].flatMap(({ groups = {} }) => {
    const { inline, reference, href, braced, expression, bare } = groups;
    if (expression !== undefined) return [];
    return [inline ?? reference ?? href ?? braced ?? (bare ?? "").replace(/[.,:;!?]+$/, "")];
  });
}

/**
 * The anchors of a page: those Starlight gives its headings, and its device versions'.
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
  if (/<DeviceTabs\b/.test(text)) for (const version of DEVICE_ANCHORS) anchors.add(version);
  return anchors;
}

/** The frontmatter line that holds a page off the site: Starlight leaves a draft out of the build. */
const DRAFT = /^draft:[ \t]*true[ \t]*$/m;

/** @param {string} source */
function readPage(source) {
  const [head = "", frontmatter = ""] = /^---\n([\s\S]*?)\n---\n/.exec(source) ?? [];
  /** @type {string[]} */
  const comments = [];
  const text = source.slice(head.length).replace(SKIPPED, (skipped) => {
    if (skipped.startsWith("{")) comments.push(skipped.slice(3, -3).trim());
    return "";
  });
  return { links: linksOf(text), comments, anchors: anchorsOf(text), draft: DRAFT.test(frontmatter) };
}

/**
 * What is wrong with a "to come" marker, if anything.
 * @param {string} marker the comment's text
 * @param {Map<string, { draft: boolean }>} pages by address
 */
function markerFaults(marker, pages) {
  const addresses = [...marker.matchAll(MARKED)].map(([address]) => address.replace(/[.:;]+$/, ""));
  if (addresses.length === 0)
    return [`has the marker "${marker}", which names no page: write /folder/page/.`];
  return addresses.flatMap((address) => {
    if (!WELL_FORMED.test(address))
      return [`has the marker "${marker}": ${address} isn't written /folder/page/, closing slash included.`];
    const page = pages.get(address.replace(/#.*/, ""));
    // A draft is held off the site, so a mention of it waits as a marker until it publishes.
    return page && !page.draft
      ? [`marks ${address} as to come, but the page exists: turn it into a link.`]
      : [];
  });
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
      const url = URL.parse(link, `https://${HOST}${address}`);
      if (!url) {
        faults.push(`${address} links to ${link}: that address can't be read.`);
        continue;
      }
      if (url.host !== HOST) continue;
      const target = read.get(url.pathname);
      if (!target)
        faults.push(`${address} links to ${link}: no page has that address, closing slash included.`);
      else if (target.draft && !page.draft)
        faults.push(
          `${address} links to ${link}: that page is a draft, held off the site: write plain text with a marker, {/* to come: ${url.pathname} */}.`,
        );
      else if (
        url.hash &&
        ![...target.anchors].some((anchor) => new URL(`#${anchor}`, url).hash === url.hash)
      )
        faults.push(`${address} links to ${link}: no heading there makes that anchor.`);
    }
    for (const comment of page.comments) {
      if (/^to come:/i.test(comment))
        faults.push(...markerFaults(comment, read).map((fault) => `${address} ${fault}`));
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
