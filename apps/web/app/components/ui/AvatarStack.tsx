import type { AvatarLook, AvatarSize } from "./UserAvatar";

import { splitStack } from "@caretook/ui";
import { MoreAvatar, STACK_RING, UserAvatar } from "./UserAvatar";

export type StackPerson = {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
  look?: AvatarLook | null;
};

/**
 * How close each size's avatars sit. Initials are never covered: past the next
 * avatar's 2px ring, a wide pair ("MC") still shows whole with its color after
 * it. So the smaller the avatar, the less it can overlap.
 */
const SPACING: Record<AvatarSize, string> = {
  xs: "space-x-px",
  row: "space-x-0",
  sm: "-space-x-px",
  md: "-space-x-0.5",
  lg: "-space-x-0.5",
};

/**
 * Avatars in a row, each ring over the one before, up to `max`, then "+N". One
 * group, named `label` (also its tooltip): the avatars themselves are
 * decorative. Each carries `data-person` with its id. The ring is the color of
 * the ground: base-100, or what an ancestor sets as `--stack-ground` (a tinted chip).
 */
export function AvatarStack({
  label,
  people,
  max = 3,
  size = "sm",
  className = "",
}: {
  label: string;
  people: readonly StackPerson[];
  max?: number;
  size?: AvatarSize;
  /** Classes for the group (the outer element). */
  className?: string;
}) {
  const { shown, extra } = splitStack(people, max);
  return (
    <div
      role="group"
      aria-label={label}
      title={label}
      className={`flex items-center ${SPACING[size]} ${className}`}
    >
      {shown.map((person) => (
        <UserAvatar
          key={person.id}
          data-person={person.id}
          name={person.name}
          email={person.email}
          image={person.image}
          look={person.look}
          size={size}
          className={STACK_RING}
        />
      ))}
      {extra > 0 && <MoreAvatar count={extra} size={size} />}
    </div>
  );
}
