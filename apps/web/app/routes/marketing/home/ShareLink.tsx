import type { ShareOutcome } from "~/lib/core/share";

import { Check, Share } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui/plain";
import { shareLink, shareUrl } from "~/lib/core/share";

const COPIED_MS = 2000;

/**
 * Shares one of the site's pages: the device's share sheet where there is one, else the link is copied and the
 * button itself says so for a moment, aloud too. A dismissed sheet says nothing. Where neither works the address
 * stands on a line of its own under the row it is in (which wraps), to copy by hand.
 */
export function ShareLink({
  words,
  title,
  path,
}: {
  words: { label: string; copied: string; byHand: string };
  title: string;
  path: string;
}) {
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null);
  useEffect(() => {
    if (outcome !== "copied") return;
    const timer = setTimeout(() => setOutcome(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [outcome]);
  const copied = outcome === "copied";
  // Read after a press only, never while rendering on the server.
  const url = () => shareUrl(window.location.origin, path);
  return (
    <>
      <Button
        variant="ghost"
        className="px-3"
        icon={copied ? Check : Share}
        onClick={() => {
          // A second copy is said again, for its whole moment.
          setOutcome(null);
          void shareLink(navigator, { title, url: url() }).then(setOutcome);
        }}
      >
        {copied ? words.copied : words.label}
      </Button>
      <div role="status" className={outcome === "failed" ? "w-full pb-2 text-base" : "sr-only"}>
        {copied && words.copied}
        {outcome === "failed" && (
          <>
            {words.byHand} <span className="font-medium break-all select-all">{url()}</span>
          </>
        )}
      </div>
    </>
  );
}
