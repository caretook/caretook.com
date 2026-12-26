import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { LayoutChunk, layoutChunk } from "./layoutChunk";

// A lazy part of the frame (the pull, the group menu's "Finish setting up"):
// slow to load, and not loading at all.

const Part = ({ name }: { name: string }) => <p>{name}</p>;

test("a slow part shows once it has loaded, and only while it's on", async () => {
  let arrive: (part: typeof Part) => void = () => {};
  const slow = new Promise<typeof Part>((resolve) => (arrive = resolve));
  const load = vi.fn(() => slow);
  const shown = await render(<LayoutChunk on={false} load={load} props={{ name: "The part" }} />);
  expect(load).not.toHaveBeenCalled();
  await shown.rerender(<LayoutChunk on load={load} props={{ name: "The part" }} />);
  expect(shown.container.textContent).toBe("");
  arrive(Part);
  await expect.element(page.getByText("The part")).toBeVisible();
  await shown.rerender(<LayoutChunk on={false} load={load} props={{ name: "The part" }} />);
  expect(shown.container.textContent).toBe("");
});

test("without its chunk the page goes on, and a part mounted again asks again", async () => {
  let fails = true;
  const load = layoutChunk(() => (fails ? Promise.reject(new Error("no chunk")) : Promise.resolve(Part)));
  const at = (key: string) => (
    <>
      <p>The page</p>
      <LayoutChunk key={key} on load={load} props={{ name: "The part" }} />
    </>
  );
  const shown = await render(at("first"));
  await expect.poll(() => window.optionalChunks).toBe(0);
  await expect.element(page.getByText("The page")).toBeVisible();
  expect(shown.container.textContent).toBe("The page");
  fails = false;
  await shown.rerender(at("second"));
  await expect.element(page.getByText("The part")).toBeVisible();
});

test("a needed part is asked for three times, then the page waits for a reload; coming online asks again", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    let fails = true;
    const load = vi.fn(() => (fails ? Promise.reject(new Error("no chunk")) : Promise.resolve(Part)));
    await render(<LayoutChunk needed on load={load} props={{ name: "The part" }} />);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(load).toHaveBeenCalledTimes(2);
    expect(window.reloadOnReturn).toBeFalsy();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(load).toHaveBeenCalledTimes(3);
    expect(logged).toHaveBeenCalledOnce();
    expect(window.reloadOnReturn).toBe(true);
    fails = false;
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(4);
    expect(window.reloadOnReturn).toBe(false);
  } finally {
    vi.useRealTimers();
    logged.mockRestore();
  }
  await expect.element(page.getByText("The part")).toBeVisible();
});
