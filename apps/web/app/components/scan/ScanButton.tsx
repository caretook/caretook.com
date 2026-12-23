import { ScanText } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, IconButton } from "~/components/ui";
import { canCapture } from "~/lib/native/textCapture";

/** Whether this phone can scan: not on the web, nor on a phone too old for its reader. False until it is known. */
export function useCanScan() {
  const [can, setCan] = useState(false);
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
 * Opens a scan, on a phone that can: nothing on the web, or on a phone too old for its reader. `compact`: the
 * icon alone, named by its words, where a row has no room for them (Jot's box).
 */
export function ScanButton({
  children,
  compact = false,
  size = "sm",
  className,
  onClick,
}: {
  children: string;
  compact?: boolean;
  /** The compact button's size. */
  size?: "sm" | "md";
  className?: string;
  onClick: () => void;
}) {
  const can = useCanScan();
  if (!can) return null;
  return compact ? (
    <IconButton
      label={children}
      icon={ScanText}
      size={size}
      className={className}
      data-scan-button=""
      onPress={onClick}
    />
  ) : (
    <Button icon={ScanText} block className={className} data-scan-button="" onClick={onClick}>
      {children}
    </Button>
  );
}
