import type { QuickEntrySize } from "./QuickEntryBox";

import { jot } from "@caretook/data/i18n";
import { FileUp, ScanText } from "lucide-react";
import { useRef } from "react";
import { IconButton } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

const BUTTON_SIZE = { md: "sm", lg: "md" } as const;
/** Where they sit inside the box's border: at the right edge, or left of the suggestions button when that shows. */
const PLACE: Record<QuickEntrySize, { alone: string; beside: string }> = {
  md: { alone: "top-1.5 right-1.5", beside: "top-1.5 right-12" },
  lg: { alone: "top-3 right-3", beside: "top-3 right-16" },
};

/** The textarea's right padding for this many buttons inside its border. */
export const BUTTON_ROOM: Record<QuickEntrySize, readonly [string, string, string, string]> = {
  md: ["", "pr-11", "pr-22", "pr-33"],
  lg: ["", "pr-16", "pr-30", "pr-44"],
};

/**
 * The way into Jot beside typing and pasting, one icon inside the box's border: on a phone that scans, the scan,
 * whose screen takes a photo or a file too; anywhere else (the website) a file. Never both. Always there for people who may add medications
 * and contacts, with words in the box and lines waiting too.
 */
export function QuickEntryScanButtons({
  size,
  beside,
  accept,
  camera,
  onFiles,
  onScan,
}: {
  size: QuickEntrySize;
  /** The suggestions button shows too. */
  beside: boolean;
  /** The files that can be read here; null: none, or the scan takes them. */
  accept: string | null;
  /** Whether this phone scans. */
  camera: boolean;
  onFiles: (files: readonly File[]) => void;
  onScan: () => void;
}) {
  const t = useText(jot);
  const input = useRef<HTMLInputElement>(null);
  return (
    <span className={`absolute flex gap-1 ${PLACE[size][beside ? "beside" : "alone"]}`}>
      {accept && (
        <>
          <input
            ref={input}
            type="file"
            accept={accept}
            multiple
            hidden
            data-quick-file-input=""
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (files.length) onFiles(files);
            }}
          />
          <IconButton
            label={t("box.pdf")}
            icon={FileUp}
            size={BUTTON_SIZE[size]}
            data-quick-file=""
            onPress={() => input.current?.click()}
          />
        </>
      )}
      {camera && (
        <IconButton
          label={t("box.scan")}
          icon={ScanText}
          size={BUTTON_SIZE[size]}
          data-scan-button="scan"
          onPress={onScan}
        />
      )}
    </span>
  );
}
