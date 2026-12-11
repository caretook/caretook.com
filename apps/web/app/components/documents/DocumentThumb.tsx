import type { LucideProps } from "lucide-react";
import type { ReactNode } from "react";
import type { LocalDocument } from "~/lib/documents/documents.sync";

import { FileText, Image as ImageIcon } from "lucide-react";
import { ICON } from "~/components/ui";

/** The icon a file shows where it has no picture: a PDF's page, else an image's. */
export function DocumentIcon({ mime, ...rest }: { mime: LocalDocument["mime"] } & LucideProps) {
  return mime === "application/pdf" ? <FileText {...rest} /> : <ImageIcon {...rest} />;
}

/**
 * A file row's thumbnail: `children` when given (a disturbing mark), else the
 * preview (`alt` names it), else the file's kind icon. One look for ready and
 * waiting rows.
 */
export function DocumentThumb({
  mime,
  preview,
  alt,
  children,
}: {
  mime: LocalDocument["mime"];
  preview: string | null;
  alt: string;
  children?: ReactNode;
}) {
  return (
    <span className="bg-base-300/40 flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg">
      {children ??
        (preview ? (
          <img src={preview} alt={alt} className="size-full object-cover" data-document-preview="" />
        ) : (
          <DocumentIcon
            mime={mime}
            className={`text-faint ${ICON}`}
            aria-hidden="true"
            data-document-icon=""
          />
        ))}
    </span>
  );
}
