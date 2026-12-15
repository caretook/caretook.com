import { describe, expect, test, vi } from "vitest";

import { renderInRouter } from "../../../test/device";
import { getByCss } from "../../../test/locators";
import { useOnce } from "./useOnce";

// The double-tap guard by itself: presses in one tick (no render between
// them, so no disabled button can help), then one after the request ends.

function Press({ request, onError }: { request: () => Promise<void>; onError: (error: unknown) => void }) {
  const once = useOnce();
  return (
    <button type="button" data-press onClick={() => void once(request).catch(onError)}>
      Press
    </button>
  );
}

/** The button, with a request the test ends by hand. */
const open = async () => {
  const requests: { resolve: () => void; reject: (error: unknown) => void }[] = [];
  const request = vi.fn(() => new Promise<void>((resolve, reject) => requests.push({ resolve, reject })));
  const onError = vi.fn();
  await renderInRouter(<Press request={request} onError={onError} />);
  const button = getByCss("[data-press]").element() as HTMLButtonElement;
  return { button, request, requests, onError };
};

const TURNED_DOWN = new Error("no connection");

describe("useOnce", () => {
  test("two presses in one tick send one request, and the next goes out once it finishes", async () => {
    const { button, request, requests, onError } = await open();
    button.click();
    button.click();
    expect(request).toHaveBeenCalledTimes(1);

    requests[0]?.resolve();
    await expect
      .poll(() => {
        button.click();
        return request.mock.calls.length;
      })
      .toBe(2);
    expect(onError).not.toHaveBeenCalled();
  });

  test("a request that rejects reaches the caller and frees the next press", async () => {
    const { button, request, requests, onError } = await open();
    button.click();
    button.click();
    expect(request).toHaveBeenCalledTimes(1);

    requests[0]?.reject(TURNED_DOWN);
    await expect.poll(() => onError.mock.calls).toEqual([[TURNED_DOWN]]);
    button.click();
    button.click();
    expect(request).toHaveBeenCalledTimes(2);
  });

  test("so does one that throws before it returns", async () => {
    const { button, request, onError } = await open();
    request.mockImplementationOnce(() => {
      throw TURNED_DOWN;
    });
    button.click();
    await expect.poll(() => onError.mock.calls).toEqual([[TURNED_DOWN]]);
    button.click();
    button.click();
    expect(request).toHaveBeenCalledTimes(2);
  });
});
