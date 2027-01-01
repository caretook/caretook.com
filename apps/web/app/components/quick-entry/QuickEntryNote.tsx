import type { ReadAsChoice } from "~/components/scan";
import type { ReadAs, WaitingScan } from "~/lib/scan/waitingScans";

import { scan } from "@caretook/data/i18n";
import { useId } from "react";
import { SearchFullLine } from "~/components/documents/SearchFullLine";
import { ReadAsMenu, ScanDialog } from "~/components/scan";
import { KeepDocument } from "~/components/scan/KeepDocument";
import { Button, Message } from "~/components/ui";
import { noteWords } from "~/lib/assistant/plainNote";
import { useText } from "~/lib/i18n/useText";
import { onDemo } from "~/lib/marketing/noindex";
import { canKeepPdf, pdfsToKeep, tickPdf } from "~/lib/scan/waitingScans";
import { useLineWords } from "./QuickEntryLine";

/**
 * A line's step where no reader takes its words: the words to read, the other ways to read them in the head
 * (where every check has "Read as"), and the one way on, adding them as a note. A row opens it as any row opens
 * its check, and "Check all" walks to it (`step`, `onSkip`), so a note has no button of its own in the list.
 * Not a check of values: nothing here is edited, and it is the app's modal, the size of its words.
 */
export function QuickEntryNote({
  line,
  ways,
  busy,
  failed,
  step,
  named = 0,
  papers,
  onReadAs,
  onAdd,
  onList,
  onSkip,
  onCancel,
}: {
  line: WaitingScan;
  ways: ReadAsChoice["ways"];
  busy: boolean;
  failed?: string;
  step?: { at: number; of: number };
  /** How many listed medicines the words name, when two or more: offered as a list, each a question. */
  named?: number;
  /** Files are documents here (the `paperwork` flag). */
  papers: boolean;
  onReadAs: (as: ReadAs) => void;
  onAdd: () => void;
  onList: () => void;
  onSkip?: () => void;
  onCancel: () => void;
}) {
  const t = useText(scan);
  const titleId = useId();
  const { title } = useLineWords()(line);
  const text = line.found?.text ?? "";
  const note = line.as === "note";
  return (
    <ScanDialog titleId={titleId} modal ownFocus data-quick-note="" onCancel={onCancel}>
      <div className="space-y-3 p-4">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
          {step && (
            <span className="text-muted ms-2 text-sm font-normal" data-scan-step="">
              {t("review.step", step)}
            </span>
          )}
        </h2>
        {/* The medicines a note names were asked for as that: no other way to read them is offered. */}
        {line.of === undefined && (
          <ReadAsMenu as={line.as} ways={ways} disabled={busy} onChange={(as) => onReadAs(as as ReadAs)} />
        )}
        <p
          className="bg-base-200 rounded-field max-h-[40dvh] overflow-y-auto p-3 text-sm break-words whitespace-pre-wrap"
          data-quick-note-words=""
        >
          {text}
        </p>
        {note && noteWords(text).cut && <p className="text-muted text-sm">{t("jot.cut")}</p>}
        {canKeepPdf(line) && !onDemo() && (
          <KeepDocument
            keep={!!line.keepPdf}
            pdf={!papers}
            disabled={busy}
            onChange={(keep) => tickPdf(line.id, keep)}
          />
        )}
        {pdfsToKeep(line).length > 0 && !onDemo() && <SearchFullLine />}
        {note && !line.saved && named >= 2 && (
          <div className="flex items-center justify-between gap-2" data-quick-named="">
            <p className="text-muted text-sm">{t("jot.named", { count: named })}</p>
            <Button size="sm" className="shrink-0" disabled={busy} data-quick-offer="" onClick={onList}>
              {t("jot.checkNamed")}
            </Button>
          </div>
        )}
        <Message tone="error">{failed}</Message>
        <div className="flex flex-wrap justify-end gap-2" data-scan-foot="">
          <Button disabled={busy} onClick={onCancel}>
            {t("cancel")}
          </Button>
          {onSkip && (
            <Button disabled={busy} data-scan-skip="" onClick={onSkip}>
              {t("review.skip")}
            </Button>
          )}
          {/* A note already saved is read again only for what else is in it: there is nothing to add. */}
          {!line.saved && (
            <Button variant="primary" busy={busy} data-quick-line-go="" onClick={onAdd}>
              {t(note ? "jot.addNote" : "jot.addAsNote")}
            </Button>
          )}
        </div>
      </div>
    </ScanDialog>
  );
}
