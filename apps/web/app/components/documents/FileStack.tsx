import type { LocalDocument } from "~/lib/documents/documents.sync";

import { entrySections } from "@caretook/data/i18n";
import { ICON } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { DisturbingWarning } from "./DisturbingWarning";
import { useThumbnail } from "./DocumentsSection";
import { DocumentIcon } from "./DocumentThumb";

/** How many previews the stack shows; the count after it is of all the files. */
const STACK_MAX = 3;

/**
 * A closed Files band's summary: up to three of the files (given newest
 * first) as small overlapped previews (a PDF shows its icon, a picture marked
 * disturbing the warning's, as in the list),
 * then the count. Its label says how many files there are.
 */
export function FileStack({ files }: { files: readonly LocalDocument[] }) {
  const t = useText(entrySections);
  const shown = files.slice(0, STACK_MAX);
  return (
    <span className="flex items-center gap-1.5" data-file-stack="">
      <span role="img" aria-label={t("files.stack", { count: files.length })} className="flex -space-x-3">
        {shown.map((file, i) => (
          <StackPreview key={file.id} file={file} depth={shown.length - i} />
        ))}
      </span>
      <span className="text-muted" aria-hidden="true" data-file-count="">
        {files.length}
      </span>
    </span>
  );
}

function StackPreview({ file, depth }: { file: LocalDocument; depth: number }) {
  const preview = useThumbnail(file);
  return (
    <span
      className="bg-base-300 border-base-100 relative flex size-7 items-center justify-center overflow-hidden rounded-md border-2"
      style={{ zIndex: depth }}
      data-stack-preview={file.id}
    >
      {file.disturbingReason ? (
        <DisturbingWarning reason={file.disturbingReason} compact>
          {null}
        </DisturbingWarning>
      ) : preview ? (
        <img src={preview} alt="" className="size-full object-cover" data-stack-image="" />
      ) : (
        <DocumentIcon
          mime={file.mime}
          className={`text-faint ${ICON}`}
          aria-hidden="true"
          data-stack-icon=""
        />
      )}
    </span>
  );
}
