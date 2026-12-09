import type { RecipientProfile } from "~/lib/profiles/profile.sync";

import { profile as profileText, profilePages } from "@caretook/data/i18n";
import { EmptyState, Section } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { basicLines, routineLines } from "~/lib/profiles/recipientDisplay";

// The profile's sections every member sees: the medical basics, the note
// for helpers and the daily routine. Each is a titled band (`Section`, `data-section`), like the
// writers' sections after them.

/** Code status, blood type, language and pronouns: each only when set. */
export function BasicsSection({ profile }: { profile: RecipientProfile }) {
  const t = useText(profilePages);
  const words = useWords();
  const lines = basicLines(profile, words);
  return (
    <Section id="basics" title={t("sections.basics")}>
      {lines.length ? (
        <dl className="grid grid-cols-2 gap-3">
          {lines.map((line) => (
            <div key={line.id} data-basic={line.id}>
              <dt className="text-muted text-sm">{line.label}</dt>
              <dd className="font-medium">
                {line.spoken ? (
                  <>
                    <span aria-hidden="true">{line.value}</span>
                    <span className="sr-only">{line.spoken}</span>
                  </>
                ) : (
                  line.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <EmptyState>{t("empty.basics")}</EmptyState>
      )}
    </Section>
  );
}

/** The note for helpers ("hard of hearing on the left; uses a walker"), as written. */
export function NoteSection({ profile, canEdit }: { profile: RecipientProfile; canEdit: boolean }) {
  const t = useText(profilePages);
  if (!profile.notes && !canEdit) return null;
  return (
    <Section id="note" title={t("sections.note")}>
      {profile.notes ? (
        <p className="whitespace-pre-line" data-note="">
          {profile.notes}
        </p>
      ) : (
        <EmptyState>{t("empty.note")}</EmptyState>
      )}
    </Section>
  );
}

/**
 * The daily routine (meals, mobility, sleep, likes, dislikes): each filled
 * field under its label, as written. Empty, only writers see it, with what to add.
 */
export function RoutineSection({ profile, canEdit }: { profile: RecipientProfile; canEdit: boolean }) {
  const words = useWords();
  const t = words.of(profileText);
  const lines = routineLines(profile, words);
  if (!lines.length && !canEdit) return null;
  return (
    <Section id="routine" title={t("routine.title")}>
      {lines.length ? (
        <dl className="space-y-3">
          {lines.map((line) => (
            <div key={line.id} data-routine={line.id}>
              <dt className="text-muted text-sm">{line.label}</dt>
              <dd className="whitespace-pre-line">{line.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <EmptyState>{t("routine.empty")}</EmptyState>
      )}
    </Section>
  );
}
