import type { ReactNode, Ref } from "react";

import { common } from "@caretook/data/i18n";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button, IconButton } from "~/components/ui";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { DoubtMark } from "./ScannedMark";

/**
 * One thing scanned, as a row: the one shape for every kind (a device's reading, a medicine's label, a list, a
 * lab report, a note), the same in the scanner's list and in Jot's (B-4058, B-4059). A lead (a device's photo;
 * for the others the kind's round sign), its name, under it what was read with one amber "?" before that line
 * when its check has something in doubt, and a small x. A tap on the row opens its check: the one way to look
 * at it or fix it. The x takes it away with no question; `ScanRowGone` then stands in its place with Undo.
 */
export function ScanRow({
  lead,
  name,
  under,
  more,
  doubt,
  fresh,
  busy,
  onOpen,
  remove,
  openAttrs,
  ...rest
}: {
  lead: ReactNode;
  name: string;
  under?: string;
  /** Further lines under it (how many pages were read). */
  more?: readonly ReactNode[];
  /** Its check has something in doubt. */
  doubt?: boolean;
  /** The newest, just scanned: tinted. */
  fresh?: boolean;
  /** Its check is on its way, or its save: no second tap. */
  busy?: boolean;
  /** Opens its check. With none there is nothing to open: the row only says what it is. */
  onOpen?: () => void;
  remove?: { label: string; onPress: () => void };
  /** Marks for the button that opens it (a place's own `data-` name for its rows). */
  openAttrs?: Record<`data-${string}`, string>;
} & Record<`data-${string}`, string | undefined>) {
  const body = (
    <>
      {/* One 44 px place for every lead, a photo or a kind's sign: the names stand in one column. */}
      <span className="grid size-11 shrink-0 place-items-center">{lead}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium break-words" data-scan-item-name="">
          {keepUnits(name)}
        </span>
        {(under || doubt) && (
          <span className="text-muted flex items-start gap-1.5 text-sm break-words">
            {doubt && <DoubtMark compact className="mt-0.5 size-4 shrink-0" data-scan-item-doubt="" />}
            <span className="min-w-0" data-scan-item-under="">
              {under}
            </span>
          </span>
        )}
        {more?.map((one, i) => (
          <span key={i} className="text-muted block text-sm">
            {one}
          </span>
        ))}
      </span>
    </>
  );
  return (
    <div
      className={`flex min-h-14 items-center gap-1 ps-2 pe-1 ${fresh ? "bg-success/10" : ""}`}
      data-scan-item=""
      {...rest}
    >
      {onOpen ? (
        <button
          type="button"
          className="motion-colors flex min-h-14 min-w-0 flex-1 items-center gap-3 py-1.5 text-start disabled:opacity-60"
          disabled={busy}
          data-scan-item-open=""
          {...openAttrs}
          onClick={onOpen}
        >
          {body}
        </button>
      ) : (
        <div className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-1.5">{body}</div>
      )}
      {remove && (
        <IconButton label={remove.label} icon={X} data-scan-item-remove="" onPress={remove.onPress} />
      )}
    </div>
  );
}

/** A scan nothing came of: `children` say why in the row's shape, with only the x. Nothing was read, so no "?". */
export const ScanRowFailed = ({
  id,
  lead,
  remove,
  children,
}: {
  id?: string;
  lead: ReactNode;
  remove?: { label: string; onPress: () => void };
  children: ReactNode;
}) => (
  <div className="flex min-h-14 items-center gap-3 ps-2 pe-1" data-scan-item-failed="">
    {lead}
    <div id={id} className="min-w-0 flex-1 py-1.5">
      {children}
    </div>
    {remove && <IconButton label={remove.label} icon={X} onPress={remove.onPress} />}
  </div>
);

/** A row the x took away: it says so, with Undo, in the row's own place for a while. */
export function ScanRowGone({
  said,
  onUndo,
  busy,
  children,
  ...rest
}: {
  said: string;
  /** With none, it can no longer be brought back: the line only says what happened. */
  onUndo?: () => void;
  busy?: boolean;
  /** Another way on beside Undo (a saved note read for something else in it). */
  children?: ReactNode;
} & Record<`data-${string}`, string | undefined>) {
  const c = useText(common);
  return (
    <div
      className="bg-info/10 flex min-h-14 items-center justify-between gap-3 px-3 py-1.5 text-sm"
      data-scan-item-gone=""
      {...rest}
    >
      <span className="min-w-0 break-words" data-scan-item-said="">
        {keepUnits(said)}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {children}
        {onUndo && (
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0"
            busy={busy}
            data-scan-item-undo=""
            onClick={onUndo}
          >
            {c("kit.undo")}
          </Button>
        )}
      </span>
    </div>
  );
}

/** A device's photo as a row's lead: 44 px, a spinner over it while it is read. */
export const PhotoLead = ({
  url,
  img,
  reading,
}: {
  url?: string;
  /** The picture's own element, for whoever makes and ends its address (`FileLead`). */
  img?: Ref<HTMLImageElement>;
  reading?: boolean;
}) => (
  <span className="relative block size-11 shrink-0" data-display-photo={reading ? "reading" : "read"}>
    {(url || img) && (
      <img ref={img} src={url} alt="" className="bg-neutral rounded-field size-11 object-cover" />
    )}
    {reading && (
      <span className="rounded-field absolute inset-0 grid place-items-center bg-black/40">
        <span aria-hidden="true" className="loading loading-spinner loading-sm text-white" />
      </span>
    )}
  </span>
);

/** The same lead for a photo in hand as a file (a page's), drawn while it stands. */
export function FileLead({ file, reading }: { file: Blob; reading?: boolean }) {
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (img.current) img.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <PhotoLead img={img} reading={reading} />;
}
