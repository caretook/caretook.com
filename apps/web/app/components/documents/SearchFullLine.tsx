import { scan } from "@caretook/data/i18n";
import { SearchX } from "lucide-react";
import { useGroup } from "~/lib/app-shell/group";
import { useHasText, useSearchFull } from "~/lib/documents/documentText.sync";
import { useText } from "~/lib/i18n/useText";

/**
 * Under a file that is to be kept, in its check: the group's search is full, so its words won't be found. Nothing
 * while there is room. `stored`: the file is one read again; one that has its text stays searchable, and gets no line.
 * `refused`: the server said it is full, which this device may not know (`useSearchFull`).
 * It has no link: following one would leave the check.
 */
export function SearchFullLine({ stored, refused = false }: { stored?: string; refused?: boolean }) {
  const t = useText(scan);
  const { full } = useSearchFull(useGroup().id);
  const hasText = useHasText(stored ?? "");
  if (!(full || refused) || (stored && hasText !== false)) return null;
  return (
    <p role="status" className="text-muted flex items-start gap-1.5 text-sm" data-search-full-line="">
      <SearchX aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {t("searchFull")}
    </p>
  );
}
