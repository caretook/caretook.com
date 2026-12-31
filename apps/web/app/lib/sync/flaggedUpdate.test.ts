import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { flaggedUpdate } from "./flaggedUpdate";
import { todos } from "./schema";

it("refuses a row that sets nothing by name, and writes nothing", async () => {
  const run = vi.fn();
  const write = (row: Record<string, unknown>) =>
    flaggedUpdate({ run }, todos, row, "flag", eq(todos.id, "one"));
  await expect(write({ title: undefined })).rejects.toThrow("flaggedUpdate");
  expect(run).not.toHaveBeenCalled();
  await write({ title: "Refill", notes: undefined });
  expect(run).toHaveBeenCalledOnce();
});
