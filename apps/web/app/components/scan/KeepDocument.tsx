import { scan } from "@caretook/data/i18n";
import { ToggleField } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * "Keep this document": the one switch, on every check of a file put into Jot (a paper's, a lab report's, a note's).
 * On at first: the file is kept with the entry it makes. Off, it is read and nothing of it is kept.
 */
export function KeepDocument({
  keep,
  pdf,
  help,
  disabled,
  onChange,
}: {
  keep: boolean;
  /** Where files are no documents yet (the `paperwork` flag off): only a PDF may be kept, and is called one. */
  pdf?: boolean;
  /** What off means here, where it is more than the file. */
  help?: string;
  disabled?: boolean;
  onChange: (keep: boolean) => void;
}) {
  const t = useText(scan);
  return (
    <ToggleField
      label={t(pdf ? "jot.keepPdf" : "keepDocument")}
      help={help}
      checked={keep}
      disabled={disabled}
      data-keep-document={keep ? "on" : "off"}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}
