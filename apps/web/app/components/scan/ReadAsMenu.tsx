import { scan } from "@caretook/data/i18n";
import { Chevron, Menu } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** What a scan or a paste was taken for, and the other ways to read the same words. */
export type ReadAsChoice = {
  as: string;
  ways: readonly { id: string; label: string }[];
  onChange: (as: string) => void;
  /**
   * A review left this way hands over its rows as they stand, when the person has done something to them and the
   * caller holds them no other way (`keep`): to open with again as `kept`, should this reading be picked again.
   */
  onLeave?: (rows: readonly unknown[]) => void;
};

/**
 * "Read as Medications ▾": the one control that says what something was taken for and reads the same words or file
 * another way, one tap to open and one to pick. On a line of Jot's, and last in a review (`ReadAsLine`).
 */
export function ReadAsMenu({
  as,
  ways,
  onChange,
  disabled,
  quiet,
}: Omit<ReadAsChoice, "onLeave"> & {
  disabled?: boolean;
  /** In a line of words: the button is these alone, as a link. */
  quiet?: string;
}) {
  const t = useText(scan);
  return (
    <Menu
      size="sm"
      variant={quiet ? "ghost" : undefined}
      placement="bottom start"
      width="md"
      // The kind is cut short before what stands beside it leaves the row.
      className={quiet ? "text-primary-ink min-h-11 px-1.5" : "max-w-full min-w-0 shrink"}
      isDisabled={disabled}
      menuLabel={t("jot.readAs")}
      data-quick-read-as=""
      items={[
        {
          type: "section",
          id: "ways",
          ariaLabel: t("jot.readAs"),
          selection: { selected: as, onChange },
          items: ways,
        },
      ]}
    >
      {quiet ?? (
        <>
          <span className="text-muted shrink-0 font-normal">{t("jot.readAs")}</span>
          <span className="truncate">{ways.find(({ id }) => id === as)?.label}</span>
          <Chevron open={false} closed="down" />
        </>
      )}
    </Menu>
  );
}

/** The kinds with a prompt of their own are the catalog's: one added there is asked here. */
const PROMPTS = scan.text.review.notThis;
const hasPrompt = (as: string): as is keyof typeof PROMPTS => Object.hasOwn(PROMPTS, as);

/** The last line of a review: for the few pages that were taken for something else. */
export function ReadAsLine(choice: Omit<ReadAsChoice, "onLeave"> & { disabled?: boolean }) {
  const t = useText(scan);
  return (
    <p className="text-muted flex flex-wrap items-center gap-x-1 pt-4 pb-2 text-sm" data-scan-read-as="">
      {hasPrompt(choice.as) && <span>{t(`review.notThis.${choice.as}`)}</span>}
      <ReadAsMenu {...choice} quiet={t("review.readOther")} />
    </p>
  );
}
