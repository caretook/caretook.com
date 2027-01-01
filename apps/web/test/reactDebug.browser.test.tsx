import { createElement } from "react";
import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";

test("every element shares one owner stack, however few were made", () => {
  const stackOf = (id: string) =>
    (createElement("i", { id }) as unknown as { _debugStack: Error })._debugStack;
  expect(stackOf("1")).toBeInstanceOf(Error);
  expect(stackOf("2")).toBe(stackOf("1"));
});

test("a render leaves nothing in the performance panel", async () => {
  const measure = vi.spyOn(performance, "measure");
  const Named = ({ n }: { n: number }) => <p>{n}</p>;
  const view = await render(<Named n={1} />);
  await view.rerender(<Named n={2} />);
  expect(measure).not.toHaveBeenCalled();
  measure.mockRestore();
});

test("a page is never idle, so no screen readies Jot or the medicine names for a test that isn't about them", () => {
  const ready = vi.fn();
  expect(window.requestIdleCallback(ready)).toBe(0);
});
