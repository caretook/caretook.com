import type { ActionChip, LinkChip } from "./chips";

import { Link } from "react-router";
import { chipClass } from "./styles";

type Props = { label: string; className?: string } & (
  | {
      /** Links: a `nav` named `label`. Filters replace the history entry and keep the scroll. */
      links: readonly LinkChip[];
      replace?: boolean;
      preventScrollReset?: boolean;
    }
  | {
      /** Buttons: a list named `label`. */
      actions: readonly ActionChip[];
      /** Whole lines: a long one wraps inside its chip, and each is a full-height tap target. */
      wrap?: boolean;
    }
);

/**
 * A wrapping row of chips, named `label`: links (a `nav`; the current one
 * has `aria-current="true"`) or buttons (a list; a toggle has `aria-pressed`).
 */
export function ChipGroup(props: Props) {
  const { label, className = "" } = props;
  const row = `flex flex-wrap gap-1.5 ${className}`;
  if ("links" in props) {
    return (
      <nav aria-label={label} className={row}>
        {props.links.map((chip) => (
          <Link
            key={chip.id}
            to={chip.to}
            replace={props.replace}
            preventScrollReset={props.preventScrollReset}
            className={chipClass(chip.current)}
            aria-current={chip.current ? "true" : undefined}
            aria-label={chip.name}
          >
            {chip.leading}
            {chip.label}
            {chip.trailing}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <ul aria-label={label} className={row}>
      {props.actions.map((chip) => (
        <li key={chip.id}>
          <button
            type="button"
            className={`${chipClass(!!chip.pressed)} ${props.wrap ? "h-auto min-h-11 py-1.5 text-start wrap-anywhere" : ""}`}
            {...chip.data}
            aria-pressed={chip.pressed}
            onClick={chip.onPress}
          >
            {chip.leading}
            {chip.label}
            {chip.trailing}
          </button>
        </li>
      ))}
    </ul>
  );
}
