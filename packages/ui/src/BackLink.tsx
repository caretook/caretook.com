import type { MouseEvent } from "react";
import type { To } from "react-router";

import { ArrowLeft } from "lucide-react";
import { Link } from "react-router";
import { buttonClass } from "./buttonClass";

type DataHooks = { [attr: `data-${string}`]: string | undefined };

/**
 * The link above a page's heading back to where it belongs ("← Contacts"):
 * a small ghost button, pulled left so its arrow lines up with the text
 * below. `className` is for the outer element only (`md:hidden`). `onClick`
 * may go elsewhere itself (calling `preventDefault`), such as a step back in
 * history; `to` is still the link's address. A label too long for its place is
 * cut, never the arrow. `state` is the `Link`'s, for the page it opens.
 */
export function BackLink({
  to,
  label,
  className = "",
  onClick,
  state,
  ...data
}: {
  to: To;
  label: string;
  className?: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  state?: unknown;
} & DataHooks) {
  return (
    <Link
      {...data}
      to={to}
      state={state}
      onClick={onClick}
      className={`${buttonClass({ variant: "ghost", size: "sm" })} -ml-3 gap-1 ${className}`}
    >
      <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 truncate">{label}</span>
    </Link>
  );
}
