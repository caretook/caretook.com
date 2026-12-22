import type { Route } from "./+types/route";
import type { TagRow, TagUseRow } from "~/lib/tags/tags.sync";

import { tags as tagText } from "@caretook/data/i18n";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { HelpPageLink } from "~/components/shell";
import { useGroupTags, useGroupTagUses } from "~/components/tags";
import { EmptyState, List } from "~/components/ui";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { groupTagUsesQuery, tagsQuery } from "~/lib/tags/tags.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { TagSettingsRow } from "./TagSettingsRow";

// `…/settings/tags`. Shared by web + native. The group's
// one tag list, A to Z, from the device's copy (live, so it follows another
// device's change), each with how many live records carry it (one counts
// query for the list). Its name and color, Merge and Delete are local writes like the
// picker's, so they work offline; who sees each is the tag rules'
// (`canRenameTag`; `canDeleteTag` for Merge and Delete), and the writes check again.

export const meta = () => {
  const t = textOf(tagText);
  return [{ title: pageTitle(t("settings.title"), t("settings.section")) }];
};

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  const { groupId } = params;
  getGroup(context);
  const { db } = context.get(sessionContext);
  const [tags, uses] = await Promise.all([
    readRows<TagRow>(db, tagsQuery(groupId)),
    readRows<TagUseRow>(db, groupTagUsesQuery(groupId)),
  ]);
  return { tags, uses };
}

export default function GroupTags({ loaderData }: Route.ComponentProps) {
  const group = useGroup();
  const t = useText(tagText);
  const tags = useGroupTags(group.id, loaderData.tags);
  const uses = useGroupTagUses(group.id, loaderData.uses);

  return (
    <SettingsPage tabbed title={t("settings.title")}>
      <SettingsCard id="tags">
        <p className="text-muted text-sm">{t("settings.description")}</p>
        {tags.length ? (
          <List label={t("settings.list")} data-tag-list="">
            {tags.map((tag) => (
              <TagSettingsRow
                key={tag.id}
                tag={tag}
                uses={uses.get(tag.id) ?? 0}
                others={tags.filter((o) => o.id !== tag.id)}
                role={group.role}
                userId={group.userId}
              />
            ))}
          </List>
        ) : (
          <EmptyState data-tags-empty="">{t("settings.empty")}</EmptyState>
        )}
        <HelpPageLink page="tags" />
      </SettingsCard>
    </SettingsPage>
  );
}
