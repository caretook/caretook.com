import type { LucideIcon } from "lucide-react";
import type { FieldControl } from "../fieldIds";

import type { ComponentProps, FocusEvent, KeyboardEvent, ReactNode, Ref, RefObject } from "react";

import { useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import {
  ComboBox as AriaComboBox,
  ComboBoxStateContext,
  Header,
  Input,
  InputContext,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  Popover as AriaPopover,
  useContextProps,
} from "react-aria-components";
import { SURFACE } from "../styles";
import { useKitText } from "../kitWords";
import { usePressed } from "./usePressed";

/**
 * One choice in a combo box: `description` is a second, dimmer line; `icon` says what it is (decorative).
 * `mark` is the caller's own picture in the icon's place (an avatar, a coloured chip; decorative too),
 * and its description wraps rather than being cut.
 */
export type ComboBoxOption = {
  id: string;
  label: string;
  description?: string;
  icon?: LucideIcon;
  mark?: ReactNode;
};

/** A titled run of choices after the plain ones (ids unique across the whole list); with none, it isn't shown. */
export type ComboBoxSection = { id: string; heading: string; options: readonly ComboBoxOption[] };

/** Every choice is shown as given: the caller filters. */
const SHOW_ALL = () => true;

/**
 * Given as React Aria's `items` so it filters nothing itself (the choices are the list's
 * children): its filter swaps the sections' nodes for copies once the text changes, and React's
 * development build, comparing the two, reads a field that throws ("childNodes is not supported").
 */
const UNFILTERED: readonly object[] = [];

/** The text field: an input, or with `multiline` a textarea. Both types, so one ref fits either. */
type TextField = HTMLInputElement & HTMLTextAreaElement;

/** The list's tallest, in px, unless the caller says (`listMaxHeight`); a longer one scrolls. */
const LIST_MAX_HEIGHT = 288;

const CREATE = "\u0000create";
const ITEM =
  "rounded-field cursor-pointer px-3 py-2 outline-none data-[focused]:bg-base-200 data-[disabled]:opacity-50";
/** With an icon: the icon in a first column, beside the label and description. */
const ICON_ITEM = "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3";

/**
 * A text field with a list of choices under it (React Aria: the list opens
 * on focus, arrow keys move, Enter or a tap picks, Escape closes the list and
 * then the field). The caller owns the text and filters `options` itself;
 * the combo box shows them as given. With `onCreate`, typed text that isn't
 * empty adds a last choice, `createLabel(text)`, that calls it. `sections`
 * come between the plain options and that last choice, each under its
 * heading (a named group); picking one of theirs calls `onSelect` too.
 *
 * `onClose` is called when the field loses focus or Escape is pressed with
 * the list closed, so a caller showing it in place of a button can go back.
 *
 * `opensOn="typing"` is for a free-text name with suggestions (a condition,
 * later an allergy or a medication): focus opens nothing, the first typed
 * character opens the list, and an empty field shows none (clearing it
 * closes the list); a pick closes it until the text changes again. The
 * default, `"focus"`, opens it on focus to browse; a pick closes it, and
 * it stays closed (even when the caller clears the text) until the field is
 * typed in, tapped, arrowed into or left.
 *
 * `staysOpen` (focus mode) is for picking several in a row: a pick leaves
 * the list open, and the cursor in the field, for the next; Escape, a tap
 * elsewhere or leaving the field closes it.
 *
 * `reopenOn` is for a filter beside the field (type chips, say): when it changes, the cursor goes back in the field and its list
 * opens again (when there's text to list for), showing what the filter left.
 *
 * `control` puts it inside a `Field`: the field's control props (its id,
 * `aria-invalid`, `aria-describedby` and classes) go on the text input, with
 * the input's own `name` (it then posts the text) and `maxLength`.
 *
 * On its own it is a field's full size, so it matches the form around it.
 *
 * `multiline` makes the field a textarea, as tall as its text, for a value
 * that wraps or holds line breaks (an address): an input would drop them.
 * Enter still picks a highlighted choice; with none, it's the caller's to
 * handle, or it breaks the line. Its classes come from `control`.
 *
 * `submitsOnEnter` is for a free-text field in a form whose list only
 * suggests (a phone's label): Enter with no choice highlighted submits the
 * form, as a plain input does, though the list is open (React Aria would
 * only close it): through its default button, so not while that is disabled. B-3122.
 */
export function ComboBox({
  label,
  placeholder,
  options,
  sections,
  inputValue,
  onInputChange,
  onSelect,
  createLabel,
  createMark,
  onCreate,
  emptyText,
  listMaxHeight = LIST_MAX_HEIGHT,
  onClose,
  focusOnMount,
  opensOn = "focus",
  reopenOn,
  staysOpen = false,
  multiline = false,
  submitsOnEnter = false,
  control,
  className = "",
}: {
  /** The field's accessible name. */
  label: string;
  placeholder?: string;
  options: readonly ComboBoxOption[];
  /** Titled runs of choices after `options`. */
  sections?: readonly ComboBoxSection[];
  inputValue: string;
  onInputChange: (text: string) => void;
  onSelect: (id: string) => void;
  createLabel?: (text: string) => string;
  /** The last choice's `mark`, so it lines up with choices that have one. */
  createMark?: ReactNode;
  onCreate?: (text: string) => void;
  /** Shown in the list when nothing matches and there's nothing to create. */
  emptyText?: string;
  /** The list's tallest, in px (never more than the room there is). */
  listMaxHeight?: number;
  /** The field lost focus (`blur`, focus is elsewhere now: `to`, the control pressed or focused, if any) or Escape was pressed with the list closed (`escape`). */
  onClose?: (reason: "blur" | "escape", to?: Element | null) => void;
  /** Put the cursor in the field when it appears (it replaced the button that opened it). */
  focusOnMount?: boolean;
  /** When the list opens: on `focus` (browse every choice), or on `typing` (nothing for an empty field). */
  opensOn?: "focus" | "typing";
  /** A value that, when it changes, puts the cursor back in the field and opens its list (a filter beside it). */
  reopenOn?: unknown;
  /** Focus mode: a pick leaves the list open for the next one. */
  staysOpen?: boolean;
  /** A textarea that grows with its text, keeping its line breaks. */
  multiline?: boolean;
  /** Enter with no choice highlighted submits the field's form, the list open or not. */
  submitsOnEnter?: boolean;
  /** From a `Field`'s render prop, plus the input's `name` and `maxLength`. */
  control?: FieldControl & { name?: string; maxLength?: number; enterKeyHint?: "done" };
  /** Classes for the outer element. */
  className?: string;
}) {
  const words = useKitText();
  const pressed = usePressed();
  const open = useRef(false);
  const input = useRef<TextField>(null);
  // Known before the field can be focused: a list that is open can't move to another container.
  const [dialog, setDialog] = useState<Element>();
  useLayoutEffect(() => setDialog(input.current?.closest("dialog") ?? undefined), []);
  // Focused by the combo box itself (as it appears, or on `reopenOn`): it opens the list,
  // once the focus's own scroll is past (`OpenAfterScroll`), so focus alone doesn't meanwhile.
  const [placing, setPlacing] = useState(focusOnMount ? { opens: opensOn === "focus" } : null);
  const [lastReopen, setLastReopen] = useState(() => reopenOn);
  if (!Object.is(lastReopen, reopenOn)) {
    setLastReopen(() => reopenOn);
    setPlacing({ opens: true });
  }
  const titled = (sections ?? []).filter((section) => section.options.length > 0);
  const typed = inputValue.trim();
  const create =
    onCreate && typed
      ? { id: CREATE, label: createLabel ? createLabel(typed) : typed, mark: createMark }
      : null;
  // Typing mode: an empty field has no list, so React Aria closes it (and
  // won't open it) once the collection is empty and empty ones aren't allowed.
  // Nor does the text a pick just put in (React Aria would reopen on it).
  const [picked, setPicked] = useState<string | null>(null);
  // Focus mode: closed after a pick (React Aria would reopen it on the text
  // the caller then puts in) until the field is typed in, tapped, arrowed into or left.
  const [quiet, setQuiet] = useState(false);
  const pickedLabel = useRef<string | null>(null);
  const [woken, setWoken] = useState(0);
  const listed = opensOn === "focus" ? !quiet : typed !== "" && inputValue !== picked;
  const wake = () => {
    if (!quiet) return;
    setQuiet(false);
    setWoken((n) => n + 1);
  };

  const field = {
    placeholder,
    ref: input,
    autoComplete: "off",
    onBlur: (e: FocusEvent) => {
      setQuiet(false);
      onClose?.("blur", pressed() ?? e.relatedTarget);
    },
    onPointerDown: wake,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Escape") setPlacing(null);
      if (e.key === "Escape" && !open.current && onClose) {
        // It closed the field: a sheet around it stays.
        e.stopPropagation();
        onClose("escape");
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") wake();
      // Closed, the browser submits by itself; open, React Aria stops it. Read from the field as
      // rendered: React Aria's own handler may already have closed the list.
      const box = input.current;
      const shown = box?.getAttribute("aria-expanded") === "true";
      const highlighted = box?.getAttribute("aria-activedescendant");
      if (submitsOnEnter && e.key === "Enter" && shown && !highlighted && !e.nativeEvent.isComposing)
        if (box?.form) submitByEnter(box.form);
    },
  };

  return (
    <AriaComboBox
      aria-label={label}
      defaultFilter={SHOW_ALL}
      // Only with sections: React Aria opens a list with `items` even when it's empty.
      items={sections && UNFILTERED}
      inputValue={inputValue}
      onInputChange={(text) => {
        if (text !== picked) setPicked(null);
        // Read from a ref: React Aria may put the picked label in before this render has it.
        if (text !== pickedLabel.current && text !== "") {
          pickedLabel.current = null;
          setQuiet(false);
        }
        onInputChange(text);
      }}
      selectedKey={null}
      onSelectionChange={(key) => {
        if (key === null) return;
        if (key === CREATE) onCreate?.(typed);
        else {
          const label =
            [...options, ...titled.flatMap((s) => s.options)].find((o) => o.id === key)?.label ?? null;
          if (opensOn === "typing") setPicked(label);
          else if (!staysOpen) {
            pickedLabel.current = label;
            setQuiet(true);
          }
          onSelect(String(key));
        }
      }}
      onOpenChange={(isOpen) => {
        open.current = isOpen;
      }}
      menuTrigger={opensOn === "focus" && !placing ? "focus" : "input"}
      allowsCustomValue
      allowsEmptyCollection={listed}
      className={`w-full ${className}`.trim()}
    >
      {multiline ? (
        <ComboBoxTextArea {...field} className="textarea w-full" {...control} />
      ) : (
        <Input {...field} className="input w-full" {...control} />
      )}
      <OpenAfterScroll placing={placing} input={input} listed={listed} onDone={() => setPlacing(null)} />
      <Reopen on={woken} input={input} listed={listed} />
      <CloseWhen quiet={quiet} />
      <AriaPopover
        // In a native modal dialog all outside it is under it and inert: the list opens inside, as a `Menu` does.
        // One smaller than the screen that scrolls would cut it: give such a dialog room.
        UNSTABLE_portalContainer={dialog}
        placement="bottom start"
        // A prop, not a class: React Aria sets the max-height inline (less when there's less room).
        maxHeight={listMaxHeight}
        className={`${SURFACE} w-[var(--trigger-width)] min-w-56 overflow-y-auto p-1`}
      >
        <ListBox
          ref={staysPut}
          className="outline-none"
          renderEmptyState={() => (
            <p className="text-muted px-3 py-2 text-sm">{emptyText ?? words.noMatches}</p>
          )}
        >
          {listed && options.map((item) => <Option key={item.id} item={item} />)}
          {listed &&
            titled.map((section) => (
              <ListBoxSection
                key={section.id}
                id={section.id}
                className="border-base-300 mt-1 border-t pt-1 first:mt-0 first:border-t-0 first:pt-0"
              >
                <Header className="text-muted px-3 pt-1 pb-0.5 text-xs font-semibold">
                  {section.heading}
                </Header>
                {section.options.map((item) => (
                  <Option key={item.id} item={item} />
                ))}
              </ListBoxSection>
            ))}
          {create && <Option item={create} />}
        </ListBox>
      </AriaPopover>
    </AriaComboBox>
  );
}

/**
 * Enter's implicit submission, as the browser makes it: through the form's
 * default button (its first submit button), and none while that is disabled
 * (a busy or offline Save, or one in a disabled fieldset), so nothing is sent
 * twice.
 */
function submitByEnter(form: HTMLFormElement) {
  const button = [...form.elements].find(
    (el): el is HTMLButtonElement | HTMLInputElement =>
      (el instanceof HTMLButtonElement || el instanceof HTMLInputElement) &&
      (el.type === "submit" || el.type === "image"),
  );
  if (!button) form.requestSubmit();
  else if (!button.matches(":disabled")) form.requestSubmit(button);
}

/**
 * Inside the combo box: its text field as a textarea. React Aria gives a combo
 * box's props to an `Input` alone, so this takes them from the same context (a
 * plain textarea: its own `TextArea` costs the app bundle more). Nothing outside
 * the combo box's state: React Aria also renders the children once to collect the
 * options, where only its own parts hide themselves.
 */
function ComboBoxTextArea({ ref: own, ...props }: ComponentProps<"input">) {
  const state = useContext(ComboBoxStateContext);
  // An input's props and ref, but for `type`: the combo box only focuses it and reads its text and box.
  const [{ type: _type, ...given }, ref] = useContextProps(props, own as Ref<HTMLInputElement>, InputContext);
  if (!state) return null;
  return (
    <textarea
      rows={1}
      {...(given as ComponentProps<"textarea">)}
      ref={ref as unknown as Ref<HTMLTextAreaElement>}
    />
  );
}

/**
 * Inside the combo box: focus the field when `placing`, and open its list on
 * the next frame, if it still has focus. Focus scrolls the field into view at
 * once, but that scroll's event comes with the next frame, just before its
 * animation callbacks, and React Aria closes an open list on it.
 */
function OpenAfterScroll({
  placing,
  input,
  listed,
  onDone,
}: {
  placing: { opens: boolean } | null;
  input: RefObject<TextField | null>;
  listed: boolean;
  onDone: () => void;
}) {
  const state = useContext(ComboBoxStateContext);
  const show = useEffectEvent(() => {
    if (placing?.opens && listed && document.activeElement === input.current) state?.open(null, "manual");
    onDone();
  });
  useEffect(() => {
    if (!placing) return;
    input.current?.focus();
    const frame = requestAnimationFrame(() => show());
    return () => cancelAnimationFrame(frame);
  }, [placing, input]);
  return null;
}

/** Inside the combo box, so it can reach its state: focus the field and open the list when `on` changes. */
function Reopen({ on, input, listed }: { on: unknown; input: RefObject<TextField | null>; listed: boolean }) {
  const state = useContext(ComboBoxStateContext);
  const last = useRef(on);
  useEffect(() => {
    if (Object.is(last.current, on)) return;
    last.current = on;
    input.current?.focus();
    if (listed) state?.open(null, "manual");
  }, [on, input, listed, state]);
  return null;
}

/** Inside the combo box: close the list once `quiet` (after a focus-mode pick React Aria leaves it open). */
function CloseWhen({ quiet }: { quiet: boolean }) {
  const state = useContext(ComboBoxStateContext);
  useEffect(() => {
    if (quiet) state?.close();
  }, [quiet, state]);
  return null;
}

/**
 * As an arrow key moves, React Aria calls `scrollIntoView` on the option and, when
 * that moved it, on the whole list, to center it. Both scroll the page too, and an
 * open list closes when its page scrolls. The list is already placed on screen, so
 * the option scrolls only the list's popover, and the list itself stays put.
 */
function scrollsItsList(option: HTMLElement | null) {
  if (!option) return;
  option.scrollIntoView = () => {
    // The popover: the option's nearest positioned ancestor, and what scrolls.
    const box = option.offsetParent;
    if (!box) return;
    const top = box.getBoundingClientRect().top + box.clientTop;
    const { top: start, bottom: end } = option.getBoundingClientRect();
    if (start < top) box.scrollTop -= top - start;
    else if (end > top + box.clientHeight) box.scrollTop += end - top - box.clientHeight;
  };
}

/** The list half of `scrollsItsList`. */
function staysPut(list: HTMLElement | null) {
  if (list) list.scrollIntoView = () => undefined;
}

function Option({ item }: { item: ComboBoxOption }) {
  // The label stays the item's first child and the description its second,
  // with or without an icon or mark (tests and helpers read the first child as the
  // label): the picture comes last in the markup and the grid puts it first.
  const { icon: Icon, mark } = item;
  const pictured = !!Icon || !!mark;
  const text = pictured ? " col-start-2" : "";
  const rows = item.description ? "row-span-2" : "";
  return (
    <ListBoxItem
      ref={scrollsItsList}
      id={item.id}
      textValue={item.label}
      className={`${ITEM} ${pictured ? ICON_ITEM : "flex flex-col"} ${item.id === CREATE ? "text-primary-ink font-medium" : ""}`}
    >
      <span className={`truncate${text}`}>{item.label}</span>
      {item.description && (
        <span className={`text-muted text-sm ${mark ? "wrap-break-word" : "truncate"}${text}`}>
          {item.description}
        </span>
      )}
      {mark ? (
        <span aria-hidden="true" className={`col-start-1 row-start-1 ${rows}`}>
          {mark}
        </span>
      ) : (
        Icon && (
          <Icon aria-hidden="true" className={`text-muted col-start-1 row-start-1 size-4 shrink-0 ${rows}`} />
        )
      )}
    </ListBoxItem>
  );
}
