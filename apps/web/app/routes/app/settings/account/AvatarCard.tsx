import type { AvatarChoice } from "@caretook/data/schema";
import type { LucideIcon } from "lucide-react";
import type { FormEvent } from "react";
import type { ActionResult } from "~/lib/core/api";

import { accountSettings, settings } from "@caretook/data/i18n";
import { AVATAR_COLORS, AVATAR_ICONS } from "@caretook/data/schema";
import { CircleOff } from "lucide-react";
import { useState } from "react";
import { SaveRow, SettingsCard } from "~/components/settings";
import { avatarColorClass, avatarIconGlyph, Swatch, SwatchGroup, UserAvatar } from "~/components/ui";
import { saveMyAvatar, useMyAvatar } from "~/lib/app-shell/myAvatar";
import { useText } from "~/lib/i18n/useText";
import { saveFailure } from "./saveFailure";

const DEFAULT_LOOK = "bg-base-200 text-base-content border border-base-300";

function DefaultSwatch(props: {
  name: string;
  label: string;
  checked: boolean;
  onChange: () => void;
  icon: LucideIcon;
}) {
  const { icon: Icon, ...rest } = props;
  return (
    <Swatch className={DEFAULT_LOOK} {...rest}>
      <Icon aria-hidden="true" className="size-5" />
    </Swatch>
  );
}

/**
 * Choose your avatar: a color and an icon from the fixed set, each with a
 * Default, and a live preview. With no color, a line says where yours comes from
 * (`memberLooks`). One choice across all your care groups; made
 * offline or with the session gone, it's kept on this device and sent later.
 */
export function AvatarCard({ userId, name, email }: { userId: string; name: string | null; email: string }) {
  const t = useText(settings);
  const ta = useText(accountSettings);
  const saved = useMyAvatar(userId);
  const [draft, setDraft] = useState<AvatarChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ActionResult>();
  const [queued, setQueued] = useState(false);
  const shown = draft ?? saved;

  const change = (next: Partial<AvatarChoice>) => {
    setDraft({ ...shown, ...next });
    setResult(undefined);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      setQueued((await saveMyAvatar(userId, shown)) === "pending");
      setDraft(null);
      setResult({ ok: true });
    } catch (e) {
      setResult(saveFailure(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsCard id="avatar" title={ta("avatar.title")}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <div className="flex items-center gap-3">
          <UserAvatar data-avatar-preview="" name={name} email={email} look={shown} size="lg" />
          <p className="text-muted text-sm">{ta("seenByGroups")}</p>
        </div>
        <SwatchGroup label={ta("avatar.color")}>
          <DefaultSwatch
            name="avatar-color"
            label={ta("avatar.default")}
            icon={CircleOff}
            checked={shown.color === null}
            onChange={() => change({ color: null })}
          />
          {AVATAR_COLORS.map((color) => (
            <Swatch
              key={color}
              name="avatar-color"
              label={ta(`avatar.colors.${color}`)}
              checked={shown.color === color}
              onChange={() => change({ color })}
              className={avatarColorClass(color) ?? ""}
            />
          ))}
        </SwatchGroup>
        {shown.color === null && (
          <p className="text-muted text-sm" data-avatar-group-color="">
            {ta("avatar.groupColor")}
          </p>
        )}
        <SwatchGroup label={ta("avatar.icon")}>
          <DefaultSwatch
            name="avatar-icon"
            label={ta("avatar.default")}
            icon={CircleOff}
            checked={shown.icon === null}
            onChange={() => change({ icon: null })}
          />
          {AVATAR_ICONS.map((icon) => {
            const Glyph = avatarIconGlyph(icon);
            return (
              <Swatch
                key={icon}
                name="avatar-icon"
                label={ta(`avatar.icons.${icon}`)}
                checked={shown.icon === icon}
                onChange={() => change({ icon })}
                className="bg-base-200 text-base-content"
              >
                {Glyph && <Glyph aria-hidden="true" className="size-5" />}
              </Swatch>
            );
          })}
        </SwatchGroup>
        <SaveRow busy={busy} result={result} savedText={queued ? t("saved.pending") : undefined} />
      </form>
    </SettingsCard>
  );
}
