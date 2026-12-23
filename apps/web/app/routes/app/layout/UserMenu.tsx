import type { SessionUser } from "~/lib/auth/session";
import type { EasyModeState } from "~/lib/assistant/useEasyMode";

import type { Theme } from "~/lib/app-shell/theme";

import { frame } from "@caretook/data/i18n";
import {
  Bell,
  CircleQuestionMark,
  LayoutGrid,
  LogOut,
  MessageSquareWarning,
  Monitor,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Users,
} from "lucide-react";
import { memo, useState } from "react";
import { useReportProblem } from "~/components/problem-report";
import { useSignOut } from "~/components/shell";
import { Menu, SEPARATOR, UserAvatar } from "~/components/ui";
import { adminLink } from "~/lib/admin/adminLink";
import { appUrls } from "~/lib/app-shell/appUrls";
import { openHelp } from "~/lib/app-shell/helpLink";
import { useMyAvatar, useMyDefaultColor } from "~/lib/app-shell/myAvatar";
import { readTheme, setTheme } from "~/lib/app-shell/theme";
import { useGroupLooks } from "~/lib/care-groups/useGroupLooks";
import { useText } from "~/lib/i18n/useText";
import { openExternal } from "~/lib/native/platform";

const THEME_ITEMS = [
  { id: "system", icon: Monitor },
  { id: "light", icon: Sun },
  { id: "dark", icon: Moon },
] as const satisfies readonly { id: Theme; icon: typeof Sun }[];

const isTheme = (id: string): id is Theme => THEME_ITEMS.some((t) => t.id === id);

/**
 * The header's `user` region: the signed-in user's avatar, opening their
 * account menu. In a group (`groupId`) it's the avatar that group sees, its
 * color for you included, else your own choice. The header (name, email) isn't an item, so it's never focused.
 * Help (the help site, outside the app) then "Report a problem"
 * (`useReportProblem`), for everyone, come after Settings (after Admin, for staff).
 * In easy mode (`easy`) it's reduced to Settings, Reminders (an easy role's, in a group: they can't open its settings), Help, "Report a problem", "Your care groups"
 * (with `severalGroups`: easy mode has no group menu), "Full app" (unless
 * locked) and Sign out. Sign out asks first when changes haven't reached
 * the server (`useSignOut`). Memoized: a frame render with the same `user`,
 * `groupId`, `easy` and `severalGroups` doesn't render it again.
 */
export const UserMenu = memo(function UserMenu({
  user,
  groupId,
  easy,
  severalGroups,
}: {
  user: SessionUser;
  /** The frame's group (on the settings pages, the remembered one). */
  groupId?: string;
  easy?: EasyModeState | null;
  severalGroups?: boolean;
}) {
  const t = useText(frame);
  const signOutFlow = useSignOut(user.id);
  const problem = useReportProblem(user.id);
  // Asked in a group too: it sends a choice still waiting.
  const mine = useMyAvatar(user.id);
  const inGroup = useGroupLooks(groupId, user.id).get(user.id);
  // Until the group's members are read: the color you had there last, else a neutral disc, never
  // another color first.
  const lastColor = useMyDefaultColor(user.id, groupId, inGroup?.defaultColor);
  const look = inGroup ?? { ...mine, defaultColor: lastColor, unread: !!groupId };
  const who = user.name || user.email;
  const admin = adminLink(user.role, import.meta.env.VITE_API_ORIGIN);
  // Only read when the menu renders on the client (the popover is closed during SSR).
  const [theme, setThemeState] = useState<Theme>(() =>
    typeof window === "undefined" ? "system" : readTheme(),
  );

  const signOut = { id: "sign-out", label: t("account.signOut"), icon: LogOut, onAction: signOutFlow.start };
  const settings = { id: "settings", label: t("account.settings"), icon: Settings, href: appUrls.settings() };
  const help = { id: "help", label: t("account.help"), icon: CircleQuestionMark, onAction: openHelp };
  const report = {
    id: "report",
    label: t("account.report"),
    icon: MessageSquareWarning,
    onAction: problem.open,
  };

  if (easy)
    return (
      <>
        <Menu
          label={t("account.menuFor", { name: who })}
          menuLabel={t("account.menu")}
          variant="ghost"
          shape="round"
          hitArea
          width="lg"
          items={[
            {
              type: "section",
              id: "account",
              header: { title: user.name || undefined, subtitle: user.email },
              items: [
                settings,
                ...(easy.easyRole && groupId
                  ? [
                      {
                        id: "reminders",
                        label: t("account.reminders"),
                        icon: Bell,
                        href: appUrls.reminders(groupId),
                      },
                    ]
                  : []),
                help,
                report,
                ...(severalGroups
                  ? [{ id: "groups", label: t("account.groups"), icon: Users, href: appUrls.groupList() }]
                  : []),
                ...(easy.canToggle
                  ? [{ id: "full-app", label: t("account.fullApp"), icon: LayoutGrid, onAction: easy.toggle }]
                  : []),
              ],
            },
            SEPARATOR,
            signOut,
          ]}
        >
          <UserAvatar name={user.name} email={user.email} image={user.image} look={look} size="md" />
        </Menu>
        {signOutFlow.dialog}
        {problem.sheet}
      </>
    );

  return (
    <>
      <Menu
        label={t("account.menuFor", { name: who })}
        menuLabel={t("account.menu")}
        variant="ghost"
        size="sm"
        shape="round"
        hitArea
        width="lg"
        items={[
          {
            type: "section",
            id: "account",
            header: { title: user.name || undefined, subtitle: user.email },
            items: [
              settings,
              // Staff only. /admin is its own server-rendered frame: a full load on
              // the web, the system browser from the native build.
              ...(admin
                ? [
                    {
                      id: "admin",
                      label: t("account.admin"),
                      icon: ShieldCheck,
                      onAction: () =>
                        admin.kind === "external"
                          ? void openExternal(admin.href)
                          : window.location.assign(admin.href),
                    },
                  ]
                : []),
              help,
              report,
            ],
          },
          SEPARATOR,
          // Theme: per device (lib/app-shell/theme.ts), never sent to the server.
          {
            type: "section",
            id: "theme",
            title: t("account.theme"),
            items: THEME_ITEMS.map((item) => ({ ...item, label: t(`account.${item.id}`) })),
            selection: {
              selected: theme,
              onChange: (next) => {
                if (!isTheme(next)) return;
                setTheme(next);
                setThemeState(next);
              },
            },
          },
          SEPARATOR,
          signOut,
        ]}
      >
        <UserAvatar name={user.name} email={user.email} image={user.image} look={look} size="md" />
      </Menu>
      {signOutFlow.dialog}
      {problem.sheet}
    </>
  );
});
