import type { WordyFile } from "~/lib/documents/documentText.sync";

import { settings } from "@caretook/data/i18n";
import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router";
import { SettingsCard } from "~/components/settings";
import { LINK } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { formatNumber } from "~/lib/core/format";
import { mostWordsQuery, useSearchFull } from "~/lib/documents/documentText.sync";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { MOST_WORDS_ID } from "~/lib/care-groups/urls";
import { GROUP_TEXT_LIMIT } from "@caretook/data/domain";

const NO_FILES: WordyFile[] = [];
/** How long the card holds its place on arrival: the cards over it load meanwhile, and push it down. */
const HOLD_MS = 3000;

/** Brings the card into view for a link to it, and keeps it there until the page has settled or is touched. */
function useArrival(shown: boolean) {
  const card = useRef<HTMLDivElement>(null);
  const { hash, key } = useLocation();
  useEffect(() => {
    if (!shown || hash !== `#${MOST_WORDS_ID}`) return;
    const over = new AbortController();
    const show = () => card.current?.scrollIntoView({ block: "start" });
    // Its first look comes at once: that is the arrival.
    const grown = new ResizeObserver(show);
    grown.observe(document.body);
    const timer = setTimeout(() => over.abort(), HOLD_MS);
    over.signal.addEventListener("abort", () => {
      grown.disconnect();
      clearTimeout(timer);
    });
    for (const type of ["pointerdown", "wheel", "touchstart", "keydown"])
      window.addEventListener(type, () => over.abort(), { signal: over.signal, passive: true });
    return () => over.abort();
  }, [shown, hash, key]);
  return card;
}

/**
 * "Files with the most words", for owners and admins, who have every file's text on the device: how full the group's
 * search is, then the files that fill it, most first, each opening its own sheet, where it is removed. Nothing while
 * no file has words.
 */
export function MostWords({ groupId }: { groupId: string }) {
  const t = useText(settings);
  const language = useLanguage();
  const { share, full } = useSearchFull(groupId);
  const query = mostWordsQuery(groupId);
  const files = useLiveQuery<WordyFile>(query.sql, query.params, NO_FILES);
  const card = useArrival(files.length > 0);
  if (!files.length) return null;
  const percent = (part: number) => formatNumber(part * 100, 1, language);
  return (
    <div ref={card} id={MOST_WORDS_ID} className="scroll-mt-20">
      <SettingsCard id="most-words" title={t("mostWords.title")}>
        <div className="space-y-2">
          <p>{t("mostWords.about")}</p>
          <p data-search-used="">
            {full ? t("mostWords.full") : t("mostWords.used", { percent: percent(share) })}
          </p>
          <progress
            className="progress progress-primary w-full"
            aria-label={t("mostWords.bar")}
            value={Math.min(share, 1)}
            max={1}
          />
        </div>
        <ul className="divide-base-300 divide-y">
          {files.map(({ id, name, entry_id, length }) => {
            const part = length / GROUP_TEXT_LIMIT;
            return (
              <li
                key={id}
                className="flex min-h-11 items-baseline justify-between gap-3 py-2.5"
                data-wordy-file={id}
              >
                <Link to={appUrls.entryFile(groupId, entry_id, id)} className={`${LINK} min-w-0 break-words`}>
                  {name}
                </Link>
                <span className="text-muted shrink-0 text-sm">
                  {part < 0.001 ? t("mostWords.little") : t("mostWords.share", { percent: percent(part) })}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="text-muted text-sm">{t("mostWords.help")}</p>
      </SettingsCard>
    </div>
  );
}
