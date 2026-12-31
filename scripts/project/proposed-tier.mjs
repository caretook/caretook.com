// The tier the core's check plan proposes for a landing of some files, on check-plan-rules.json, asked in this
// process: for the tests, which ask dozens of times (a process each took half a second or more on a runner).
/** @type {{ checkPlan: () => { proposeTier: (changed: string[]) => { tier: string } } }} */
const { checkPlan } = await import(
  new URL("../../node_modules/risa/loops/check-plan.mjs", import.meta.url).href
);

/** The tier proposed for a diff of these files: "none", "unit", … */
export const proposedTier = (/** @type {string[]} */ files) => checkPlan().proposeTier(files).tier;
