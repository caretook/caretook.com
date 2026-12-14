import type { DeviceOptions } from "../../../test/device";
import type * as Load from "./loadReportSheet";

import { problemReportSendZSchema } from "@caretook/data/domain";
import { common, problemReport } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { SUPPORT_EMAIL } from "~/lib/app-shell/supportEmail";
import { keepReport, updateReport, waitingReports } from "~/lib/app-shell/waitingReports";
import { fromBase64Url, sniffType } from "~/lib/documents/documentFile";
import { textOf } from "~/lib/i18n/text";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { found } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { PROBE } from "../../../test/probe";

// The picture on the report sheet: the warning, the picked picture redrawn and
// removable, a PDF refused, a send that can't reach the server keeping both,
// and no picture offline. Also the one sheet that opens however it is asked
// for, and the sheet asking before it closes over words after repeated
// failures. Made-up words; pictures drawn here.

/** Holds the sheet's code back, so two asks for it overlap. */
const gate = vi.hoisted(() => {
  const wait: Promise<void> = Promise.resolve();
  return { wait };
});
vi.mock("./loadReportSheet", async () => {
  const original = await vi.importActual<typeof Load>("./loadReportSheet");
  return { default: () => gate.wait.then(() => original.default()) };
});

const t = textOf(problemReport);
const textOfCommon = textOf(common);
const WORDS = "The made-up button does nothing";
const SCREEN = { ...PROBE, id: "routes/app/groups/timeline/route" };

let online = true;
const goOnline = (now: boolean) => {
  online = now;
  window.dispatchEvent(new Event(now ? "online" : "offline"));
};

beforeEach(() => {
  online = true;
  gate.wait = Promise.resolve();
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
  localStorage.clear();
});

afterEach(() => {
  delete (navigator as { onLine?: boolean }).onLine;
  localStorage.clear();
});

const start = async (options: DeviceOptions = {}) => {
  const server: { answer?: () => unknown } = {};
  const sent: ReturnType<typeof problemReportSendZSchema.parse>[] = [];
  await renderWithDevice({
    route: SCREEN,
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    frame: true,
    api: {
      "problemReports.send": (input) => {
        sent.push(problemReportSendZSchema.parse(input));
        return server.answer ? server.answer() : { ok: true };
      },
    },
    ...options,
  });
  return { server, sent };
};

const sheet = () => page.getByRole("dialog", { name: "Report a problem" });
const box = () => sheet().getByRole("textbox", { name: t("question") });
const failed = (outcome: string) => getByCss(`[data-report-failed="${outcome}"]`);
const addButton = () => sheet().getByRole("button", { name: t("picture.add") });
const shown = () => sheet().getByRole("img", { name: t("picture.alt") });
const warning = () => sheet().getByText(t("picture.warning"));
const menuItem = () => page.getByRole("menuitem", { name: "Report a problem" });
const account = () => page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` });

const openSheet = async () => {
  await userEvent.click(account());
  await userEvent.click(menuItem());
  await expect.element(box()).toBeVisible();
};
const send = () => userEvent.click(sheet().getByRole("button", { name: t("send") }));

const draw = async (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas");
  context.fillStyle = "#3a7";
  context.fillRect(0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not draw");
  return new File([blob], "drawn.png", { type: "image/png" });
};
const PDF = new File(["%PDF-1.4\n%%EOF\n"], "made-up.pdf", { type: "application/pdf" });
const pick = (file: File) => getByCss("[data-report-picture] [data-file-input]").upload(file);

const fromBase64 = (text: string) => fromBase64Url(text.replace(/\+/g, "-").replace(/\//g, "_"));

describe("the picture on the sheet", () => {
  test("the warning shows first; a picked picture shows, goes as the redrawn JPEG and can be removed", async () => {
    const { sent } = await start();
    await openSheet();
    await expect.element(warning()).toBeVisible();
    await expect.element(addButton()).toBeEnabled();

    const original = await draw(3000, 1500);
    await pick(original);
    await expect.element(shown()).toBeVisible();
    await userEvent.click(sheet().getByRole("button", { name: t("picture.remove") }));
    await expect.element(shown()).not.toBeInTheDocument();
    await expect.element(addButton()).toBeVisible();

    await pick(original);
    await expect.element(shown()).toBeVisible();
    await userEvent.fill(box(), WORDS);
    await send();
    await expect.poll(() => sent.length).toBe(1);
    const bytes = fromBase64(sent[0]?.picture ?? "");
    expect(sniffType(bytes)).toBe("image/jpeg");
    expect(bytes).not.toEqual(new Uint8Array(await original.arrayBuffer()));
    const image = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }));
    expect(Math.max(image.width, image.height)).toBe(2000);
  });

  test("a PDF is refused in words and no picture is added", async () => {
    await start();
    await openSheet();
    await pick(PDF);
    await expect
      .element(getByCss("[data-picture-refused]"))
      .toHaveTextContent(t("picture.refused.notAllowedType"));
    await expect.element(shown()).not.toBeInTheDocument();
  });

  test("offline no picture can be added, and coming back online allows it", async () => {
    await start();
    await openSheet();
    goOnline(false);
    await expect.element(addButton()).toBeDisabled();
    await expect.element(sheet().getByText(t("picture.needsConnection"))).toBeVisible();
    goOnline(true);
    await expect.element(addButton()).toBeEnabled();
  });

  test("a picture that can't reach the server stays with the words, under one id, nothing on the device; closing still asks; without it the words can wait", async () => {
    const { sent, server } = await start();
    await openSheet();
    await pick(await draw(400, 300));
    await userEvent.fill(box(), WORDS);
    server.answer = () => {
      throw new TypeError("Failed to fetch");
    };
    await send();
    await expect
      .element(failed("unreachable"))
      .toHaveTextContent(t("unreachablePicture", { email: SUPPORT_EMAIL }));
    await send();
    await expect.poll(() => sent.length).toBe(2);
    await expect.element(failed("unreachable")).toBeVisible();
    await expect.element(shown()).toBeVisible();
    await expect.element(box()).toHaveValue(WORDS);
    expect(sent[1]?.id).toBe(sent[0]?.id);
    expect(sent.map(({ attempt }) => attempt)).toEqual([1, 2]);
    expect(waitingReports(TEST_USER.id)).toEqual([]);
    expect(JSON.stringify({ ...localStorage })).not.toContain(WORDS);

    // The same answer twice over: leaving still asks, not loses the words.
    await userEvent.keyboard("{Escape}");
    await found(() => document.querySelector("dialog[open]"));
    expect(sheet().elements()).toHaveLength(1);

    // Remove the picture; the words go on the device, as a repeat of the same report.
    await userEvent.click(
      page
        .elementLocator(document.querySelector("dialog[open]") as Element)
        .getByRole("button", { name: textOfCommon("kit.keepEditing") }),
    );
    await userEvent.click(sheet().getByRole("button", { name: t("picture.remove") }));
    goOnline(false);
    await send();
    await expect.element(getByCss("[data-report-done] p")).toHaveTextContent(t("waiting"));
    expect(waitingReports(TEST_USER.id).map(({ id, message }) => [id, message])).toEqual([
      [sent[0]?.id, WORDS],
    ]);
  });
});

describe("one sheet", () => {
  test("a toast's Open and the menu, asked together, show one sheet; closed, it opens again", async () => {
    const id = crypto.randomUUID();
    keepReport(
      TEST_USER.id,
      {
        id,
        message: WORDS,
        details: {
          appVersion: "dev",
          screen: "unknown",
          browser: null,
          os: null,
          online: true,
          sync: { state: "ok" as const, waiting: 0 },
          errorCodes: [],
        },
      },
      1,
    );
    updateReport(TEST_USER.id, id, { refused: "BAD_REQUEST" });
    await start();
    let release = () => {};
    gate.wait = new Promise<void>((resolve) => (release = resolve));
    await userEvent.click(getByCss("[data-report-refused]").getByRole("button", { name: t("refusedOpen") }));
    await userEvent.click(account());
    await userEvent.click(menuItem());
    release();
    await expect.element(sheet()).toBeVisible();
    expect(document.querySelectorAll("[data-report-sheet]")).toHaveLength(1);

    await userEvent.click(sheet().getByRole("button", { name: textOfCommon("kit.close") }));
    await expect.element(sheet()).not.toBeInTheDocument();
    await openSheet();
  });
});
