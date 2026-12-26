/**
 * The most characters each printed part of a lab result holds. They stand here, where the scan's rules can
 * read them (the domain takes only types from the schema folder); the result's shape
 * (`db/schema/timeline/labValues.ts`, `LAB_VALUE_LIMITS`) takes them from here and is still the one place that
 * decides the shape.
 */
export const LAB_TEXT_LIMITS = {
  name: 120,
  text: 200,
  unit: 40,
  rangeText: 100,
} as const;
