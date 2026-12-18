import type { ReactNode } from "react";
import { Link } from "react-router";

import { BackLogo, FullLogo } from "~/components/brand";
import { useSiteLanguage } from "../site/language";
import { MARKETING_LINKS, pagePath } from "../site/pages";
import { FRAME_WORDS } from "./frameWords";

/**
 * The demo build's two logos, in its header and footer: the demo's own at the left, linking home (named
 * by its text, which says it's the demo), and its mirror at the right, the way back to the real site. The
 * footer's (`size="footer"`) are a few steps smaller than the header's; each link stays 44px tall to tap.
 * Where they don't fit side by side (large text on a phone), the second wraps below, at the right.
 * `middle` (the footer's links) sits centered between them.
 */
export function DemoLogos({ size = "header", middle }: { size?: "header" | "footer"; middle?: ReactNode }) {
  const language = useSiteLanguage();
  const link = "flex min-h-11 items-center rounded-field py-1";
  return (
    <div className="flex w-full flex-wrap items-center gap-x-2 *:last:ml-auto">
      <Link to={pagePath("home", language)} className={link}>
        <FullLogo size={size} />
      </Link>
      {middle && <div className="flex-1">{middle}</div>}
      <a href={MARKETING_LINKS.mainSite} className={link}>
        <BackLogo lead={FRAME_WORDS[language].header.backTo} size={size} />
      </a>
    </div>
  );
}
