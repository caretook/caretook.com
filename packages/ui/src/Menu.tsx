import type { LucideIcon } from "lucide-react";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import type { NavigateOptions } from "react-router";
import type { ButtonLook } from "./buttonClass";
import type { FieldControl } from "./fieldIds";
import type { MenuEntry, MenuItem, NormalizedGroup, NormalizedSection } from "./menuModel";

import { Check } from "lucide-react";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Header,
  Menu as AriaMenu,
  MenuItem as AriaMenuItem,
  MenuSection as AriaMenuSection,
  MenuTrigger,
  Popover,
  RouterProvider,
  Separator,
} from "react-aria-components";
import { useHref, useNavigate } from "react-router";
import { buttonClass, TEXT_ICON } from "./buttonClass";
import { Chevron } from "./Chevron";
import { IconChip } from "./IconChip";
import { chosenKey, linkOptions, normalizeMenu, sectionName } from "./menuModel";
import { HIT_AREA, SURFACE } from "./styles";

// Link items' router options (their history state) are React Router's.
declare module "react-aria-components" {
  interface RouterConfig {
    routerOptions: NavigateOptions;
  }
}

// `trigger`: as wide as the button (React Aria sets `--trigger-width` on the popover).
const WIDTH = { sm: "w-44", md: "w-56", lg: "w-64", trigger: "w-(--trigger-width)" } as const;
// daisyUI's `menu` wraps its column (`flex-flow: column wrap`), which sizes each item to its own text and
// lets a long one run past the box: one column keeps items the menu's width. The cap narrows a menu
// wider than a small screen, keeping React Aria's 12px edge padding on each side.
const MENU = "menu flex-nowrap max-w-[calc(100vw-1.5rem)] outline-none";
// An item's label wraps rather than run off or lose its end.
const LABEL = "min-w-0 flex-1 break-words";
/** A `scrollable` menu's tallest, in px; a longer one scrolls. */
const SCROLL_MAX_HEIGHT = 320;
// Without its inline padding: px-3, or a group's items under its label: pl-9, or pl-11 past its chip.
const ITEM =
  "rounded-field flex cursor-pointer gap-2 py-2 outline-none data-[focused]:bg-base-200 data-[pressed]:bg-base-300 data-[disabled]:cursor-default data-[disabled]:opacity-50";

/**
 * A button that opens a menu (React Aria: tap or Enter/Space/arrows to
 * open, arrow keys and typeahead to move, Escape or a choice to close, focus
 * back on the button). Callers pass data, never React Aria parts or class
 * strings: `items` is a list of items, sections (with a heading, a
 * non-interactive header block, or single selection, whose items are
 * `menuitemradio`), groups (an item that expands in place to its items,
 * keeping the menu open; all closed again each time it opens) and
 * `SEPARATOR`s; see `menuModel.ts`.
 *
 * The trigger takes a button's look (`variant`, `size`, `shape`, through
 * `buttonClass`), so it matches the buttons beside it; `className` only adds
 * outer classes. `hitArea` gives the trigger a 44px tap target around a
 * smaller look (`HIT_AREA`): only the /app header uses it, where its menus
 * can't grow.
 *
 * `control` (a `Field`'s props, for `IconSelect`): the trigger takes the form
 * fields' look (its `className`, id and ARIA) and not a button's, and the list
 * scrolls where the screen is too short for it.
 *
 * The menu is named by the button (its `label`, else its text) unless
 * `menuLabel` is given. Link items navigate through React Router, with their
 * `state` as history state. The menu fades in and out (`motion-overlay`,
 * `--motion`); it leaves the DOM after its exit, well inside the wait
 * `useShowModal` gives a dialog opened from one of its items.
 *
 * `pressed`: mounted by a `MenuStub`'s first press (a menu repeated on
 * every row, built only when pressed), it moves focus to its trigger and
 * opens at once, in the same gesture, focus going where React Aria sends it
 * (the menu, or its first item from the keyboard or a screen reader, its last
 * for ArrowUp).
 */
export function Menu({
  label,
  menuLabel,
  icon: Icon,
  children,
  className,
  variant,
  size,
  shape,
  isDisabled,
  items,
  placement = "bottom end",
  width = "sm",
  scrollable,
  title,
  hitArea,
  pressed,
  control,
  ...data
}: {
  /** The button's accessible name, when its content is only an icon or needs more words. */
  label?: string;
  /** The menu's accessible name. Default: the button's. */
  menuLabel?: string;
  /** A leading icon before the button's words (decorative), as a `Button`'s. */
  icon?: LucideIcon;
  /** The button's content (an icon, a name, an avatar). */
  children: ReactNode;
  /** Outer classes for the button (a margin, `shrink-0`), never its look. */
  className?: string;
  /** The trigger's look, as a `Button`'s. */
  variant?: ButtonLook["variant"];
  size?: ButtonLook["size"];
  shape?: ButtonLook["shape"];
  isDisabled?: boolean;
  items: readonly MenuEntry[];
  placement?: "bottom start" | "bottom end";
  width?: keyof typeof WIDTH;
  /**
   * Long lists: caps the height (320px, or the px given; less on a short screen) and scrolls. Give the px when
   * every row should show wherever the screen has the room (the timeline's add menu).
   */
  scrollable?: boolean | number;
  /** The button's tooltip (e.g. the same words as an icon-only button's `label`). */
  title?: string;
  /** A 44px hit area around a smaller trigger (the /app header only). */
  hitArea?: boolean;
  /** The `MenuStub` press that mounted it: it opens at once. */
  pressed?: MenuPress;
  /** A form field's control props: the trigger looks like the field's other controls, not a button. */
  control?: Pick<FieldControl, "id" | "aria-invalid" | "aria-describedby" | "className">;
  /** `data-*` attributes for the button (hooks for tests and checks). */
  [data: `data-${string}`]: string | boolean | undefined;
}) {
  const navigate = useNavigate();
  // A sheet opened from an item finds this button to return focus to (the item is gone by then).
  const triggerKey = useId();
  // A field's error marks its trigger (`IconSelect`'s focus lands on it); spread, as the form's fields' do.
  const invalid = control?.["aria-invalid"] ? { "aria-invalid": true as const } : undefined;
  const triggerClass = control?.className
    ? [control.className, className ?? ""].filter(Boolean).join(" ")
    : triggerClassOf({ variant, size, shape, hitArea, className });
  // A pressed menu is controlled: open, and its first open's focus ("first", "last").
  const [open, setOpen] = useState(false);
  const [firstFocus, setFirstFocus] = useState(pressed?.focus);
  // Each open gets a new panel. Reopened during its fade-out, React Aria would take the fading panel back
  // as it is: its menu, already mounted, takes no focus, and the page outside it goes inert with focus
  // still on the trigger (lost to the body, so Escape can't close it). A new key drops the fading panel.
  const [dialog, setDialog] = useState<Element>();
  const [opens, setOpens] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const entries = useMemo(() => normalizeMenu(items), [items]);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (id: string) =>
    setExpanded((open) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  // Mounted by a press: focus the trigger first, so closing the menu returns focus to it, then open.
  const opening = useRef(!!pressed);
  useLayoutEffect(() => {
    if (!opening.current) return;
    opening.current = false;
    triggerRef.current?.focus({ preventScroll: true });
    setOpen(true);
  }, []);

  return (
    <RouterProvider navigate={(to, options) => void navigate(to, options)} useHref={useHref}>
      <MenuTrigger
        isOpen={pressed ? open : undefined}
        onOpenChange={(isOpen) => {
          if (pressed) setOpen(isOpen);
          if (isOpen) {
            setDialog(triggerRef.current?.closest("dialog") ?? undefined);
            setExpanded(new Set());
            setOpens((n) => n + 1);
          } else setFirstFocus(undefined);
        }}
      >
        <Button
          ref={triggerRef}
          aria-label={label}
          id={control?.id}
          aria-describedby={control?.["aria-describedby"]}
          data-menu-trigger={triggerKey}
          className={triggerClass}
          isDisabled={isDisabled}
          // React Aria drops `title` and `aria-invalid` (it keeps `data-*`): add them to the element it renders.
          render={
            title || control?.["aria-invalid"]
              ? (props) => <button {...props} title={title} {...invalid} />
              : undefined
          }
          {...data}
        >
          {Icon && <Icon aria-hidden="true" className={TEXT_ICON[size ?? "md"]} />}
          {children}
        </Button>
        <Popover
          key={opens}
          // In a native modal dialog all outside it is under it and inert: the menu opens inside.
          UNSTABLE_portalContainer={dialog}
          placement={placement}
          // A prop, not a class: React Aria sets the max-height inline (less when there's less room).
          maxHeight={typeof scrollable === "number" ? scrollable : scrollable ? SCROLL_MAX_HEIGHT : undefined}
          className={`${SURFACE} motion-overlay ${scrollable || control ? "overflow-y-auto" : ""}`}
        >
          <AriaMenu
            data-menu-of={triggerKey}
            aria-label={menuLabel}
            // A pressed menu's first open from the keyboard: React Aria's own open sets this itself.
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the item React Aria focuses on a keyboard open
            autoFocus={firstFocus}
            // The trigger labels the menu by itself (`aria-labelledby`, which wins): an own name clears that.
            aria-labelledby={menuLabel ? "" : undefined}
            className={`${MENU} ${WIDTH[width]}`}
          >
            {entries.flatMap((entry) =>
              entry.type === "separator" ? (
                <Separator key={entry.id} className="border-base-300 my-1 border-t" />
              ) : entry.type === "section" ? (
                <Section key={entry.id} section={entry} />
              ) : entry.type === "group" ? (
                groupEntries(entry, expanded.has(entry.id), () => toggle(entry.id))
              ) : (
                <Item key={entry.id} item={entry} />
              ),
            )}
          </AriaMenu>
        </Popover>
      </MenuTrigger>
    </RouterProvider>
  );
}

/** How a `MenuStub` was pressed: where the menu's first open puts focus (`undefined`: the menu). */
export type MenuPress = { focus: "first" | "last" | undefined };

type TriggerLook = Pick<ButtonLook, "variant" | "size" | "shape"> & { hitArea?: boolean; className?: string };

function triggerClassOf({ variant, size, shape, hitArea, className }: TriggerLook) {
  return [buttonClass({ variant, size, shape }), hitArea ? HIT_AREA : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
}

/**
 * A `Menu`'s trigger alone, for a menu repeated on every row: a plain
 * `<button>` with the trigger's look, name and closed state, and nothing of
 * the menu or its owner's work built. Its first press (a click or tap, Enter,
 * Space, ArrowDown or ArrowUp) calls `onPress`, whose owner then mounts the
 * real `Menu` in its place with that `pressed`, opening it in the same
 * gesture. Takes the `Menu`'s trigger props (`label`, look, `hitArea`,
 * `className`, `data-*`) and the same children.
 */
export function MenuStub({
  label,
  children,
  className,
  variant,
  size,
  shape,
  hitArea,
  isDisabled,
  title,
  onPress,
  ...data
}: TriggerLook & {
  label?: string;
  children: ReactNode;
  isDisabled?: boolean;
  title?: string;
  onPress: (press: MenuPress) => void;
  [data: `data-${string}`]: string | boolean | undefined;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="true"
      aria-expanded="false"
      data-menu-trigger=""
      className={triggerClassOf({ variant, size, shape, hitArea, className })}
      disabled={isDisabled}
      title={title}
      // A screen reader's click (no pointer) focuses the first item, as React Aria does.
      onClick={(e: MouseEvent) => onPress({ focus: e.detail === 0 ? "first" : undefined })}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.ctrlKey || e.metaKey) return;
        const focus = { Enter: "first", " ": "first", ArrowDown: "first", ArrowUp: "last" } as const;
        const key = e.key as keyof typeof focus;
        if (!(key in focus)) return;
        e.preventDefault();
        onPress({ focus: focus[key] });
      }}
      {...data}
    >
      {children}
    </button>
  );
}

function Section({ section }: { section: NormalizedSection }) {
  const { header, title, selection } = section;
  return (
    <AriaMenuSection
      id={section.id}
      aria-label={title ? undefined : section.ariaLabel}
      // A heading after another part of the menu gets room above it, so it reads as its own group's.
      className={!header && title ? "not-first:mt-2" : undefined}
      {...(selection && {
        selectionMode: "single" as const,
        disallowEmptySelection: true,
        selectedKeys: [selection.selected],
        onSelectionChange: (keys) => {
          const next = chosenKey(keys, selection.selected);
          if (next !== null) selection.onChange(next);
        },
      })}
    >
      {header ? (
        <Header className="min-w-0 px-3 py-2">
          {header.title && <span className="block truncate font-semibold">{header.title}</span>}
          {header.subtitle && <span className="text-muted block truncate text-sm">{header.subtitle}</span>}
        </Header>
      ) : (
        title && (
          <Header className="text-muted px-3 pt-1 text-xs font-semibold uppercase">
            {sectionName(section)}
          </Header>
        )
      )}
      {section.items.map((item) => (
        <Item key={item.id} item={item} selectable={!!selection} />
      ))}
    </AriaMenuSection>
  );
}

/** An item's or group's leading icon: its kind's chip when it has one, else a line icon. `top`: level with the first of its lines. */
function ItemIcon({ icon: Icon, chip, top }: Pick<MenuItem, "icon" | "chip"> & { top?: boolean }) {
  if (!Icon) return null;
  if (chip) return <IconChip icon={Icon} accent={chip.accent} look={chip.look} size="sm" />;
  return <Icon aria-hidden="true" className={`size-4 shrink-0 ${top ? "mt-0.5" : ""}`} />;
}

/** A group's toggle, then (while it's expanded) its items, indented. */
function groupEntries(group: NormalizedGroup, isExpanded: boolean, onToggle: () => void) {
  // Level with the first line, as an `Item`'s; a chip, taller than a line, centres on it.
  const top = !group.chip;
  const toggle = (
    <AriaMenuItem
      key={group.id}
      id={group.id}
      textValue={group.label}
      aria-expanded={isExpanded}
      shouldCloseOnSelect={false}
      onAction={onToggle}
      className={`${ITEM} ${top ? "items-start" : "items-center"} px-3`}
    >
      <ItemIcon icon={group.icon} chip={group.chip} top={top} />
      <span className={LABEL}>{group.label}</span>
      <Chevron open={isExpanded} className={`size-4 ${top ? "mt-0.5" : ""}`} />
    </AriaMenuItem>
  );
  if (!isExpanded) return [toggle];
  return [
    toggle,
    ...group.items.map((item) => (
      <Item key={item.id} item={item} indent={group.chip ? "pr-3 pl-11" : "pr-3 pl-9"} />
    )),
  ];
}

/** One item; `indent`: a group's, its padding under the group's label. */
function Item({ item, selectable, indent }: { item: MenuItem; selectable?: boolean; indent?: string }) {
  // Level with the first line, however many there are; a chip, taller than a line, centres on a lone label.
  const top = !item.chip || !!item.description;
  return (
    <AriaMenuItem
      data-menu-group-item={!!indent || undefined}
      id={item.id}
      textValue={item.label}
      href={item.href}
      routerOptions={linkOptions(item)}
      isDisabled={item.isDisabled}
      onAction={selectable ? undefined : item.onAction}
      className={`${ITEM} ${top ? "items-start" : "items-center"} ${indent ?? "px-3"} ${item.tone === "danger" ? "text-error-ink" : item.muted ? "text-muted" : ""}`}
    >
      {({ isSelected }) => (
        <>
          <ItemIcon icon={item.icon} chip={item.chip} top={top} />
          {item.description ? (
            <span className="min-w-0 flex-1">
              <span className="block break-words">{item.label}</span>
              <span className="text-muted block text-sm break-words">{item.description}</span>
            </span>
          ) : (
            <span className={LABEL}>{item.label}</span>
          )}
          {selectable && (
            <Check
              aria-hidden="true"
              className={`size-4 shrink-0 ${top ? "mt-0.5" : ""} ${isSelected ? "" : "invisible"}`}
            />
          )}
        </>
      )}
    </AriaMenuItem>
  );
}
