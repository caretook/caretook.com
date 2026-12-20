import type { ContactPhone, InsurancePlan, InsuranceRank } from "@caretook/data/schema";
import type { ActionResult, FieldIssue } from "~/lib/core/api";

import { profilePages } from "@caretook/data/i18n";
import {
  careRecipientDetailsUpdateZSchema,
  INSURANCE_RANKS,
  insurancePlanZSchema,
} from "@caretook/data/schema";
import { textOf } from "~/lib/i18n/text";
import { formString } from "../../../../lib/core/form";
import { issuesForRows, phonesFromForm } from "../../../../lib/core/contactForm";

// The Contact sheet's form (`profile/contact`) and an insurance plan's
// (`profile/insurance/…`): what they post, turned into a valid change for
// `careGroup.updateRecipientDetails`, or an error on each field that's
// wrong, and the rules of the list of plans. Pure, so web:unit tests it. Both
// check the shared schema here, so a mistake shows without a round trip; the
// server checks it again.

type Failure = Extract<ActionResult, { ok: false }>;
const checkFields = () => textOf(profilePages)("errors.check");

const zodIssues = (issues: readonly { path: PropertyKey[]; message: string }[]): FieldIssue[] =>
  issues.map(({ path, message }) => ({ path: path.map(String).join("."), message }));

// ─────────────────────────── Contact ───────────────────────────

/** The Contact sheet's field names (besides the phones, which `PhoneFields` names). */
export const RECIPIENT_CONTACT_FIELD = { email: "email" } as const;

export type RecipientContactChange = { phones: ContactPhone[]; email: string | null };

/**
 * A submitted Contact form: the phones (blank rows left out) and the email. An
 * empty email clears it. An issue on a phone is moved to the form's row it came
 * from (`phones.<row>.number`).
 */
export const parseRecipientContact = (
  form: FormData,
): { ok: true; data: RecipientContactChange } | Failure => {
  const { phones, phoneRows } = phonesFromForm(form);
  const parsed = careRecipientDetailsUpdateZSchema.safeParse({
    phones,
    email: formString(form, RECIPIENT_CONTACT_FIELD.email),
  });
  if (!parsed.success)
    return {
      ok: false,
      error: checkFields(),
      issues: issuesForRows(zodIssues(parsed.error.issues), phoneRows),
    };
  return {
    ok: true,
    data: {
      phones: parsed.data.phones ?? [],
      email: parsed.data.email ?? null,
    },
  };
};

// ─────────────────────────── Insurance ───────────────────────────

/** One plan's form fields, named as the plan's own. */
export const PLAN_FIELDS = ["id", "rank", "insurer", "planName", "memberId", "groupNumber", "phone"] as const;
export type PlanField = (typeof PLAN_FIELDS)[number];
const isPlanField = (field: string): field is PlanField => (PLAN_FIELDS as readonly string[]).includes(field);

/** A submitted plan, or an error on each of its fields that's wrong. */
export const parsePlan = (form: FormData): { ok: true; data: InsurancePlan } | Failure => {
  const parsed = insurancePlanZSchema.safeParse(
    Object.fromEntries(PLAN_FIELDS.map((field) => [field, formString(form, field)])),
  );
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, error: checkFields(), issues: zodIssues(parsed.error.issues) };
};

/**
 * Issues on a sent list (`insurance.1.memberId`) for the sheet of the plan
 * with this id: its own move to its fields (`memberId`); one on another plan
 * or the list has no field there, so its message is the sheet's (`general`).
 */
export const planIssues = (
  issues: readonly FieldIssue[],
  sent: readonly { id: string }[],
  planId: string,
) => {
  const own: FieldIssue[] = [];
  let general: string | undefined;
  for (const issue of issues) {
    const [, index, field = ""] = /^insurance\.(\d+)\.(\w+)/.exec(issue.path) ?? [];
    if (index !== undefined && sent[Number(index)]?.id === planId && isPlanField(field))
      own.push({ ...issue, path: field });
    else general ??= issue.message;
  }
  return { own, general };
};

/**
 * The plans as a save sends them, checked as the server checks them (its
 * limit and its one primary and one secondary), for the sheet of `planId`.
 */
export const checkPlans = (
  plans: readonly InsurancePlan[],
  planId: string,
): { ok: true; data: InsurancePlan[] } | Failure => {
  const parsed = careRecipientDetailsUpdateZSchema.safeParse({ insurance: plans });
  if (parsed.success) return { ok: true, data: parsed.data.insurance ?? [] };
  const { own, general } = planIssues(zodIssues(parsed.error.issues), plans, planId);
  return { ok: false, error: general ?? checkFields(), issues: own };
};

// The list's rules, as pure functions: each save and each Undo applies one to
// the newest list the device has. One plan is primary and one secondary at
// most (the shared schema's rule); any number are other.

/** `rank` if none of `plans` has it, else the next one down that's free (other always is). */
const freeRank = (plans: readonly InsurancePlan[], rank: InsuranceRank): InsuranceRank =>
  INSURANCE_RANKS.slice(INSURANCE_RANKS.indexOf(rank)).find(
    (r) => r === "other" || !plans.some((plan) => plan.rank === r),
  ) ?? "other";

/** The rank a new plan starts with: primary while there's none, then secondary, then other. */
export const nextRank = (plans: readonly InsurancePlan[]): InsuranceRank => freeRank(plans, "primary");

/**
 * The list with `plan` changed (or added at the end). Made primary or
 * secondary while another plan is, the two swap: the other takes this one's
 * old rank, or, for a new plan, the next one down that's free.
 */
export const withPlan = (plans: readonly InsurancePlan[], plan: InsurancePlan): InsurancePlan[] => {
  const old = plans.find((p) => p.id === plan.id);
  const next = old ? plans.map((p) => (p.id === plan.id ? plan : p)) : [...plans, plan];
  if (plan.rank === "other") return next;
  const displaced = plans.find((p) => p.id !== plan.id && p.rank === plan.rank);
  if (!displaced) return next;
  const rank =
    old?.rank ??
    freeRank(
      next.filter((p) => p !== displaced),
      plan.rank,
    );
  return next.map((p) => (p === displaced ? { ...p, rank } : p));
};

/** The list without a plan. The others keep their ranks. */
export const withoutPlan = (plans: readonly InsurancePlan[], id: string): InsurancePlan[] =>
  plans.filter((plan) => plan.id !== id);

/** The list with a removed plan back, at its own rank or, taken since, the next one down that's free. */
export const withPlanBack = (plans: readonly InsurancePlan[], plan: InsurancePlan): InsurancePlan[] => {
  const others = withoutPlan(plans, plan.id);
  return [...others, { ...plan, rank: freeRank(others, plan.rank) }];
};

/** Plans' ranks by id. */
export type PlanRanks = Partial<Record<string, InsuranceRank>>;

/** The ranks a save moved, as they were before it: `before`'s of every plan `after` has at another. */
export const movedRanks = (before: readonly InsurancePlan[], after: readonly InsurancePlan[]): PlanRanks =>
  Object.fromEntries(
    before
      .filter((plan) => after.some((p) => p.id === plan.id && p.rank !== plan.rank))
      .map((plan) => [plan.id, plan.rank]),
  );

/**
 * The list with these plans' ranks put back (an Undo of a swap). A rank a
 * plan not among them holds by now stays its own; whoever had it takes the
 * next one down that's free.
 */
export const withRanksBack = (plans: readonly InsurancePlan[], ranks: PlanRanks): InsurancePlan[] => {
  const settled = plans.filter((plan) => ranks[plan.id] === undefined);
  const back = new Map<string, InsurancePlan>();
  for (const plan of plans) {
    const rank = ranks[plan.id];
    if (rank === undefined) continue;
    const at = { ...plan, rank: freeRank([...settled, ...back.values()], rank) };
    back.set(plan.id, at);
  }
  return plans.map((plan) => back.get(plan.id) ?? plan);
};

/**
 * Lists the server took that this device hasn't shown yet: the newest
 * (`sent`), and every list the device may show on the way to it (`known`:
 * its own from before, and each earlier one this device sent).
 */
export type TakenPlans = { sent: InsurancePlan[]; known: string[] };

/** A device's plans as `TakenPlans` compares them. */
export const plansKey = (plans: readonly InsurancePlan[]) => JSON.stringify(plans);

/**
 * The list a change starts from: the newest the server took while the
 * device shows one on the way to it, else the device's (that save arrived,
 * or another member's change did).
 */
export const startingPlans = (device: InsurancePlan[], taken: TakenPlans | undefined): InsurancePlan[] =>
  taken?.known.includes(plansKey(device)) ? taken.sent : device;

/** What's still on its way after the server took `sent` and the device didn't show it in time. */
export const takenAfter = (
  earlier: TakenPlans | undefined,
  device: InsurancePlan[],
  sent: InsurancePlan[],
): TakenPlans =>
  earlier?.known.includes(plansKey(device))
    ? { sent, known: [...earlier.known, plansKey(earlier.sent)] }
    : { sent, known: [plansKey(device)] };
