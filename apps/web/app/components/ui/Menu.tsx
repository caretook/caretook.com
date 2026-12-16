import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import type { NavigateOptions } from "react-router";
import type { ButtonLook } from "./buttonClass";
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
import { buttonClass } from "./buttonClass";
import { Chevron } from "./Chevron";
import { chosenKey, linkOptions, normalizeMenu, sectionName } from "./menuModel";
import { HIT_AREA, SURFACE } from "./styles";

// Link items' router options (their history state) are React Router's.
declare module "react-aria-components" {
  interface RouterConfig {
    routerOptions: NavigateOptions;
  }
}

const WIDTH = { sm: "w-44", md: "w-56", lg: "w-64" } as const;
// daisyUI's `menu` wraps its column (`flex-flow: column wrap`), which sizes each item to its own text and
// lets a long one run past the box: one column keeps items the menu's width. The cap narrows a menu
// wider than a small screen, keeping React Aria's 12px edge padding on each side.
const MENU = "menu flex-nowrap max-w-[calc(100vw-1.5rem)] outline-none";
// An item's label wraps rather than run off or lose its end.
const LABEL = "min-w-0 flex-1 break-words";
/** A `scrollable` menu's tallest, in px; a longer one scrolls. */
const SCROLL_MAX_HEIGHT = 320;
// Without its inline padding: px-3, or pl-9 (a group's items, under its label).
const ITEM =
  "rounded-field flex cursor-pointer items-center gap-2 py-2 outline-none data-[focused]:bg-base-200 data-[disabled]:cursor-default data-[disabled]:opacity-50";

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
 * The menu is named by the button (its `label`, else its text) unless
 * `menuLabel` is given. Link items navigate through React Router, with their
 * `state` as history state. The menu fades in and out (`motion-overlay`,
 * `--motion`); it leaves the DOM after its exit, well inside the wait
 * `useShowModal` gives a dialog opened from one of its items.
 *
 * `deferred` (a menu repeated on every row): while it has never opened, the
 * trigger is a plain `<button>` with the same look, name and state, and none
 * of React Aria's menu is built. Its first press (a click or tap, Enter,
 * Space, ArrowDown or ArrowUp) builds the menu, moves focus to the real
 * trigger and opens it in the same gesture, focus going where React Aria
 * sends it (the menu, or its first item from the keyboard or a screen
 * reader, its last for ArrowUp); from then on it stays built.
 */
export function Menu({
  label,
  menuLabel,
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
  deferred,
  ...data
}: {
  /** The button's accessible name, when its content is only an icon or needs more words. */
  label?: string;
  /** The menu's accessible name. Default: the button's. */
  menuLabel?: string;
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
  /** Long lists: caps the height (320px, less on a short screen) and scrolls. */
  scrollable?: boolean;
  /** The button's tooltip (e.g. the same words as an icon-only button's `label`). */
  title?: string;
  /** A 44px hit area around a smaller trigger (the /app header only). */
  hitArea?: boolean;
  /** Builds the menu on its first press (rows' menus), not while it has never opened. */
  deferred?: boolean;
  /** `data-*` attributes for the button (hooks for tests and checks). */
  [data: `data-${string}`]: string | boolean | undefined;
}) {
  const navigate = useNavigate();
  // A sheet opened from an item finds this button to return focus to (the item is gone by then).
  const triggerKey = useId();
  const triggerClass = [buttonClass({ variant, size, shape }), hitArea ? HIT_AREA : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  // A deferred menu: built yet, open (controlled), and its first open's focus ("first", "last").
  const [built, setBuilt] = useState(!deferred);
  const [open, setOpen] = useState(false);
  const [firstFocus, setFirstFocus] = useState<"first" | "last">();
  // Each open gets a new panel. Reopened during its fade-out, React Aria would take the fading panel back
  // as it is: its menu, already mounted, takes no focus, and the page outside it goes inert with focus
  // still on the trigger (lost to the body, so Escape can't close it). A new key drops the fading panel.
  const [opens, setOpens] = useState(0);
  const opening = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const entries = useMemo(() => (built ? normalizeMenu(items) : []), [built, items]);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (id: string) =>
    setExpanded((open) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  // The real trigger is in place: focus it first, so closing the menu returns focus to it, then open.
  useLayoutEffect(() => {
    if (!built || !opening.current) return;
    opening.current = false;
    triggerRef.current?.focus({ preventScroll: true });
    setOpen(true);
  }, [built]);
  const build = (focus: "first" | "last" | undefined) => {
    opening.current = true;
    setFirstFocus(focus);
    setBuilt(true);
  };

  if (!built) {
    return (
      <button
        type="button"
        aria-label={label}
        aria-haspopup="true"
        aria-expanded="false"
        data-menu-trigger={triggerKey}
        className={triggerClass}
        disabled={isDisabled}
        title={title}
        // A screen reader's click (no pointer) focuses the first item, as React Aria does.
        onClick={(e: MouseEvent) => build(e.detail === 0 ? "first" : undefined)}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.ctrlKey || e.metaKey) return;
          const focus = { Enter: "first", " ": "first", ArrowDown: "first", ArrowUp: "last" } as const;
          const key = e.key as keyof typeof focus;
          if (!(key in focus)) return;
          e.preventDefault();
          build(focus[key]);
        }}
        {...data}
      >
        {children}
      </button>
    );
  }

  return (
    <RouterProvider navigate={(to, options) => void navigate(to, options)} useHref={useHref}>
      <MenuTrigger
        isOpen={deferred ? open : undefined}
        onOpenChange={(isOpen) => {
          if (deferred) setOpen(isOpen);
          if (isOpen) {
            setExpanded(new Set());
            setOpens((n) => n + 1);
          } else setFirstFocus(undefined);
        }}
      >
        <Button
          ref={triggerRef}
          aria-label={label}
          data-menu-trigger={triggerKey}
          className={triggerClass}
          isDisabled={isDisabled}
          // React Aria drops `title` (it keeps `data-*`): add it to the element it renders.
          render={title ? (props) => <button {...props} title={title} /> : undefined}
          {...data}
        >
          {children}
        </Button>
        <Popover
          key={opens}
          placement={placement}
          // A prop, not a class: React Aria sets the max-height inline (less when there's less room).
          maxHeight={scrollable ? SCROLL_MAX_HEIGHT : undefined}
          className={`${SURFACE} motion-overlay ${scrollable ? "overflow-y-auto" : ""}`}
        >
          <AriaMenu
            data-menu-of={triggerKey}
            aria-label={menuLabel}
            // A deferred menu's first open from the keyboard: React Aria's own open sets this itself.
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

/** A group's toggle, then (while it's expanded) its items, indented. */
function groupEntries(group: NormalizedGroup, isExpanded: boolean, onToggle: () => void) {
  const Icon = group.icon;
  const toggle = (
    <AriaMenuItem
      key={group.id}
      id={group.id}
      textValue={group.label}
      aria-expanded={isExpanded}
      shouldCloseOnSelect={false}
      onAction={onToggle}
      className={`${ITEM} px-3`}
    >
      {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
      <span className={LABEL}>{group.label}</span>
      <Chevron open={isExpanded} />
    </AriaMenuItem>
  );
  if (!isExpanded) return [toggle];
  return [toggle, ...group.items.map((item) => <Item key={item.id} item={item} inGroup />)];
}

function Item({ item, selectable, inGroup }: { item: MenuItem; selectable?: boolean; inGroup?: boolean }) {
  const Icon = item.icon;
  return (
    <AriaMenuItem
      data-menu-group-item={inGroup || undefined}
      id={item.id}
      textValue={item.label}
      href={item.href}
      routerOptions={linkOptions(item)}
      isDisabled={item.isDisabled}
      onAction={selectable ? undefined : item.onAction}
      className={`${ITEM} ${inGroup ? "pr-3 pl-9" : "px-3"} ${item.tone === "danger" ? "text-error-ink" : ""}`}
    >
      {({ isSelected }) => (
        <>
          {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
          {item.description ? (
            <span className="min-w-0 flex-1">
              <span className="block break-words">{item.label}</span>
              <span className="text-muted block truncate text-sm">{item.description}</span>
            </span>
          ) : (
            <span className={LABEL}>{item.label}</span>
          )}
          {selectable && (
            <Check aria-hidden="true" className={`size-4 shrink-0 ${isSelected ? "" : "invisible"}`} />
          )}
        </>
      )}
    </AriaMenuItem>
  );
}
