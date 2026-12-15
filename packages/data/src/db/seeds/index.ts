import { getDbConfig } from "../../config";
import { isError, newError } from "../../errors";
import { backfill as backfillSymptomTypes } from "../../services/symptomTypeService";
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
import * as secondGroup from "./secondGroup";
import * as setupDismissed from "./setupDismissed";
import * as staff from "./staff";
import * as tedderFamily from "./tedderFamily";
import * as todos from "./todos";
import * as timelineEntries from "./timelineEntries";
import * as users from "./users";
import * as conditions from "./conditions";
import * as medicationConditions from "./medicationConditions";
import * as conditionManagers from "./conditionManagers";
import * as tags from "./tags";
import * as entryMembers from "./entryMembers";

/**
 * Insert development data. Each seed must be idempotent (safe to re-run).
 * Seeds write straight to the tables (no models), so they also work before
 * any users exist. Order matters once tables reference each other.
 *
 * Refuses production, a non-local database (unless `APP_ENV=staging`), and
 * staging without a secret `SEED_USER_PASSWORD` (`seedRefusal`, guard.ts).
 * On staging it also moves seeded accounts to the current
 * `SEED_USER_PASSWORD` (`accounts.rotateStagingPasswords`) and makes every
 * real (not `@example.com`) account an owner of each seeded group
 * (`realOwners.seed`), so whoever tests staging sees the fictional data.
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

  return dbMayFail(async () => {
    await users.seed();
    await accounts.seed();
    await careGroups.seed();
    await timelineEntries.seed(now);
    await secondGroup.seed(now);
    await providers.seed(now);
    await invites.seed(now);
    await accessCodes.seed(now);
    await medicationPasses.seed();
    await medications.seed(now);
    await appointments.seed(now);
    await profiles.seed();
    await carePeriods.seed(now);
    await moreGroups.seed(now);
    await staff.seed();
    await onboardingUser.seed();
    await todos.seed(now);
    await connectors.seed();
    await conditions.seed();
    await medicationConditions.seed();
    await conditionManagers.seed();
    await appointmentSeries.seed(now);
    await tedderFamily.seed(now);
    await tags.seed(now);
    await entryMembers.seed();
    // After every group exists.
    const { added } = await realOwners.seed();
    if (added) console.log(`Made real account(s) owners of seeded groups: ${added} membership(s) added`);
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
