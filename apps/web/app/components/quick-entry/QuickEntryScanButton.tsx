import type { QuickEntrySize } from "./QuickEntryBox";

import { jot } from "@caretook/data/i18n";
import { FileUp, ScanText } from "lucide-react";
import { useRef } from "react";
import { IconButton } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { PDF_ACCEPT } from "~/lib/scan/readStill";

// The icons inside the box's border (suggestions, scan or file, microphone): one size, one row of places from
// the right edge, and the room the textarea leaves for them. The one place these numbers live: here, with the
// box's own code, since a module of its own would load with every page of the app.

/** The kit's button size for each size of box. */
export const BUTTON_SIZE = { md: "sm", lg: "md" } as const;

/** Where a button sits inside the box's border, by how many buttons are at its right. */
export const BUTTON_PLACE: Record<QuickEntrySize, readonly [string, string, string]> = {
  md: ["top-1.5 right-1.5", "top-1.5 right-12", "top-1.5 right-22.5"],
  lg: ["top-3 right-3", "top-3 right-16", "top-3 right-29"],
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
    <span className={`absolute flex gap-1 ${BUTTON_PLACE[size][beside ? 1 : 0]}`}>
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
            label={t(accept === PDF_ACCEPT ? "box.pdf" : "box.file")}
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
