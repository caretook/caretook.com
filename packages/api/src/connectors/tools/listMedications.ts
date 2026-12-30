import {
  hasNamedLines,
  ingredientsPerText,
  isError,
  medicationPassService,
  medicationService,
  medicationStrength,
  medicationTitle,
  normalizeSchedule,
  providerService,
  scheduleText,
  stoppedText,
} from "@caretook/data";
import { z } from "zod";
import { defineTool, READ_ANNOTATIONS } from "../registry";
import { LIST_PAGE_MAX, pageOf, pagingInput } from "./readSupport";
import { asMember, loadGroup } from "./shared";
import { tagsByRecord, tagsOf, tagsSuffix } from "./tagSupport";
import { idSuffix, moreLines, namedIdSuffix } from "./textIds";
import { medicationTypeLabel } from "@caretook/data/domain";

const input = z.object({
  includePast: z
    .boolean()
    .optional()
    .describe("Also completed and discontinued medications (with when and why). Default: current only."),
  ...pagingInput,
});

/** The group's medications: current ones, or with the completed and discontinued, by name. */
export const listMedications = defineTool({
  name: "list_medications",
  title: "List medications",
  description: `The care recipient's medications by name: strength ("250 mg/5 mL"; amountsPer: what its amounts are for, "5 mL", or null), ingredients (each with its name and strength, null where not said; empty for a plain medication, whose strength is in strength alone), form, type (prescription, otc, supplement, other, or null when not set), dose, directions, why, the schedule as it reads ("Morning and Evening", "Every 4 hours, from when given", "As needed, up to 4 in 24 hours, at least 4 hours apart"; maxPerDay and minHoursBetween, the least hours between doses, are only an as-needed one's, else null), prescriber, pharmacy and tags. Current ones by default; includePast adds completed and discontinued. At most ${LIST_PAGE_MAX} a page; pass nextCursor back for more.`,
  scope: "read",
  input,
  annotations: READ_ANNOTATIONS,
  handler: async (args, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const meds = await medicationService.list(asMember(ctx), { groupId: ctx.groupId });
    if (isError(meds)) return meds;
    // Deleted passes too: an old schedule keeps its slots, a deleted pass (its
    // name scrubbed) reading as REMOVED_PASS ("Removed med time", passLabel).
    const passes = await medicationPassService.list(asMember(ctx), {
      groupId: ctx.groupId,
      includeDeleted: true,
    });
    if (isError(passes)) return passes;
    const providers = await providerService.list(asMember(ctx), {
      groupId: ctx.groupId,
      includeDeleted: true,
    });
    if (isError(providers)) return providers;
    const providerName = (id: string | null) =>
      id ? { id, name: providers.data.find((p) => p.id === id)?.name ?? null } : null;

    const wanted = meds.data
      .filter((m) => args.includePast || m.status === "current")
      .sort(
        (a, b) =>
          Number(a.status !== "current") - Number(b.status !== "current") ||
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
          a.id.localeCompare(b.id),
      );
    const page = pageOf(wanted, args);
    const byRecord = await tagsByRecord(ctx);
    if (isError(byRecord)) return byRecord;

    const medications = page.items.map((m) => {
      const schedule = normalizeSchedule(m.schedule);
      return {
        id: m.id,
        title: medicationTitle(m, { full: true }),
        name: m.name,
        strength: medicationStrength(m, { full: true }),
        amountsPer: m.ingredients?.per ?? null,
        ingredients:
          hasNamedLines(m.ingredients) || (m.ingredients?.lines.length ?? 0) > 1
            ? m.ingredients!.lines.map(({ name, strength }) => ({
                name: name ?? null,
                strength: strength ?? null,
              }))
            : [],
        form: m.form,
        type: m.type ?? null,
        dose: m.dose,
        directions: m.directions,
        reason: m.reason,
        schedule: schedule ? scheduleText(schedule, passes.data, m.dose) : null,
        asNeeded: schedule?.type === "asNeeded",
        maxPerDay: schedule?.type === "asNeeded" ? (schedule.maxPerDay ?? null) : null,
        minHoursBetween:
          schedule?.type === "asNeeded" && schedule.minMinutes ? schedule.minMinutes / 60 : null,
        status: m.status,
        startedOn: m.startedOn,
        stoppedOn: m.stoppedOn,
        stopReason: m.stopReason,
        stopNote: m.stopNote,
        stopped: stoppedText(m),
        prescriber: providerName(m.prescriberId),
        pharmacy: providerName(m.pharmacyId),
        lastFilledOn: m.lastFilledOn,
        refillsLeft: m.refillsLeft,
        tags: tagsOf(byRecord, m.id),
      };
    });

    /** What the amounts are for, where the title has no strength to say it with. */
    const perOf = ({ amountsPer, ingredients }: (typeof medications)[number]) =>
      amountsPer && ingredients.length && !ingredients.some((one) => one.strength)
        ? ingredientsPerText({ per: amountsPer, lines: [] })
        : null;
    const line = (m: (typeof medications)[number]) =>
      `- ${[m.title, perOf(m), m.type ? medicationTypeLabel(m.type) : null, m.dose, m.schedule, m.stopped].filter(Boolean).join(" · ")}${m.reason ? ` (for ${m.reason})` : ""}${idSuffix(m.id)}${namedIdSuffix(m.prescriber, "prescriber")}${namedIdSuffix(m.pharmacy, "pharmacy")}${tagsSuffix(m.tags)}`;
    const text = medications.length
      ? [
          `${medications.length} medication${medications.length === 1 ? "" : "s"}:`,
          ...medications.map(line),
          ...moreLines(page.nextCursor),
        ].join("\n")
      : "No medications.";
    return { text, structured: { medications, nextCursor: page.nextCursor } };
  },
});
