import type { ReactNode } from "react";

import { useEffect, useRef } from "react";

/**
 * The whole screen a scan and its review share: a native dialog, so it opens over a sheet. Escape and the back
 * gesture ask `onCancel` and close nothing by themselves, and never reach the sheet under it. `behind`: the
 * camera shows through it (app.css hides everything else while it runs); else it is a page of its own.
 * `modal`: not the whole screen but the app's modal, the size of what it holds and the width of a sheet's card,
 * the page dimmed behind it. Opened from a sheet's card (Jot) it stands in that card's place: app.css hides the
 * card while it is open, so there is one modal, never one over another.
 */
export function ScanDialog({
  titleId,
  behind = false,
  modal = false,
  onCancel,
  children,
  ...data
}: {
  titleId: string;
  behind?: boolean;
  modal?: boolean;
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
      data-scan-modal={modal ? "" : undefined}
      className={
        modal
          ? "text-base-content bg-base-100 rounded-box fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg overflow-y-auto overscroll-contain p-0 shadow-xl backdrop:bg-(--sheet-scrim) backdrop:backdrop-blur-sm"
          : `text-base-content fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none p-0 backdrop:bg-transparent ${
              behind ? "bg-transparent" : "bg-base-100"
            }`
      }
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
