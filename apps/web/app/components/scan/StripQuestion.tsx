import type { CSSProperties, ReactNode, RefObject } from "react";
import type { RowPiece } from "./useRowStrips";

import { scan as scanText } from "@caretook/data/i18n";
import { Check } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button, Field } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { PhotoFull } from "./PhotoFull";
import { ASIDE } from "./aside";
import { CHANGE, LINE, TAP } from "./reviewParts";

/**
 * One answer to tap. `under`: what tells it from another of the same name (a contact's kind). `pick`: its record's
 * id, or "" for a new one. `values`: every field it sets, where it says more than its own (a range beside a number).
 */
export type StripAnswer = {
  value: string;
  label?: string;
  under?: string;
  pick?: string;
  values?: Partial<Record<string, string>>;
};

/** What is asked of one value read in doubt. */
export type StripAsk = {
  ask: string;
  /** What the value is called: the answered line's name, and the box's. */
  label: string;
  /** The row it was read from, in words. */
  printed?: string;
  /** Those words as other looks read them, each apart from the one before, where another answer comes from one. */
  printedToo?: readonly string[];
  /** In the place of a printed row, where there is none to show: what the scan made of the value. */
  says?: string;
  /** Over those words: what they were read off ("Read from the label:"). */
  from?: string;
  /** One of a page's rows: the words stand quoted, or as `piece` shows them in the photo. */
  quoted?: true;
  /** `piece` shows them among their neighbors in the photo, over the answers; with none, no words stand for it. */
  inTable?: true;
  piece?: RowPiece;
  /** At most three. None is chosen beforehand. */
  answers: readonly StripAnswer[];
  maxLength?: number;
  /** What the reader made of it, where that is no answer to tap: "Other" opens with it, to mend or to keep. */
  read?: string;
  /** "Other" may be left empty, with what that means said under the box. */
  none?: string;
  /** What its line says once it was left empty, where "None" would be another thing. */
  empty?: string;
  /** With no answer to offer, the box of "Other" is open at once; it takes the focus only on a tap. */
  typed?: true;
  /** Nothing was read: "Other" is the first answer, by this name ("Type it"). */
  typeIt?: string;
  /** The answers are short, each with a word under it: they stand side by side. */
  beside?: true;
  /** The answers are all there are (a unit): no "Other". */
  only?: true;
  /** Whose value it is can be left out whole (`onLeaveOut`), by this name ("Not on the label"). */
  leaveOut?: string;
  /** The keys the box asks for. */
  inputMode?: "decimal";
  /** What the box suggests while it holds these words, as the form's own does (a native `datalist`). */
  suggests?: (typed: string) => readonly string[];
};

/** A number a device showed, on its line in a card. */
export const NUMBER = "text-end text-[1.625rem] font-semibold tabular-nums";
/** That line as one button, as wide as the card's others. */
export const NUMBER_TAP =
  "rounded-field motion-colors hover:bg-base-300 flex min-h-13 w-full items-center gap-2 pe-1 text-start";

/** A question's own buttons, never the one on its strip that opens the photo. */
export const ANSWERS = "button:not(:disabled):not([data-scan-enlarge])";

/**
 * What was printed, in words or as its piece of the photo: a quote on its card's own ground, with a soft rule at its
 * start like a note's quote. It has no box, so it never looks like one more answer to tap.
 */
const QUOTE = "border-base-300 border-s-[3px] ps-3";

/** Room round the box in use, for its ring, in pixels. */
const RING = 8;

type BoxControl = {
  id?: string;
  className?: string;
  "aria-label"?: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
};

/** The box of "Other" with its label and what is said under it, or (`bare`) alone, named and described by the question over it. */
function BoxFrame({
  asked,
  name,
  refused,
  bare,
  children,
}: {
  asked: StripAsk;
  name: string;
  refused?: string;
  bare: boolean;
  children: (control: BoxControl) => ReactNode;
}) {
  if (!bare)
    return (
      <Field kind="input" label={asked.label} help={asked.none} error={refused}>
        {children}
      </Field>
    );
  return children({
    className: `input min-w-0 grow ${refused ? "input-error" : ""}`,
    "aria-label": asked.label,
    ...(refused && { "aria-invalid": true as const }),
    "aria-describedby": `scan-ask-${name}-says`,
  });
}

/** A picture held in memory, as an address while it shows. */
export function useAddress(picture: Blob | undefined) {
  const [address, setAddress] = useState<string>();
  useEffect(() => {
    if (!picture) return;
    const made = URL.createObjectURL(picture);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is made with the effect that frees it
    setAddress(made);
    return () => {
      setAddress(undefined);
      URL.revokeObjectURL(made);
    };
  }, [picture]);
  return address;
}

/** Printed words as their photo shows them, at a size to read: a tap opens the whole photo at that line. */
export function PieceImage({
  piece,
  printed,
  size,
}: {
  piece: RowPiece;
  printed: string;
  /** Its width and place in its frame, where not its own width at most. */
  size?: CSSProperties;
}) {
  const t = useText(scanText);
  const address = useAddress(piece.picture);
  const [full, setFull] = useState(false);
  const photo = useAddress(full ? piece.photo : undefined);
  return (
    <>
      {address && (
        <button
          type="button"
          className={`relative block min-h-11 cursor-zoom-in ${size ? "w-full" : "w-fit max-w-full min-w-11"}`}
          aria-label={`${t("review.enlarge")}: ${printed}`}
          data-scan-enlarge=""
          onClick={() => setFull(true)}
        >
          {/* A dark label would melt into a dark card: there, a hairline shows where the photo ends. */}
          <span
            className={`after:rounded-sm relative block after:pointer-events-none after:absolute after:inset-0 after:border after:border-[light-dark(transparent,var(--color-base-300))] ${size ? "" : "w-fit max-w-full"}`}
          >
            <img
              src={address}
              alt=""
              className={size ? "max-w-none" : "max-w-full rounded-sm"}
              style={size ?? { width: piece.wide }}
              data-scan-piece=""
            />
          </span>
        </button>
      )}
      {full && photo && (
        <PhotoFull
          url={photo}
          alt={printed}
          close={t("review.closePhoto")}
          at={piece.at}
          onClose={() => setFull(false)}
        />
      )}
    </>
  );
}

/**
 * The printed words a value was read from, quoted, or the piece of the photo that shows them. Found there, it has
 * the piece's size from the start, so nothing moves when that comes.
 */
export function PrintedPiece({
  ref,
  printed,
  piece,
}: {
  ref?: RefObject<HTMLDivElement | null>;
  printed: string;
  piece?: RowPiece;
}) {
  const t = useText(scanText);
  const cut = !!piece?.picture;
  return (
    <div ref={ref} data-scan-strip={cut ? "picture" : "words"}>
      <div className={QUOTE}>
        <div className="grid min-h-11 grid-cols-[minmax(0,1fr)] items-center *:[grid-area:1/1]">
          {piece && (
            <div
              aria-hidden="true"
              className="max-w-full"
              style={{ width: piece.wide, aspectRatio: piece.ratio }}
            />
          )}
          {cut ? (
            <PieceImage piece={piece} printed={printed} />
          ) : (
            <blockquote className="text-sm font-medium wrap-anywhere whitespace-pre-line">
              {t("review.quoted", { text: printed })}
            </blockquote>
          )}
        </div>
        {piece && <p className={`text-muted pt-1 text-xs ${cut ? "" : "invisible"}`}>{t("review.cutTap")}</p>}
      </div>
    </div>
  );
}

/** A table's row as its photo shows it, between its neighbors. Its room is kept from the start, so nothing moves. */
function RowInTable({
  ref,
  printed,
  piece,
}: {
  ref: RefObject<HTMLDivElement | null>;
  printed: string;
  piece: RowPiece;
}) {
  const t = useText(scanText);
  const cut = !!piece.picture;
  const { wide = 0, end = 1 } = piece.least ?? {};
  // As wide as there is room, but never too small to read: then its sides are cut off, up to where its amount ends.
  const size = { width: `max(100%, ${wide}px)`, marginLeft: `min(0px, 100% - ${Math.round(end * wide)}px)` };
  return (
    <div ref={ref} className="scroll-mt-2" data-scan-strip={cut ? "picture" : "words"}>
      <div className={QUOTE}>
        <div
          className="grid max-w-full grid-cols-[minmax(0,1fr)] items-center overflow-hidden rounded-sm *:[grid-area:1/1]"
          style={{ width: piece.wide }}
        >
          <div aria-hidden="true" style={{ ...size, aspectRatio: piece.ratio }} />
          {cut ? (
            <PieceImage piece={piece} printed={printed} size={size} />
          ) : (
            <blockquote className="text-sm font-medium wrap-anywhere whitespace-pre-line">
              {t("review.quoted", { text: printed })}
            </blockquote>
          )}
        </div>
        <p className={`text-muted max-w-full pt-1 text-xs ${cut ? "" : "invisible"}`}>{t("review.cutTap")}</p>
      </div>
    </div>
  );
}

/**
 * One value a scan isn't sure of, asked with a tap: the question, the printed row it was read from (cut out of the
 * photo, else its words), a few answers and "Other", whose box opens under the row so the two are compared over
 * the keys. Answered, it folds to the value's own line, and a tap opens it again.
 */
export function StripQuestion({
  name,
  asked,
  value,
  unit,
  under,
  matched,
  open,
  step,
  held,
  disabled,
  onAnswer,
  onOpen,
  onTyped,
  refused,
  above,
  title,
  onLeaveOut,
  children,
}: {
  /** The field's key, for `data-scan-ask`. */
  name: string;
  asked: StripAsk;
  /** The value as it stands, said on the answered line, and what stands under it. */
  value: string;
  /** After a number: its unit. */
  unit?: string;
  under?: string | null;
  /** The app found the value among the group's own: answered with no tap, it says so with a green check. */
  matched?: boolean;
  open: boolean;
  /** Which of its card's questions it is ("1 of 2"), beside it. */
  step?: string;
  /** What its box held when another question took its place: it opens with it again. */
  held?: string;
  disabled?: boolean;
  /** An answer tapped, or the words typed in "Other" (none: there is no such value). */
  onAnswer: (answer: StripAnswer) => void;
  onOpen: () => void;
  /** What the box of "Other" holds, at each key; "" once it closes. */
  onTyped?: (text: string) => void;
  /** Why what the box holds can't be the value: said under it. */
  refused?: string;
  /**
   * The question stands in a card, under this picture: the picture is kept in view over the keys in place of a
   * row of its own, the question has no box round it, and answered it is a line like the card's numbers.
   */
  above?: RefObject<HTMLElement | null>;
  /** Over the question: whose value it is, one of a page's rows ("Potassium"). */
  title?: ReactNode;
  /** The last of the answers: whose value it is, is left out whole (`title`). */
  onLeaveOut?: () => void;
  /** What stands with the value whether it is asked or answered (an allergy it matches). */
  children?: ReactNode;
}) {
  const t = useText(scanText);
  const root = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const suggestsId = useId();
  const resting = asked.typed ? (asked.read ?? "") : null;
  const [other, setOther] = useState<string | null>(held || resting);
  const typing = other !== null;
  /** The box opened by a tap takes the focus; one that stands open from the start waits for its own tap. */
  const tapped = useRef(false);
  const type = (text: string | null) => {
    setOther(text);
    onTyped?.(text ?? "");
  };
  // The button tapped goes as the question folds or opens: the focus goes to what took its place, never nowhere.
  const [was, setWas] = useState(open);
  const moved = useRef(false);
  if (was !== open) {
    setWas(open);
    setOther(resting);
  }
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    (open ? root : line).current?.querySelector<HTMLElement>(ANSWERS)?.focus({ preventScroll: true });
  }, [open]);
  // An answer that left the question as it stood (it opened a box of its caller's) moves no focus when it folds later.
  useEffect(() => {
    moved.current = false;
  });
  /** One of a page's rows: others may stand open too, so its box takes neither the focus nor the view by itself. */
  const quoted = !!asked.quoted;
  // The row stays in view over the keys while the person types what it says.
  useEffect(() => {
    if (!typing || (!above && !quoted && !tapped.current)) return;
    const show = () => {
      const own = box.current;
      if (quoted && document.activeElement !== own) return;
      if (!above?.current) return row.current?.scrollIntoView({ block: "start" });
      // The box right under what stands over it (which is held at the top while the box is in use).
      if (!own || document.activeElement !== own) return;
      const asks = root.current?.querySelector("h3")?.offsetHeight ?? 0;
      // The picture is pinned over the fade under the head, so the room left for that (the scroll padding) is its own.
      const list = own.closest("[data-scan-scroll]");
      const fade = list ? parseFloat(getComputedStyle(list).scrollPaddingTop) || 0 : 0;
      own.style.scrollMarginTop = `${above.current.offsetHeight + asks + 2 * RING - fade}px`;
      own.scrollIntoView({ block: "start" });
    };
    const own = box.current;
    if (tapped.current) {
      own?.focus({ preventScroll: true });
      // What was read is in it: typing replaces it.
      own?.select();
    }
    tapped.current = false;
    if (above || quoted) own?.addEventListener("focus", show);
    show();
    const view = window.visualViewport;
    // Once more when the page is drawn anew for the keys: the picture is smaller then.
    const again = () => {
      show();
      if (above) requestAnimationFrame(show);
    };
    view?.addEventListener("resize", again);
    return () => {
      own?.removeEventListener("focus", show);
      view?.removeEventListener("resize", again);
    };
  }, [typing, above, quoted]);

  const answer = (to: StripAnswer) => {
    moved.current = true;
    onAnswer(to);
  };
  if (!open)
    return (
      <div ref={line} data-scan-answered={name}>
        <button
          type="button"
          className={above ? NUMBER_TAP : TAP}
          disabled={disabled}
          aria-label={
            value
              ? t("review.editValue", { label: asked.label, value: unit ? `${value} ${unit}` : value })
              : t("review.addField", { label: asked.label })
          }
          onClick={() => {
            moved.current = true;
            onOpen();
          }}
        >
          {above ? (
            <>
              <span className="text-muted min-w-0 grow text-sm">{asked.label}</span>
              {value ? (
                <span className={NUMBER}>{value}</span>
              ) : (
                <span className="text-muted">{asked.empty ?? t("review.none")}</span>
              )}
              {unit && value && <span className="text-muted text-sm">{unit}</span>}
            </>
          ) : (
            <span className={`${LINE} min-w-0 grow items-start`}>
              <span className="text-muted text-sm wrap-anywhere">{asked.label}</span>
              <span className="min-w-0 wrap-anywhere">
                {matched && (
                  <Check
                    aria-hidden="true"
                    className="text-success me-1 inline size-4 align-[-0.125em]"
                    data-scan-matched=""
                  />
                )}
                {value || <span className="text-muted">{asked.empty ?? t("review.none")}</span>}
                {under && <span className="text-muted block text-sm font-normal">{under}</span>}
              </span>
            </span>
          )}
          {/* An answer is the person's to take back: the word the scanner has beside the kind it found. */}
          <span className={CHANGE} data-scan-reopen="">
            {t("kind.change")}
          </span>
        </button>
        {children}
      </div>
    );

  const leave = onLeaveOut && (
    <Button
      variant={asked.leaveOut ? "outlined" : "ghost"}
      disabled={disabled}
      className={asked.leaveOut ? `${ASIDE} min-h-12` : "min-h-12 px-2"}
      data-scan-leave-out=""
      onClick={() => {
        moved.current = true;
        onLeaveOut();
      }}
    >
      {asked.leaveOut ?? t("review.leaveOut")}
    </Button>
  );
  const stacked = !asked.beside && asked.answers.some((one) => one.under);
  // Two amounts may differ by a point alone (2.3 mg, 23 mg): on the smallest phones they share a row, both in view.
  const halves = asked.beside && !asked.typeIt && asked.answers.length === 2;
  /** The answer that opens the box. */
  const toType = (label: string) => (
    <li>
      <Button
        variant="outlined"
        disabled={disabled}
        className="bg-base-100 h-auto min-h-12 py-2"
        data-scan-other=""
        onClick={() => {
          tapped.current = true;
          type(asked.read ?? "");
        }}
      >
        {label}
      </Button>
    </li>
  );
  const typed = other?.trim() ?? "";
  const cantUse = !typed && !asked.none;
  const view = asked.inTable && asked.piece;
  const says = above && (refused ?? (typing ? asked.none : undefined));
  return (
    <section
      ref={root}
      aria-labelledby={`scan-ask-${name}`}
      // A page's rows ask in a closer card: several are in view, and the box stays clear of a small phone's keys.
      className={
        above
          ? "space-y-2 py-2"
          : `bg-base-200 rounded-box ${asked.quoted ? "space-y-2 p-3" : "space-y-3 p-4"}`
      }
      data-scan-ask={name}
    >
      {title && <p className="text-muted wrap-anywhere">{title}</p>}
      <div className="flex items-baseline justify-between gap-2">
        <h3 id={`scan-ask-${name}`} className="min-w-0 font-semibold">
          {asked.ask}
          {/* In a card the box is named by the question over it, and what is said of it stands there too: a phone's keys cover what is under it. */}
          {says && (
            <span
              id={`scan-ask-${name}-says`}
              role={refused ? "alert" : undefined}
              className={`block text-sm font-normal ${refused ? "text-error-ink" : "text-muted"}`}
            >
              {says}
            </span>
          )}
        </h3>
        {step && (
          <span className="text-muted shrink-0 text-sm" data-scan-ask-step="">
            {step}
          </span>
        )}
      </div>
      {/* Where its row shows, that says it better. */}
      {asked.says && !(view && asked.answers.some((one) => one.value)) && (
        <p className="text-muted text-sm" data-scan-says="">
          {asked.says}
        </p>
      )}
      {asked.quoted && asked.printed && (
        <PrintedPiece ref={row} printed={asked.printed} piece={asked.piece} />
      )}
      {view && asked.printed && <RowInTable ref={row} printed={asked.printed} piece={view} />}
      {!asked.quoted && !asked.inTable && asked.printed && (
        <div ref={row} className="scroll-mt-2" data-scan-strip="words">
          <div className={QUOTE}>
            <p className="text-muted text-sm">{asked.from ?? t("review.source")}</p>
            <p className="font-medium wrap-anywhere whitespace-pre-line">{asked.printed}</p>
            {asked.printedToo?.map((words) => (
              <p
                key={words}
                className="border-base-300 mt-2 border-t pt-2 font-medium wrap-anywhere whitespace-pre-line"
                data-scan-printed-too=""
              >
                {words}
              </p>
            ))}
          </div>
        </div>
      )}
      {typing ? (
        // No form of its own: the check may stand inside one (the vitals form's), and forms don't nest.
        // In a card the button stands beside the box: a phone's number keys have no Enter, and cover what is under it.
        <div className={above ? "flex items-start gap-2" : asked.quoted ? "space-y-1" : "space-y-2"}>
          <BoxFrame asked={asked} name={name} refused={refused} bare={!!above}>
            {(control) => (
              <input
                {...control}
                ref={box}
                data-scan-other-box=""
                // A box that is always there has nothing to close: Back passes it by.
                data-escape-first={asked.typed ? undefined : ""}
                maxLength={asked.maxLength}
                enterKeyHint="done"
                inputMode={asked.inputMode}
                {...(asked.suggests && { list: suggestsId, autoComplete: "off" })}
                // What is typed during a Save would show and not be in it.
                disabled={disabled}
                value={other}
                onChange={(e) => type(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    // It takes the answer, and submits no form the check stands in.
                    e.preventDefault();
                    if (!cantUse && !disabled) answer({ value: typed });
                    return;
                  }
                  if (e.key !== "Escape") return;
                  // The key is this box's: the review under it stays open.
                  e.preventDefault();
                  e.stopPropagation();
                  if (asked.typed) return e.currentTarget.blur();
                  type(null);
                }}
              />
            )}
          </BoxFrame>
          {asked.suggests && (
            <datalist id={suggestsId}>
              {asked.suggests(other).map((one) => (
                <option key={one} value={one} />
              ))}
            </datalist>
          )}
          <div className={`flex justify-end gap-2 ${above ? "shrink-0" : ""}`}>
            {asked.typed && leave}
            {!asked.typed && (
              <Button variant="ghost" onClick={() => type(null)}>
                {t("review.back")}
              </Button>
            )}
            <Button
              variant="outlined"
              disabled={cantUse || disabled}
              data-scan-use=""
              onClick={() => answer({ value: typed })}
            >
              {/* An empty box is an answer where there may be none: the button says what it does. */}
              {t(!typed && asked.none ? "review.leaveOut" : "review.useThis")}
            </Button>
          </div>
        </div>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {asked.typeIt && toType(asked.typeIt)}
          {asked.answers.map((one) => (
            <li
              key={`${one.pick ?? ""} ${one.value}`}
              className={
                stacked ? "w-full" : `max-w-full ${halves ? "max-[22.5rem]:w-[calc(50%-0.25rem)]" : ""}`
              }
            >
              <Button
                variant="outlined"
                block={stacked}
                disabled={disabled}
                className={`bg-base-100 h-auto min-h-12 py-2 ${stacked ? "justify-start text-start" : ""} ${halves ? "max-[22.5rem]:h-full max-[22.5rem]:w-full max-[22.5rem]:px-2" : ""}`}
                data-scan-answer={one.pick ?? one.value}
                onClick={() => answer(one)}
              >
                <span className="min-w-0 wrap-anywhere">
                  {one.label ?? one.value}
                  {one.under && <span className="text-muted block text-sm font-normal">{one.under}</span>}
                </span>
              </Button>
            </li>
          ))}
          {!asked.only && !asked.typeIt && toType(t("review.other"))}
          {leave && <li>{leave}</li>}
        </ul>
      )}
      {children}
    </section>
  );
}
