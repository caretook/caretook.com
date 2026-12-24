import type { ReactNode } from "react";

import { ScanText } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui";
import { canCapture } from "~/lib/native/textCapture";

/** Opens a scan, on a phone that can: nothing on the web, or on a phone too old for its reader. */
export function ScanButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  const [can, setCan] = useState(false);
  useEffect(() => {
    let live = true;
    void canCapture().then((yes) => live && setCan(yes));
    return () => {
      live = false;
    };
  }, []);
  if (!can) return null;
  return (
    <Button icon={ScanText} block onClick={onClick}>
      {children}
    </Button>
  );
}
