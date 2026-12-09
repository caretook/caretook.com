import { connections } from "@caretook/data/i18n";
import { ASSISTANT_REQUEST_WINDOW_DAYS } from "@caretook/data/schema";
import { Button, Message } from "~/components/ui/plain";
import { askedOn, canAskAgain } from "~/lib/connectors/connectGuide";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useAskOwners } from "./useAskOwners";

/**
 * "Ask owners to turn this on" (B-194), for a member who isn't
 * an owner while the group's switch is off: emails every owner. After
 * asking, "Asked on <date>" until a week has passed. `askedAt` is the last
 * request when the page already has it (/connect); without it, it loads.
 * The calls name `userId`, the user the page was loaded for, when it's given.
 */
export function AskOwners({
  groupId,
  askedAt: initial,
  userId,
}: {
  groupId: string;
  askedAt?: string | null;
  userId?: string;
}) {
  const t = useText(connections);
  const words = useWords();
  const { askedAt, busy, error, ask } = useAskOwners(groupId, initial, userId);
  if (askedAt === undefined) return <div data-ask-owners="loading" />;
  const asked = !canAskAgain(askedAt, new Date(), ASSISTANT_REQUEST_WINDOW_DAYS);

  return (
    <div className="space-y-2" data-ask-owners={asked ? "asked" : "ask"}>
      {asked && askedAt ? (
        <p role="status" className="text-sm">
          <strong className="font-medium" data-asked-on="">
            {askedOn(askedAt, undefined, undefined, words)}
          </strong>
          . {t("guide.ask.note")}
        </p>
      ) : (
        <Button size="sm" busy={busy} busyLabel={t("guide.ask.asking")} onClick={() => void ask()}>
          {t("guide.ask.button")}
        </Button>
      )}
      {error && <Message tone="error">{error}</Message>}
    </div>
  );
}
