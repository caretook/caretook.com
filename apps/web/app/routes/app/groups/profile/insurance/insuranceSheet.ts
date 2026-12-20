import type { InsurancePlan } from "@caretook/data/schema";
import type { RouterContextProvider } from "react-router";
import type { Refusal } from "~/lib/core/api";
import type { ProfileSaved } from "~/lib/profiles/profileSave";
import type { SyncDb } from "~/lib/sync";
import type { PlanRanks } from "../detailsFormData";

import { frame, profilePages } from "@caretook/data/i18n";
import { DETAILS_LIMITS } from "@caretook/data/schema";
import { editUndoGuard, recordEdit } from "~/lib/app-shell/editUndo";
import { getGroup } from "~/lib/app-shell/group";
import { recordAction } from "~/lib/app-shell/recentActions";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { sessionContext } from "~/lib/auth/session";
import { refuse } from "~/lib/core/api";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { failedProfileSave, failedSaveText } from "~/lib/profiles/profileSave";
import { planTitle, toRecipientDetails } from "~/lib/profiles/recipientDetails";
import { loadRecipientDetailsRows, waitForRecipientDetails } from "~/lib/profiles/recipientDetails.sync";
import {
  checkPlans,
  movedRanks,
  parsePlan,
  planIssues,
  withoutPlan,
  withPlan,
  withPlanBack,
  withRanksBack,
} from "../detailsFormData";

// The insurance plans' saves, one plan at a time (writers, online only, as
// the user the sheet was shown to). The plans are one list on the recipient's
// details, and a save sends all of it, so every save, Remove and Undo applies
// its one change to the newest list this device has, never to the list a
// sheet opened with: a plan added or changed since stays.

type PlansChange = { before: InsurancePlan[]; after: InsurancePlan[] };

/** The last change still out, so the next one reads the list it left. */
let turn: Promise<unknown> = Promise.resolve();

/**
 * The list the server last took, by device database and group, with the device's list when it
 * did, kept while the device's list stays that older one: a sync slower than
 * the wait would otherwise leave the next change to start from the older
 * list and send a plan just saved away again. Any change on the device (this
 * save arriving, or another member's) ends it.
 */
const takenOn = new WeakMap<SyncDb, Map<string, { sent: InsurancePlan[]; stale: string }>>();
const takenBy = (db: SyncDb) => {
  const known = takenOn.get(db) ?? new Map<string, { sent: InsurancePlan[]; stale: string }>();
  takenOn.set(db, known);
  return known;
};

/** The list a change starts from: the device's, or the one the server took while the device hasn't moved. */
const latestPlans = async (db: SyncDb, groupId: string) => {
  const [row] = await loadRecipientDetailsRows(db, groupId);
  const plans = toRecipientDetails(row).insurance;
  const taken = takenBy(db);
  const kept = taken.get(groupId);
  if (kept && kept.stale === JSON.stringify(plans)) return kept.sent;
  taken.delete(groupId);
  return plans;
};

/**
 * Apply `change` to the newest plans (`latestPlans`), send them and wait for
 * them to sync back. A refusal `change` or the shared checks give (for the plan `planId`)
 * is returned with nothing sent; the call's own failure throws.
 */
function changePlans(
  { db, groupId, forUser }: { db: SyncDb; groupId: string; forUser: string },
  planId: string,
  change: (plans: InsurancePlan[]) => InsurancePlan[] | Refusal,
): Promise<PlansChange | Refusal> {
  const run = async () => {
    const before = await latestPlans(db, groupId);
    const changed = change(before);
    if ("ok" in changed) return changed;
    const checked = checkPlans(changed, planId);
    if (!checked.ok) return checked;
    const after = checked.data;
    await rpc.careGroup.updateRecipientDetails({ groupId, insurance: after }, { context: { forUser } });
    const taken = takenBy(db);
    if (await waitForRecipientDetails(db, groupId, { insurance: after })) taken.delete(groupId);
    else {
      const [row] = await loadRecipientDetailsRows(db, groupId);
      taken.set(groupId, { sent: after, stale: JSON.stringify(toRecipientDetails(row).insurance) });
    }
    return { before, after };
  };
  const result = turn.then(run);
  turn = result.catch(() => undefined);
  return result;
}

const gone = () => refuse(textOf(profilePages)("insurance.gone"));
const planIn = (plans: readonly InsurancePlan[], id: string) => plans.find((plan) => plan.id === id);

/** An Undo's result: a refusal's or a failed call's words. */
const undone = async (run: Promise<PlansChange | Refusal>, forUser: string) => {
  try {
    const result = await run;
    return "ok" in result ? { ok: false as const, error: result.error } : { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: await failedSaveText(e, forUser) };
  }
};

/** A form's post, as a plan's sheet makes it. */
const posted = (context: Readonly<RouterContextProvider>, groupId: string, form: FormData) => {
  getGroup(context);
  // Saved as the user the form was shown to, not the session's: its check may have found someone else since.
  const forUser = formString(form, FOR_USER_FIELD);
  const { db } = context.get(sessionContext);
  return { to: { db, groupId, forUser }, forUser, undoable: editUndoGuard(forUser) };
};

/** A failed call as the plan's sheet shows it: its own fields' issues on them. */
const failed = (e: unknown, forUser: string, planId: string, sent: readonly InsurancePlan[]) =>
  failedProfileSave(e, forUser, (issues) => planIssues(issues, sent, planId).own);

/**
 * Save the posted plan: a new one, or with `planId` that one, changed. One
 * removed meanwhile (here or on another device) isn't added back: the sheet
 * says it's gone. Then Undo: a new plan goes again; a changed one gets the
 * changed fields' old values; and the ranks the save moved go back.
 */
export async function savePlan(
  context: Readonly<RouterContextProvider>,
  groupId: string,
  form: FormData,
  planId?: string,
): Promise<ProfileSaved> {
  const { to, forUser, undoable } = posted(context, groupId, form);
  const parsed = parsePlan(form);
  if (!parsed.ok) return parsed;
  const plan = planId ? { ...parsed.data, id: planId } : parsed.data;
  let sent: InsurancePlan[] = [];
  let saved: PlansChange | Refusal;
  try {
    saved = await changePlans(to, plan.id, (plans) =>
      planId && !planIn(plans, planId) ? gone() : (sent = withPlan(plans, plan)),
    );
  } catch (e) {
    return failed(e, forUser, plan.id, sent);
  }
  if ("ok" in saved) return saved;
  if (!undoable()) return { ok: true };

  const { before, after } = saved;
  const moved = movedRanks(before, after);
  const old = planIn(before, plan.id);
  if (!old) {
    recordAction({
      groupId,
      label: textOf(frame)("saved", { name: planTitle(plan) }),
      undo: () =>
        undone(
          changePlans(to, plan.id, (plans) =>
            planIn(plans, plan.id) ? withRanksBack(withoutPlan(plans, plan.id), moved) : gone(),
          ),
          forUser,
        ),
    });
    return { ok: true };
  }
  // Each moved rank is a field of its own, so saves to this plan that join one action keep every plan's first.
  const { rank: _, ...fields } = planIn(after, plan.id) ?? plan;
  const ranks = (of: readonly InsurancePlan[]) =>
    Object.fromEntries(
      of.filter((p) => moved[p.id] !== undefined).map((p) => [`${RANK_OF}${p.id}`, p.rank] as const),
    );
  recordEdit<Partial<InsurancePlan> & Record<string, unknown>>({
    groupId,
    name: planTitle(plan),
    key: `insurance_plan:${plan.id}`,
    before: { ...old, ...ranks(before) },
    after: { ...fields, ...ranks(after) },
    write: (prior) =>
      undone(
        changePlans(to, plan.id, (plans) => {
          if (!planIn(plans, plan.id)) return gone();
          const { values, ranks } = priorOf(prior);
          return withRanksBack(
            plans.map((p) => (p.id === plan.id ? { ...p, ...values } : p)),
            ranks,
          );
        }),
        forUser,
      ),
  });
  return { ok: true };
}

/** The field an edit's Undo keeps a plan's old rank in: `rank:<plan id>`. */
const RANK_OF = "rank:";

/** An edit's Undo's fields: the plan's own old values, and the ranks to put back. */
const priorOf = (prior: Record<string, unknown>) => {
  const ranks: PlanRanks = {};
  const values: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(prior))
    if (key.startsWith(RANK_OF)) ranks[key.slice(RANK_OF.length)] = value as InsurancePlan["rank"];
    else values[key] = value;
  return { values: values as Partial<InsurancePlan>, ranks };
};

/** Remove a plan at once, with Undo ("Deleted: Medicare"), which puts it back in the list as it is then. */
export async function removePlan(
  context: Readonly<RouterContextProvider>,
  groupId: string,
  form: FormData,
  planId: string,
): Promise<ProfileSaved> {
  const { to, forUser, undoable } = posted(context, groupId, form);
  let removed: PlansChange | Refusal;
  try {
    removed = await changePlans(to, planId, (plans) =>
      planIn(plans, planId) ? withoutPlan(plans, planId) : gone(),
    );
  } catch (e) {
    return failed(e, forUser, planId, []);
  }
  if ("ok" in removed) return removed;
  const plan = planIn(removed.before, planId);
  if (plan && undoable())
    recordAction({
      groupId,
      label: textOf(profilePages)("undo.planDeleted", { plan: planTitle(plan) }),
      toastData: { "data-plan-removed": planId },
      undo: () =>
        undone(
          changePlans(to, planId, (plans) =>
            withoutPlan(plans, planId).length >= DETAILS_LIMITS.insurance
              ? refuse(textOf(profilePages)("insurance.most", { limit: DETAILS_LIMITS.insurance }))
              : withPlanBack(plans, plan),
          ),
          forUser,
        ),
    });
  return { ok: true };
}

/** The `intent` the edit sheet's Remove posts. */
export const REMOVE_PLAN = "remove";
