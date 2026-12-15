// The two template groups' ids, in a module of their own with no imports: the
// demo copier (services/demoCopyService.ts) needs them without pulling in the
// seed code (seeds/accounts.ts imports a devDependency).

/** "All the bells and whistles" (careGroups.ts). */
export const DEV_GROUP_ID = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001";
/** "Just the basics" (basicsGroup.ts); `basicsId("00", 1)` there. */
export const BASICS_GROUP_ID = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2c000001";
