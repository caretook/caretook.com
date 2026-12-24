import type { ReactNode } from "react";

import { useEffect, useRef } from "react";

/**
 * The whole screen a scan and its review share: a native dialog, so it opens over a sheet. Escape and the back
 * gesture ask `onCancel` and close nothing by themselves, and never reach the sheet under it. `behind`: the
 * camera shows through it (app.css hides everything else while it runs); else it is a page of its own.
 */
export function ScanDialog({
  titleId,
  behind = false,
  onCancel,
  children,
  ...data
}: {
  titleId: string;
  behind?: boolean;
  onCancel: () => void;
  children: ReactNode;
  [attr: `data-${string}`]: string | undefined;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const own = dialog.current;
    own?.showModal();
    return () => own?.close();
  }, []);
  return (
    <dialog
      {...data}
      ref={dialog}
      aria-labelledby={titleId}
      data-sheet-aside=""
      className={`text-base-content fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none p-0 backdrop:bg-transparent ${
        behind ? "bg-transparent" : "bg-base-100"
      }`}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onKeyDown={(e) => e.key === "Escape" && e.stopPropagation()}
    >
      {children}
    </dialog>
  );
}
