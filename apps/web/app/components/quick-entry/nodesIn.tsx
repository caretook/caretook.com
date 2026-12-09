import type { ReactNode } from "react";

import { Fragment } from "react";

// A translated sentence with a piece of markup inside it (a bold name, a code sample): the text holds a
// `{{name}}` placeholder, filled with `mark("name")`, and `nodesIn` puts the element where it stands.

const MARK = "\uE000";

/** What to pass for a placeholder that `nodesIn` replaces with an element. */
export const mark = (name: string) => `${MARK}${name}${MARK}`;

/** The sentence with each marked name replaced by its element (a name with none is left as text). */
export function nodesIn(text: string, nodes: Record<string, ReactNode>): ReactNode[] {
  return text
    .split(new RegExp(`${MARK}(\\w+)${MARK}`))
    .map((part, i) => (i % 2 === 0 ? part : <Fragment key={i}>{nodes[part] ?? part}</Fragment>));
}
