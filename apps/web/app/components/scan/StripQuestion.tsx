import type { ReactNode } from "react";

import { scan as scanText } from "@caretook/data/i18n";
import { useEffect, useRef, useState } from "react";
import { Button, Field, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { LINE, TAP } from "./reviewParts";

/** One answer to tap. `under`: what tells it from another of the same name (a contact's kind). `pick`: its record's id, or "" for a new one. */
export type StripAnswer = { value: string; label?: string; under?: string; pick?: string };

/** What is asked of one value read in doubt. */
export type StripAsk = {
  ask: string;
  /** What the value is called: the answered line's name, and the box's. */
  label: string;
  /** The row it was read from: as a picture, and in words, which stand where there is no picture. */
  strip?: Blob;
  printed?: string;
  /** Over those words: what they were read off ("From the label:"). */
  from?: string;
  /** At most three. None is chosen beforehand. */
  answers: readonly StripAnswer[];
  maxLength?: number;
  /** What the reader made of it, where that is no answer to tap: "Other" opens with it, to mend or to keep. */
  read?: string;
  /** "Other" may be left empty, with what that means said under the box. */
  none?: string;
  /** With no answer to offer, the box of "Other" is open at once; it takes the focus only on a tap. */
  typed?: true;
};

/** A picture held in memory, as an address while it shows. */
function useAddress(picture: Blob | undefined) {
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

/**
 * One value a scan isn't sure of, asked with a tap: the question, the printed row it was read from (cut out of the
 * photo, else its words), a few answers and "Other", whose box opens under the row so the two are compared over
 * the keys. Answered, it folds to the value's own line, and a tap opens it again.
 */
export function StripQuestion({
  name,
  asked,
  value,
  under,
  heads,
  open,
  first,
  disabled,
  onAnswer,
  onOpen,
  children,
}: {
  /** The field's key, for `data-scan-ask`. */
  name: string;
  asked: StripAsk;
  /** The value as it stands, said on the answered line, and what stands under it. */
  value: string;
  under?: string | null;
  /** It is the record's name: answered, it heads the record, with no label. */
  heads?: boolean;
  open: boolean;
  /** Save waits for this answer: said under the question. */
  first?: boolean;
  disabled?: boolean;
  /** An answer tapped, or the words typed in "Other" (none: there is no such value). */
  onAnswer: (answer: StripAnswer) => void;
  onOpen: () => void;
  /** What stands with the value whether it is asked or answered (an allergy it matches). */
  children?: ReactNode;
}) {
  const t = useText(scanText);
  const address = useAddress(open ? asked.strip : undefined);
  const root = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const resting = asked.typed ? (asked.read ?? "") : null;
  const [other, setOther] = useState<string | null>(resting);
  /** The box opened by a tap takes the focus; one that stands open from the start waits for its own tap. */
  const tapped = useRef(false);
  const typing = other !== null;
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
    (open ? root : line).current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [open]);
  // The row stays in view over the keys while the person types what it says.
  useEffect(() => {
    if (!typing || !tapped.current) return;
    tapped.current = false;
    box.current?.focus({ preventScroll: true });
    box.current?.select();
    const show = () => row.current?.scrollIntoView({ block: "start" });
    show();
    const view = window.visualViewport;
    view?.addEventListener("resize", show);
    return () => view?.removeEventListener("resize", show);
  }, [typing]);

  const answer = (to: StripAnswer) => {
    moved.current = true;
    onAnswer(to);
  };
  if (!open)
    return (
      <div ref={line} data-scan-answered={name}>
        <button
          type="button"
          className={TAP}
          disabled={disabled}
          aria-label={
            value
              ? t("review.editValue", { label: asked.label, value })
              : t("review.addField", { label: asked.label })
          }
          onClick={() => {
            moved.current = true;
            onOpen();
          }}
        >
          <span className={heads ? "min-w-0 grow" : `${LINE} min-w-0 grow items-start`}>
            {!heads && <span className="text-muted text-sm wrap-anywhere">{asked.label}</span>}
            <span className={`min-w-0 wrap-anywhere ${heads ? "font-medium" : ""}`}>
              {value || <span className="text-muted">{t("review.none")}</span>}
              {under && <span className="text-muted block text-sm font-normal">{under}</span>}
            </span>
          </span>
        </button>
        {children}
      </div>
    );

  const stacked = asked.answers.some((one) => one.under);
  const typed = other?.trim() ?? "";
  const cantUse = !typed && !asked.none;
  return (
    <section
      ref={root}
      aria-labelledby={`scan-ask-${name}`}
      className="bg-base-200 rounded-box space-y-3 p-4"
      data-scan-ask={name}
    >
      <h3 id={`scan-ask-${name}`} className="font-semibold">
        {asked.ask}
      </h3>
      {(asked.strip ?? asked.printed) && (
        <div ref={row} className="scroll-mt-2" data-scan-strip={address ? "picture" : "words"}>
          {address ? (
            <figure className="rounded-field border-base-300 bg-base-100 relative overflow-hidden border">
              <img src={address} alt={asked.printed ?? ""} className="max-h-40 w-full object-contain" />
              <figcaption className="text-muted px-2 pb-1 text-end text-xs">{t("review.cut")}</figcaption>
            </figure>
          ) : (
            <div className="rounded-field border-base-300 bg-base-100 border px-3 py-2">
              <p className="text-muted text-sm">{asked.from ?? t("review.source")}</p>
              <p className="font-medium wrap-anywhere whitespace-pre-line">{asked.printed}</p>
            </div>
          )}
        </div>
      )}
      {first && <Message tone="error">{t("review.answerFirst")}</Message>}
      {typing ? (
        // No form of its own: the check may stand inside one, and forms don't nest.
        <div className="space-y-2">
          <Field label={asked.label} help={asked.none} kind="input">
            {(control) => (
              <input
                {...control}
                ref={box}
                data-scan-other-box=""
                maxLength={asked.maxLength}
                enterKeyHint="done"
                value={other}
                onChange={(e) => setOther(e.target.value)}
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
                  setOther(null);
                }}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2">
            {!asked.typed && (
              <Button variant="ghost" onClick={() => setOther(null)}>
                {t("review.back")}
              </Button>
            )}
            <Button
              variant="outlined"
              disabled={cantUse || disabled}
              data-scan-use=""
              onClick={() => answer({ value: typed })}
            >
              {t("review.useThis")}
            </Button>
          </div>
        </div>
      ) : (
        <ul className={stacked ? "space-y-2" : "flex flex-wrap gap-2"}>
          {asked.answers.map((one) => (
            <li key={`${one.pick ?? ""} ${one.value}`} className={stacked ? undefined : "max-w-full"}>
              <Button
                variant="outlined"
                block={stacked}
                disabled={disabled}
                className={`bg-base-100 h-auto min-h-12 py-2 ${stacked ? "justify-start text-start" : ""}`}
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
          <li>
            <Button
              variant="outlined"
              disabled={disabled}
              className="bg-base-100 h-auto min-h-12 py-2"
              data-scan-other=""
              onClick={() => {
                tapped.current = true;
                setOther(asked.read ?? "");
              }}
            >
              {t("review.other")}
            </Button>
          </li>
        </ul>
      )}
      {children}
    </section>
  );
}
