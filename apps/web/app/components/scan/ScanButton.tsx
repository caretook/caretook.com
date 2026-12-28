import { ClipboardPaste, ScanText } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, IconButton } from "~/components/ui";
import { isNativeApp } from "~/lib/native/platform";
import { canCapture } from "~/lib/native/textCapture";
import { JotWaiting } from "./JotWaiting";

/**
 * Whether this phone can scan: not on the website, nor on a phone too old for its reader. Null until it is
 * known, so nothing is offered that the next moment takes back.
 */
export function useCanScan(): boolean | null {
  const [can, setCan] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void canCapture().then((yes) => live && setCan(yes));
    return () => {
      live = false;
    };
  }, []);
  return can;
}

/**
 * Opens a scan (`ScanScreen`): on a phone that can, by its camera, a photo or a PDF, and it says so (`children`);
 * on the website, or a phone too old for its reader, by pasted text, and it says that (`paste`, with a paste
 * icon; `pdf` on the website, which reads a PDF's own text too). One button in every place either way; beside it, while something waits in Jot, the way to that (`JotWaiting`),
 * since the form the button is on may cover the frame's own. `compact`: the icon alone, named by its words, where a row has
 * no room for them (Jot's box).
 */
export function ScanButton({
  children,
  paste,
  pdf,
  compact = false,
  size = "sm",
  className,
  scans = true,
  pastes = true,
  photos = false,
  onClick,
}: {
  children: string;
  compact?: boolean;
  /** The compact button's size. */
  size?: "sm" | "md";
  className?: string;
  /** Whether a scan is offered here, and pasted text: a way that is switched off (a feature flag) shows no button. */
  scans?: boolean;
  onClick: () => void;
} & (
  | {
      pastes?: boolean;
      /** What it says where there is only pasting (a phone too old to scan). */
      paste: string;
      /** What it says where a PDF can be read as well as pasted text (the website). */
      pdf: string;
    }
  // A caller that offers no pasting has no words for it: where a scan can't be had, nothing shows.
  | { pastes: false; paste?: undefined; pdf?: undefined }
) & {
    /** What it opens takes a photo wherever it is, the website too: the same button everywhere. */
    photos?: boolean;
  }) {
  const can = useCanScan();
  if (!photos && (can === null || !(can ? scans : pastes))) return null;
  const scan = photos || can;
  const icon = scan ? ScanText : ClipboardPaste;
  const label = scan ? children : ((isNativeApp() ? paste : pdf) ?? children);
  const way = scan ? "scan" : "paste";
  return compact ? (
    <IconButton
      label={label}
      icon={icon}
      size={size}
      className={className}
      data-scan-button={way}
      onPress={onClick}
    />
  ) : (
    <div className={`flex items-center gap-3 ${className ?? ""}`}>
      <div className="min-w-0 grow">
        <Button icon={icon} block data-scan-button={way} onClick={onClick}>
          {label}
        </Button>
      </div>
      <JotWaiting />
    </div>
  );
}
