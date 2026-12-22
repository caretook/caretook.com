import { groupPages } from "@caretook/data/i18n";
import { Plus } from "lucide-react";
import { Button } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { NEW_GROUP_LINK_STATE } from "~/lib/care-groups/newGroupLink";
import { useText } from "~/lib/i18n/useText";

// "New care group" on /app's list: opens the sheet that starts one.
export function NewGroupLink() {
  const t = useText(groupPages);
  return (
    <Button
      to={appUrls.newGroup()}
      state={NEW_GROUP_LINK_STATE}
      variant="outlined"
      size="sm"
      icon={Plus}
      data-new-group-link=""
    >
      {t("home.new")}
    </Button>
  );
}
