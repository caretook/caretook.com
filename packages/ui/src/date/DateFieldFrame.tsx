import type { DateValue } from "@internationalized/date";
import type { ComponentProps, Dispatch, KeyboardEvent, ReactNode, SetStateAction } from "react";

import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  Button,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  DateFieldStateContext,
  DateInput,
  DatePicker,
  DateSegment,
  FieldError,
  Group,
  Heading,
  I18nProvider,
  Label,
  Text,
  useLocale,
} from "react-aria-components";
import { BLANK_PART, hasUnfinishedPart, UNFINISHED, unfinishedDay } from "../unfinishedDay";
import { buttonClass } from "../buttonClass";
import { FIELD_ERROR, FIELD_HELP, FIELD_LABEL } from "../styles";
import { PopoverPanel } from "../Popover";
import { RequiredLabel } from "../Required";
import { useErrorText, useKitLocale } from "../kit";
import { useKitText } from "../kitWords";

/** The field's and the calendar's icon-only buttons. */
const ICON_BUTTON = buttonClass({ variant: "ghost", size: "sm", shape: "square" });

/** A segment's step keys, as React Aria's spin buttons read them: one, or a page (5 years, 2 months). */
const SEGMENT_STEPS: Record<string, { sign: 1 | -1; page: boolean }> = {
  ArrowUp: { sign: 1, page: false },
  ArrowDown: { sign: -1, page: false },
  PageUp: { sign: 1, page: true },
  PageDown: { sign: -1, page: true },
};

const DATE_PARTS = new Set(["year", "month", "day", "era"]);
const TIME_PARTS = new Set(["hour", "minute", "second", "dayPeriod", "timeZoneName"]);
/** The direction marks React Aria adds as literals around the time in some languages: no width. */
const DIRECTION_MARKS = /[\u061c\u200e\u200f\u2066-\u2069]/g;

/** How much of the field is typed. */
type Filled = "all" | "some" | "none";

/** A step key on a segment: which way, and by one or a page. */
export type SegmentStep = { sign: 1 | -1; page: boolean };

/**
 * One segment. The literal between the date and the time, found by its place
 * (its words differ by language), draws as a gap. The "/" and ":" literals
 * get some air; blank ones keep their spaces. `onFilled` hears how much of the
 * field is typed, at mount and when that changes: the field's value can't
 * tell, as React Aria keeps the last complete one while a part is blank, and
 * stays silent when the same one is typed again.
 */
function Segment({
  segment,
  onFilled,
}: {
  segment: ComponentProps<typeof DateSegment>["segment"];
  onFilled: (filled: Filled) => void;
}) {
  const segments = useContext(DateFieldStateContext)?.segments ?? [];
  const parts = segments.filter((s) => s.isEditable);
  const blanks = parts.filter((s) => s.isPlaceholder).length;
  const filled: Filled = blanks === 0 ? "all" : blanks === parts.length ? "none" : "some";
  const report = useEffectEvent(onFilled);
  useEffect(() => report(filled), [filled]);
  const at = segments.indexOf(segment);
  const literal = segment.type === "literal";
  const text = literal ? segment.text.replace(DIRECTION_MARKS, "") : segment.text;
  const before =
    segments
      .slice(0, at)
      .reverse()
      .find((s) => s.type !== "literal")?.type ?? "";
  const after = segments.slice(at + 1).find((s) => s.type !== "literal")?.type ?? "";
  const between =
    literal &&
    text !== "" &&
    ((DATE_PARTS.has(before) && TIME_PARTS.has(after)) || (TIME_PARTS.has(before) && DATE_PARTS.has(after)));
  return (
    <DateSegment
      segment={segment}
      className={`rounded tabular-nums outline-none data-[focused]:bg-primary data-[focused]:text-primary-content data-[placeholder]:not-data-[focused]:text-faint ${literal ? "whitespace-pre" : ""} ${!literal || (!between && text.trim()) ? "px-0.5 @max-[11rem]/day:px-0" : ""}`}
    >
      {between ? "  " : segment.text}
    </DateSegment>
  );
}

/** Which field's calendar is open, inside InlineCalendars. */
const InlineCalendarsContext = createContext<{
  openId: string | null;
  setOpenId: Dispatch<SetStateAction<string | null>>;
} | null>(null);

/**
 * What `DateTimeField` and `DayField` share: the label, the segments, the
 * calendar button with its popover (or, inside `InlineCalendars`, the calendar
 * inline below the field, one at a time), the help and the message. Each face
 * holds its own value and says what it means; `value` is null while every part
 * is blank.
 *
 * With `day`, the value is a plain day: every part blank means "no day", so
 * only a half-typed one is unfinished (`data-day-field`), an empty `required`
 * one says so itself, and, unless `required`, a Clear button blanks the field.
 */
export function DateFieldFrame<T extends DateValue>({
  name,
  label,
  value,
  onChange,
  placeholderValue,
  granularity,
  hideTimeZone,
  minValue,
  maxValue,
  required,
  help,
  error,
  unfinishedMessage,
  day = false,
  onStep,
  calendarOpen,
  onCalendarPick,
  className = "",
}: {
  name?: string;
  label: ReactNode;
  value: T | null;
  onChange: (next: T | null) => void;
  placeholderValue?: T;
  granularity: "minute" | "day";
  hideTimeZone?: boolean;
  minValue?: DateValue;
  maxValue?: DateValue;
  required?: boolean;
  help?: ReactNode;
  /** The form's own message; an unfinished field's comes first. */
  error?: string;
  /** What the field says when a save finds it unfinished. */
  unfinishedMessage: string;
  day?: boolean;
  /** A step key on a segment that isn't the month or year: the value to take instead of React Aria's own step. */
  onStep?: (part: string | undefined, step: SegmentStep) => T | null;
  calendarOpen?: boolean;
  onCalendarPick?: () => void;
  /** Classes for the outer element. */
  className?: string;
}) {
  const words = useKitText();
  const said = useErrorText();
  // The app's locale (`KitProvider`), else React Aria's.
  const ariaLocale = useLocale().locale;
  const locale = useKitLocale() ?? ariaLocale;
  // Inline (inside InlineCalendars), the group holds which field's calendar is open.
  const inline = useContext(InlineCalendarsContext);
  const setOpenId = inline?.setOpenId;
  const id = useId();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = inline ? inline.openId === id : ownOpen;
  const setOpen = (next: boolean) =>
    setOpenId ? setOpenId((current) => (next ? id : current === id ? null : current)) : setOwnOpen(next);
  // In its own popover it opens after mount, so inside a sheet it stacks above
  // it (a tap in the calendar then isn't a tap outside the sheet).
  useEffect(() => {
    if (!calendarOpen) return;
    if (setOpenId) {
      setOpenId(id);
      return;
    }
    const timer = setTimeout(() => setOwnOpen(true), 50);
    return () => clearTimeout(timer);
  }, [calendarOpen, setOpenId, id]);
  const root = useRef<HTMLDivElement>(null);
  const [filled, setFilled] = useState<Filled>(value ? "all" : "none");
  const [unfinished, setUnfinished] = useState(false);
  const heardFilled = (next: Filled) => {
    setFilled(next);
    if (next === "all" || (day && next === "none")) setUnfinished(false);
  };
  useEffect(() => {
    const field = root.current;
    const ask = () => setUnfinished(true);
    // The browser's own check can refuse the form before its submit is heard: an unfinished field gets the same answer.
    const onInvalid = (e: Event) => {
      if (!field || !hasUnfinishedPart(field)) return;
      e.preventDefault();
      e.stopPropagation();
      unfinishedDay((e.target as HTMLInputElement).form ?? field);
    };
    field?.addEventListener(UNFINISHED, ask);
    field?.addEventListener("invalid", onInvalid, true);
    return () => {
      field?.removeEventListener(UNFINISHED, ask);
      field?.removeEventListener("invalid", onInvalid, true);
    };
  }, []);
  // An inline calendar that closes with focus in it (a day picked, Escape)
  // hands focus back to its button, as the popover does.
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    const active = document.activeElement;
    if (inline && wasOpen.current && !open && (!active || active === document.body)) button.current?.focus();
    wasOpen.current = open;
  }, [inline, open]);

  // Clear starts the segments over (React Aria holds a half-typed day itself), then puts focus on the first.
  const [clears, setClears] = useState(0);
  useEffect(() => {
    if (clears) root.current?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus();
  }, [clears]);
  const clear = () => {
    setClears((n) => n + 1);
    if (value) onChange(null);
  };

  // React Aria steps a month (or year) segment without clamping the day: from
  // 31 October, ArrowDown shows 31 September, an invalid date it holds back
  // until blur. Step it here instead whenever the day would clamp, so 31 Oct
  // goes to 30 Sep and 29 Feb 2028 to 28 Feb 2027, as date pickers do (B-134).
  const stepClamped = (e: KeyboardEvent<HTMLElement>) => {
    const part = (e.target as HTMLElement).dataset.type;
    const step = SEGMENT_STEPS[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
    // With a part blank, `value` isn't what shows: a step from it would put the old parts back.
    if (!value || e.currentTarget.querySelector(BLANK_PART)) return;
    let next: T | null;
    if (part === "month" || part === "year") {
      const amount = step.sign * (step.page ? (part === "year" ? 5 : 2) : 1);
      next = value.cycle(part, amount, { round: part === "year" }) as T;
      if (next.day === value.day) return;
    } else next = onStep?.(part, step) ?? null;
    if (!next) return;
    e.preventDefault();
    e.stopPropagation();
    onChange(next);
  };

  const clearable = day && !required && filled !== "none";
  return (
    <I18nProvider locale={locale}>
      <DatePicker<DateValue>
        ref={root}
        name={name}
        value={value}
        placeholderValue={placeholderValue}
        isOpen={open}
        onOpenChange={setOpen}
        granularity={granularity}
        hideTimeZone={hideTimeZone}
        minValue={minValue}
        maxValue={maxValue}
        isRequired={required}
        isInvalid={unfinished || error ? true : undefined}
        onChange={(next) => onChange(next as T | null)}
        className={`fieldset ${className}`.trim()}
        data-day-field={day ? "" : undefined}
      >
        <Label className={FIELD_LABEL}>
          <RequiredLabel required={required}>{label}</RequiredLabel>
        </Label>
        {/* min-w-0: the fieldset is a grid, whose items otherwise grow to the
          segments' width and spill out of a narrow popover (B-71). The
          segments wrap (the time drops to a second line) before they'd clip.
          A day's box is a container, which has no width of its own: it asks for
          a day's on one line, and still gives way in a narrower place. */}
        <Group
          className={`input h-auto min-h-10 w-full min-w-0 gap-1 py-0.5 pe-1 ${day ? "@container/day [contain-intrinsic-inline-size:12rem]" : ""}`}
        >
          {/* Captures the step keys before the segment's own handler (stepClamped).
            `data-date-field` is how a sheet's guard knows the parts after a remount. */}
          <div
            className="contents"
            data-date-field={name ?? (typeof label === "string" ? label : "")}
            onKeyDownCapture={stepClamped}
          >
            <DateInput key={clears} className="flex min-w-0 flex-1 flex-wrap items-center">
              {(segment) => <Segment segment={segment} onFilled={heardFilled} />}
            </DateInput>
          </div>
          {clearable && (
            // No slot: the picker would make it open the calendar. 44 px to tap, up to the calendar button's own.
            <Button
              slot={null}
              aria-label={words.clearDate}
              onPress={clear}
              className={`${ICON_BUTTON} relative me-1 shrink-0 outline-offset-2 after:absolute after:-inset-y-2 after:right-0 after:-left-3 after:z-10 data-[focus-visible]:outline-2`}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          )}
          {/* 32 px to look at, at least 44 px to tap (the after: box, kept inside the field on the right). */}
          <Button
            ref={button}
            aria-label={words.chooseDate}
            // Inline, a second tap closes the calendar (the popover closes on a tap outside).
            {...(inline ? { "aria-haspopup": false, onPress: () => open && setOpen(false) } : {})}
            className={`${ICON_BUTTON} relative shrink-0 outline-offset-2 after:absolute after:-inset-y-2 after:-right-1 after:-left-2 after:z-10 data-[focus-visible]:outline-2`}
          >
            <CalendarIcon className="size-4" aria-hidden="true" />
          </Button>
        </Group>
        {help && (
          <Text slot="description" elementType="p" className={FIELD_HELP}>
            {help}
          </Text>
        )}
        <FieldError className={FIELD_ERROR}>
          {({ validationDetails, defaultChildren }) => {
            if (unfinished) return unfinishedMessage;
            if (error || !day) return said(error);
            return validationDetails.valueMissing ? words.dateMissing : defaultChildren;
          }}
        </FieldError>
        {inline ? (
          open && <MonthCalendar inline onPick={onCalendarPick} />
        ) : (
          <PopoverPanel placement="bottom end">
            <MonthCalendar onPick={onCalendarPick} />
          </PopoverPanel>
        )}
      </DatePicker>
    </I18nProvider>
  );
}

/** The month calendar, in the field's popover or inline below it. */
function MonthCalendar({ inline = false, onPick }: { inline?: boolean; onPick?: () => void }) {
  const words = useKitText();
  return (
    // React Aria chains this after the picker's own onChange (which sets the value).
    <Calendar
      className={inline ? "w-full" : "w-72 max-w-full"}
      onChange={onPick && (() => onPick())}
      // Inline, the phone's Back closes it before what it stands in (`closeTopLayer`).
      data-escape-first={inline ? "calendar" : undefined}
    >
      <header className="mb-2 flex items-center gap-1">
        <Button slot="previous" aria-label={words.previousMonth} className={ICON_BUTTON}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <Heading className="flex-1 text-center font-semibold" />
        <Button slot="next" aria-label={words.nextMonth} className={ICON_BUTTON}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </header>
      <CalendarGrid className="w-full table-fixed border-collapse">
        <CalendarGridHeader>
          {(day) => (
            <CalendarHeaderCell className="text-faint pb-1 text-xs font-medium">{day}</CalendarHeaderCell>
          )}
        </CalendarGridHeader>
        <CalendarGridBody>
          {(date) => (
            <CalendarCell
              date={date}
              className={({ isSelected, isToday, isOutsideMonth }) =>
                [
                  buttonClass({ variant: isSelected ? "primary" : "ghost", size: "sm" }),
                  "w-full px-0 tabular-nums font-normal outline-offset-1 data-[focus-visible]:outline-2",
                  // Inline, as square as the panel's width allows, up to 44 px.
                  inline ? "mx-auto flex aspect-square h-auto max-w-11" : "",
                  // Today, when not picked: outlined in the text colour.
                  isToday && !isSelected ? "border-current" : "",
                  isOutsideMonth && !isSelected ? "text-faint" : "",
                ].join(" ")
              }
            />
          )}
        </CalendarGridBody>
      </CalendarGrid>
    </Calendar>
  );
}

/**
 * Wraps fields already inside a popover (the entry page's time chip) or a browser
 * `<dialog>`, which a popover would open behind (a medication's stop dialogs): each
 * date field in it opens its calendar inline, not as a second popover,
 * and only one at a time (opening Ends' closes Starts'). Escape anywhere in it
 * closes an open calendar first; the next closes the popover.
 */
export function InlineCalendars({ className, children }: { className?: string; children: ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const value = useMemo(() => ({ openId, setOpenId }), [openId]);
  return (
    <InlineCalendarsContext.Provider value={value}>
      <div
        className={className}
        // Captured, so it's taken before the outer popover's own Escape.
        onKeyDownCapture={(e) => {
          if (e.key !== "Escape" || !openId) return;
          e.stopPropagation();
          e.preventDefault();
          setOpenId(null);
        }}
      >
        {children}
      </div>
    </InlineCalendarsContext.Provider>
  );
}
