// The pure logic: rules, parsing, display text and date arithmetic that define
// no table, relation, row type or Zod schema. Client-safe: imports only types
// from the schema folder, never drizzle-orm or the pg driver (domain.test.ts).
// One folder per area, mirroring the schema folder.
export * from "./admin";
export * from "./appointments";
export * from "./assistant";
export * from "./auth";
export * from "./booklet";
export * from "./calendars";
export * from "./care-periods";
export * from "./core";
export * from "./documents";
export * from "./labs";
export * from "./live-notes";
export * from "./marketing";
export * from "./medications";
export * from "./profiles";
export * from "./scan";
export * from "./search";
export * from "./sync";
export * from "./timeline";
export * from "./todos";
export { PHONE_LABEL_WORDS } from "./providers/phoneLabelWords";
