import { Link } from "react-router";

import { BackLogo, FullLogo } from "~/components/brand";
import { useSiteLanguage } from "../site/language";
import { MARKETING_LINKS, pagePath } from "../site/pages";
import { FRAME_WORDS } from "./frameWords";

/**
 * The demo build's two logos, in its header and footer: the demo's own, linking home (named by its
 * text, which says it's the demo), and its mirror, the way back to the real site. The header has the
 * demo's at the left, the footer (`backFirst`) at the right. Both keep the header logo's sizes at every
 * width: where they don't fit side by side (large text on a phone), the second wraps below, at the right.
 */
export function DemoLogos({ backFirst = false }: { backFirst?: boolean }) {
  const language = useSiteLanguage();
  const own = (
    <Link to={pagePath("home", language)} className="rounded-field py-1">
      <FullLogo />
    </Link>
  );
  const back = (
    <a href={MARKETING_LINKS.mainSite} className="rounded-field py-1">
      <BackLogo lead={FRAME_WORDS[language].header.backTo} />
    </a>
  );
  return (
    <div className="flex w-full flex-wrap items-center gap-x-2 *:last:ml-auto">
      {backFirst ? back : own}
      {backFirst ? own : back}
    </div>
  );
}
