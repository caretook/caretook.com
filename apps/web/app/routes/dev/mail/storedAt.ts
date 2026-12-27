import { dateTimeFormat } from "@caretook/data/domain";

/** When a message was stored, date and time: `toLocaleString`'s own text (a formatter given no fields leaves the time out). */
export const storedAt = (createdAt: string | number | Date) =>
  dateTimeFormat(undefined, {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).format(new Date(createdAt));
