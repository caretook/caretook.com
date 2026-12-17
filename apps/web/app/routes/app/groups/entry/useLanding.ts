import type { RefObject } from "react";

import { useEffect, useRef, useState } from "react";
import { handOver, landingWaits, releaseLanding, takeLanding } from "~/lib/assistant/quickEntryLanding";

/** The editor's text, once it's mounted and can be written in. */
const EDITABLE_TEXT = '.live-notes[contenteditable="true"]';

/**
 * The landing quick entry left for this page (`quickEntryLanding`), taken
 * once: focus goes to the field `choose` names (the title, or the editor
 * once it's mounted), or nowhere for null. `choose` is asked only when there
 * is one, as the page opens. Returns that field, null with no landing.
 */
export function useLanding(
  titleInput: RefObject<HTMLTextAreaElement | null>,
  choose: () => "title" | "text" | null,
): "title" | "text" | null {
  // Looked at in the render, for the editor's autofocus; taken once it's committed (a render may be dropped).
  const [waits] = useState(landingWaits);
  const [field] = useState(() => (waits ? choose() : null));
  // Survives StrictMode's second mount, which takes nothing but still hands over.
  const taken = useRef(false);

  useEffect(() => {
    if (waits && !taken.current) taken.current = takeLanding();
    if (!taken.current) return;
    if (field === null) return releaseLanding();
    if (field === "title") {
      if (titleInput.current) handOver(titleInput.current);
      return;
    }
    const found = () => document.querySelector<HTMLElement>(`main ${EDITABLE_TEXT}`);
    const observer = new MutationObserver(() => tryIt());
    const tryIt = () => {
      const text = found();
      if (!text) return;
      observer.disconnect();
      handOver(text);
    };
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ["contenteditable"],
    });
    tryIt();
    return () => observer.disconnect();
  }, [waits, field, titleInput]);

  return field;
}
