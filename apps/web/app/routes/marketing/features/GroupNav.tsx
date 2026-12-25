import { useEffect, useState } from "react";
import { Link } from "react-router";

import { CONTAINER } from "../sections/look";
import { useRowInSight } from "../sections/useTrack";

/**
 * The links to the page's groups, kept under the header as the page scrolls,
 * from 901 px. The group being read is marked `aria-current`, following the
 * scroll, however the page got there. Hash `Link`s, not `<a href="#…">`
 * (marketing.md: a native hash jump confuses `ScrollRestoration`).
 */
export function GroupNav({
  groups,
  label,
}: {
  groups: { id: string; heading: string; navLabel?: string }[];
  label: string;
}) {
  const current = useGroupInView(groups);
  const row = useRowInSight<HTMLUListElement>(current);
  return (
    <nav
      aria-label={label}
      className="sticky top-[65px] z-10 border-y border-(--line) bg-base-100 max-[901px]:hidden"
    >
      <ul
        ref={row}
        className={`${CONTAINER} flex gap-[clamp(1.5rem,4vw,4rem)] overflow-x-auto [scrollbar-width:none]`}
      >
        {groups.map((group, i) => (
          <li key={group.id}>
            <Link
              to={`#${group.id}`}
              aria-current={i === current ? "location" : undefined}
              className="block border-b-[3px] border-transparent py-4 text-base font-[550] whitespace-nowrap hover:border-current hover:text-primary-ink focus-visible:-outline-offset-2 aria-[current]:border-current aria-[current]:text-primary-ink"
            >
              {group.navLabel ?? group.heading}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * The place of the group being read: the last one whose top has passed a line
 * 38% down the window (never above where a link to a group leaves it), and
 * the first before any has.
 */
function useGroupInView(groups: { id: string }[]) {
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    const update = () => {
      const line = Math.max(165, window.innerHeight * 0.38);
      const passed = groups.filter(({ id }) => {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        return top !== undefined && top <= line;
      });
      setCurrent(Math.max(0, passed.length - 1));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [groups]);
  return current;
}
