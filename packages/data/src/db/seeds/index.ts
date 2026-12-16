import { getDbConfig } from "../../config";
import { isError, newError } from "../../errors";
import { backfill as backfillSymptomTypes } from "../../services/symptomTypeService";
import { isDemoEnv } from "../../utils/deployedEnvs";
import { dbMayFail } from "../client";
import { readMarker } from "../environmentMarker";
import * as accessCodes from "./accessCodes";
import * as accounts from "./accounts";
import * as appointments from "./appointments";
import * as appointmentSeries from "./appointmentSeries";
import * as careGroups from "./careGroups";
import * as carePeriods from "./carePeriods";
import * as connectors from "./connectors";
import { seedRefusal } from "./guard";
import * as invites from "./invites";
import * as medicationPasses from "./medicationPasses";
import * as medications from "./medications";
import * as moreGroups from "./moreGroups";
import { seedNowOf } from "./now";
import * as onboardingUser from "./onboardingUser";
import * as profiles from "./profiles";
import * as providers from "./providers";
import * as realOwners from "./realOwners";
import * as sampleDocuments from "./sampleDocuments";
import * as secondGroup from "./secondGroup";
import * as setupDismissed from "./setupDismissed";
import * as staff from "./staff";
import * as basicsGroup from "./basicsGroup";
import * as todos from "./todos";
import * as timelineEntries from "./timelineEntries";
import * as users from "./users";
import * as conditions from "./conditions";
import * as medicationConditions from "./medicationConditions";
import * as conditionManagers from "./conditionManagers";
import * as tags from "./tags";
import * as entryMembers from "./entryMembers";

const STEPS = {
  users: () => users.seed(),
  accounts: () => accounts.seed(),
  careGroups: (now: number) => careGroups.seed(now),
  timelineEntries: (now: number) => timelineEntries.seed(now),
  secondGroup: (now: number) => secondGroup.seed(now),
  providers: (now: number) => providers.seed(now),
  invites: (now: number) => invites.seed(now),
  accessCodes: (now: number) => accessCodes.seed(now),
  medicationPasses: () => medicationPasses.seed(),
  medications: (now: number) => medications.seed(now),
  appointments: (now: number) => appointments.seed(now),
  profiles: () => profiles.seed(),
  carePeriods: (now: number) => carePeriods.seed(now),
  moreGroups: (now: number) => moreGroups.seed(now),
  staff: () => staff.seed(),
  onboardingUser: () => onboardingUser.seed(),
  todos: (now: number) => todos.seed(now),
  connectors: () => connectors.seed(),
  conditions: () => conditions.seed(),
  medicationConditions: () => medicationConditions.seed(),
  conditionManagers: () => conditionManagers.seed(),
  appointmentSeries: (now: number) => appointmentSeries.seed(now),
  basicsGroup: (now: number) => basicsGroup.seed(now),
  tags: (now: number) => tags.seed(now),
  entryMembers: () => entryMembers.seed(),
  sampleDocuments: () => sampleDocuments.seed(),
};

type Step = keyof typeof STEPS;

/** Every step of the full seed, in order (realOwners, setupDismissed and the password rotation follow). */
export const FULL_ORDER: readonly Step[] = [
  "users",
  "accounts",
  "careGroups",
  "timelineEntries",
  "secondGroup",
  "providers",
  "invites",
  "accessCodes",
  "medicationPasses",
  "medications",
  "appointments",
  "profiles",
  "carePeriods",
  "moreGroups",
  "staff",
  "onboardingUser",
  "todos",
  "connectors",
  "conditions",
  "medicationConditions",
  "conditionManagers",
  "appointmentSeries",
  "basicsGroup",
  "tags",
  "entryMembers",
  "sampleDocuments",
];

const NOT_IN_DEMO: readonly Step[] = ["staff", "onboardingUser", "invites", "accessCodes", "connectors"];

/**
 * What `APP_ENV=demo` runs: the full order without staff, the onboarding user, invites, access
 * codes and connectors (and without `realOwners`). The second and more groups stay, because other
 * steps write rows into them.
 */
export const DEMO_ORDER: readonly Step[] = FULL_ORDER.filter((step) => !NOT_IN_DEMO.includes(step));

/**
 * Insert development data. Each seed must be idempotent (safe to re-run).
 * Seeds write straight to the tables (no models), so they also work before
 * any users exist. Order matters once tables reference each other.
 *
 * Refuses production, a non-local database (unless `APP_ENV=staging` or `demo`), and
 * staging or demo without a secret `SEED_USER_PASSWORD` (`seedRefusal`, guard.ts).
 * On staging it also moves seeded accounts to the current
 * `SEED_USER_PASSWORD` (`accounts.rotateStagingPasswords`) and makes every
 * real (not `@example.com`) account an owner of each seeded group
 * (`realOwners.seed`), so whoever tests staging sees the fictional data.
 * `APP_ENV=demo` runs `DEMO_ORDER` only, and rotates the passwords too.
 *
 * Every row laid relative to "now" uses one instant, `SEED_NOW` when set
 * (`seedNowOf`, now.ts), else the clock; a `SEED_NOW` that is no time refuses.
 */
export const seed = async () => {
  const marker = await readMarker();
  if (isError(marker)) return marker;
  const refusal = seedRefusal({ ...process.env, marker, DATABASE_URL: getDbConfig().url });
  if (refusal) return newError({ code: refusal });
  const now = seedNowOf(process.env);
  if (now === null) return newError({ code: "db:seed:now" });

  const demo = isDemoEnv(process.env.APP_ENV);
  const order = demo ? DEMO_ORDER : FULL_ORDER;

  return dbMayFail(async () => {
    for (const step of order) await STEPS[step](now);
    // After every group exists.
    if (!demo) {
      const { added } = await realOwners.seed();
      if (added) console.log(`Made real account(s) owners of seeded groups: ${added} membership(s) added`);
    }
    // After every membership exists: seeded members don't get the setup card.
    await setupDismissed.seed();
    // Last, once every seed has made its accounts.
    const { updated } = await accounts.rotateStagingPasswords();
    if (updated) console.log(`Set ${updated} seeded account(s) to the current SEED_USER_PASSWORD`);
    // The symptom catalog: seeds insert groups and entries
    // directly, after migrate's backfill ran, so it runs again here.
    const symptoms = await backfillSymptomTypes();
    if (isError(symptoms)) throw symptoms;
  }, "db:seed");
};
