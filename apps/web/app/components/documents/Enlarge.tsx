import type { ReactNode } from "react";

import { ExternalLink, Maximize2 } from "lucide-react";

const LOOK = "relative block w-full cursor-zoom-in rounded-lg";

/**
 * A file's picture that is itself the way to see it larger: over the whole screen, or with `href` in a new tab
 * (the website's PDF, whose browser reads it better). The small mark in its corner says so, and is part of it.
 */
export function Enlarge({
  label,
  href,
  onOpen,
  children,
}: { label: string; children: ReactNode } & (
  { href: string; onOpen?: undefined } | { href?: undefined; onOpen: () => void }
)) {
  const Mark = href ? ExternalLink : Maximize2;
  const inside = (
    <>
      {children}
      <span
        className="bg-base-100/90 text-base-content absolute end-2 bottom-2 rounded-md p-1.5"
        aria-hidden="true"
      >
        <Mark className="size-4" />
      </span>
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" aria-label={label} className={LOOK} data-open-document="">
      {inside}
    </a>
  ) : (
    <button type="button" aria-label={label} className={LOOK} onClick={onOpen} data-open-document="">
      {inside}
    </button>
  );
}
