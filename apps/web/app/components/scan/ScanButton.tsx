import { ClipboardPaste, ScanText } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, IconButton } from "~/components/ui";
import { canCapture } from "~/lib/native/textCapture";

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
 * icon). One button in every place either way. `compact`: the icon alone, named by its words, where a row has
 * no room for them (Jot's box).
 */
export function ScanButton({
  children,
  paste,
  compact = false,
  size = "sm",
  className,
  onClick,
}: {
  children: string;
  /** What it says where there is only pasting. */
  paste: string;
  compact?: boolean;
  /** The compact button's size. */
  size?: "sm" | "md";
  className?: string;
  onClick: () => void;
}) {
  const can = useCanScan();
  if (can === null) return null;
  const icon = can ? ScanText : ClipboardPaste;
  const label = can ? children : paste;
  const way = can ? "scan" : "paste";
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
    <Button icon={icon} block className={className} data-scan-button={way} onClick={onClick}>
      {label}
    </Button>
  );
}
