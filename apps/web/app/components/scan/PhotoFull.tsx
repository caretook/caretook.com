import type { ScanBox } from "@caretook/data/domain";
import type { PointerEvent as ReactPointerEvent } from "react";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui";
import { readScale } from "~/lib/scan/rowStrip";

const MOST = 6;
const DOUBLE_TAP = 2.5;

type View = { scale: number; x: number; y: number };
const WHOLE: View = { scale: 1, x: 0, y: 0 };

/**
 * A photo over the whole screen, to check what was read against it: two fingers enlarge it, one drags it once
 * enlarged, a double tap goes in and out. A native dialog, so it opens over the check it was tapped in; the
 * picture is the caller's (an object URL) and is kept nowhere here. Shared by every check that shows a photo.
 */
export function PhotoFull({
  url,
  alt,
  close,
  at,
  onClose,
}: {
  url: string;
  alt: string;
  /** The close button's name. */
  close: string;
  /** It opens enlarged on this part of it: a printed line, in the read picture's pixels (`ScanPicture`). */
  at?: ScanBox;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const own = dialog.current;
    own?.showModal();
    return () => own?.close();
  }, []);
  const [view, setView] = useState(WHOLE);
  /** Where the line lies on the screen before anything is enlarged. */
  const [mark, setMark] = useState<ScanBox | null>(null);
  /** The fingers down, by pointer id, each where it last was. */
  const down = useRef(new Map<number, { x: number; y: number }>());
  const held = (box: HTMLElement, next: View): View => {
    const scale = Math.min(MOST, Math.max(1, next.scale));
    const far = { x: (box.clientWidth * (scale - 1)) / 2, y: (box.clientHeight * (scale - 1)) / 2 };
    return {
      scale,
      x: Math.min(far.x, Math.max(-far.x, next.x)),
      y: Math.min(far.y, Math.max(-far.y, next.y)),
    };
  };
  /** The line in the middle, as wide as the screen where that is no more than fingers could enlarge it. */
  const toLine = (image: HTMLImageElement) => {
    const box = image.parentElement?.parentElement;
    const own = { width: image.naturalWidth, height: image.naturalHeight };
    if (!at || !box || !own.width) return;
    const shown = Math.min(box.clientWidth / own.width, box.clientHeight / own.height);
    const each = shown * readScale(own);
    const scale = Math.min(MOST, Math.max(1, (box.clientWidth * 0.95) / (at.width * each)));
    setMark({
      x: (box.clientWidth - own.width * shown) / 2 + at.x * each,
      y: (box.clientHeight - own.height * shown) / 2 + at.y * each,
      width: at.width * each,
      height: at.height * each,
    });
    setView(
      held(box, {
        scale,
        x: -((at.x + at.width / 2) * each - (own.width * shown) / 2) * scale,
        y: -((at.y + at.height / 2) * each - (own.height * shown) / 2) * scale,
      }),
    );
  };
  const spread = () => {
    const [a, b] = [...down.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const was = down.current.get(e.pointerId);
    if (!was) return;
    const before = spread();
    down.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const after = spread();
    const box = e.currentTarget;
    const by = { x: e.clientX - was.x, y: e.clientY - was.y };
    if (down.current.size >= 2 && before > 0 && after > 0)
      setView((now) =>
        held(box, { scale: now.scale * (after / before), x: now.x + by.x / 2, y: now.y + by.y / 2 }),
      );
    else if (down.current.size === 1)
      setView((now) => (now.scale > 1 ? held(box, { ...now, x: now.x + by.x, y: now.y + by.y }) : now));
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    down.current.delete(e.pointerId);
  };
  return (
    <dialog
      ref={dialog}
      aria-label={alt}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-black p-0 backdrop:bg-black"
      data-scan-photo-full={view.scale.toFixed(2)}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        className="size-full touch-none overflow-hidden"
        onPointerDown={(e) => {
          // The finger stays ours when it leaves the picture. Only a real finger's: an event a script made
          // has a pointer the browser doesn't hold, and capturing that throws.
          if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
          down.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={() => setView((now) => (now.scale > 1 ? WHOLE : { ...WHOLE, scale: DOUBLE_TAP }))}
      >
        <div
          className="relative size-full"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        >
          <img
            src={url}
            alt={alt}
            draggable={false}
            onLoad={(e) => toLine(e.currentTarget)}
            className="size-full object-contain select-none"
          />
          {mark && (
            <div
              aria-hidden="true"
              className="outline-primary pointer-events-none absolute rounded-xs outline-2 outline-offset-2"
              style={{ left: mark.x, top: mark.y, width: mark.width, height: mark.height }}
              data-scan-photo-mark=""
            />
          )}
        </div>
      </div>
      <Button
        variant="ghost"
        icon={X}
        label={close}
        className="bg-base-100/90 absolute end-2 top-[max(env(safe-area-inset-top),0.5rem)] size-11"
        data-scan-photo-close=""
        onClick={onClose}
      />
    </dialog>
  );
}
