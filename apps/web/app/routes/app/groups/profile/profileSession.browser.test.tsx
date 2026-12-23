import type { Locator } from "vitest/browser";

import { common } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DETAILS, openProfile, PROFILE_URL } from "./profileWorld";
import { OTHER_USER, switchableUser, switchSession } from "../../settings/account/sessionWorld";
import { TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";

// The profile's sheets when the cookie is someone else's and this tab still
// shows the first person: every save is refused, nothing says it was saved,
// and what was typed stays. The calls and the stand-in server are profileWorld's.
// Every sheet's save fails through `failedProfileSave`, and basics, note and
// routine save through one `saveRecipientSheet`, so basics alone shows their
// refusal, with the tab knowing of them (a load again would show theirs). Its
// other answers (no answer, nobody's, theirs still) are `refusedFor`'s:
// settings/groupSession.browser.test.tsx's.

const field = (selector: string) => getByCss(`[role=dialog] ${selector}`);

const PLAN = `insurance/${String(DETAILS.insurance[0]!.id)}`;
const sheetUrl = (sheet: string) => `${PROFILE_URL}/${sheet}`;

/** Each sheet: the call its save starts with, and a field with what's typed in it. */
const SHEETS: {
  /** Its path under the profile. */
  sheet: string;
  /** The page's link that opens it. */
  link?: string;
  call: string;
  typedIn: () => Locator;
  /** Whether this tab has learned of them (a background check) before the save; left out, its save is basics'. */
  learned?: boolean;
}[] = [
  {
    sheet: "basics",
    call: "careGroup.updateRecipient",
    typedIn: () => field('[name="preferredName"]'),
    learned: true,
  },
  { sheet: "note", call: "careGroup.updateRecipient", typedIn: () => field('[name="notes"]') },
  { sheet: "routine", call: "careGroup.updateRecipient", typedIn: () => field('[name="likes"]') },
  {
    sheet: "contact",
    call: "careGroup.updateRecipientDetails",
    typedIn: () => field('[name="phoneLabel"]').first(),
    learned: false,
  },
  {
    sheet: PLAN,
    link: `a[href$="/${PLAN}"]`,
    call: "careGroup.updateRecipientDetails",
    typedIn: () => field('[name="planName"]'),
    learned: false,
  },
  {
    sheet: "emergency",
    call: "careGroup.saveEmergencyList",
    typedIn: () => field('[data-draft-field="relationship"]'),
    learned: false,
  },
];
const TYPED = "Typed by the first person";

const alert = () => page.getByRole("dialog").getByRole("alert");
const save = () => page.getByRole("dialog").getByRole("button", { name: "Save" });

const editLink = ({ sheet, link }: (typeof SHEETS)[number]) =>
  getByCss(`main ${link ?? (sheet === "basics" ? "a[data-edit-basics]" : `a[data-edit-sheet="${sheet}"]`)}`);

/** Open the sheet from the page and type in it. */
const openTyped = async (which: (typeof SHEETS)[number], options: Parameters<typeof openProfile>[0] = {}) => {
  const { sheet, typedIn } = which;
  const { user, learn } = switchableUser();
  // The device has its settings already, so no load waits for them (a refused one goes to sign-in).
  const api = { "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }), ...options.api };
  const device = await openProfile({ user, frame: true, ...options, api });
  await userEvent.click(editLink(which));
  // The emergency sheet asks how someone new is related.
  if (sheet === "emergency") {
    await userEvent.click(field("[data-add-emergency]"));
    await userEvent.fill(page.getByRole("dialog").getByRole("combobox"), "Noor Example");
    await userEvent.click(page.getByRole("option", { name: /Noor Example/ }));
    await userEvent.fill(field('[data-draft-field="phone"]'), "(555) 010-7055");
  }
  await userEvent.fill(typedIn(), TYPED);
  // Out of the field: a phone label's suggestions close.
  await userEvent.tab();
  expect(device.location()).toBe(sheetUrl(sheet));
  return { device, learn };
};

const expectRefused = async (
  { sheet, typedIn }: (typeof SHEETS)[number],
  device: Awaited<ReturnType<typeof openProfile>>,
) => {
  await expect.element(alert()).toHaveTextContent(common.text.errors.signedOut);
  await device.settle();
  await expect.element(typedIn()).toHaveValue(TYPED);
  expect(device.location()).toBe(sheetUrl(sheet));
};

/** The person the frame shows: its loader's, so a reload after a save shows who it found. */
const userMenu = () => document.querySelector('[data-region="user"]')?.innerHTML ?? "";

describe.each(SHEETS)("the $sheet sheet, the session someone else's", (which) => {
  if (which.learned !== undefined)
    test("a save is never made as them, and what was typed stays", async () => {
      const { device, learn } = await openTyped(which);
      const shown = userMenu();
      const { refused } = switchSession();
      if (which.learned) learn();
      await userEvent.click(save());
      await expectRefused(which, device);
      expect(refused).toContain(which.call);
      expect(device.calls.of(which.call)).toEqual([]);
      // Nothing loaded again, so nothing of theirs is shown.
      expect(userMenu()).toBe(shown);
    });

  test("once a load learns of them, what was typed before isn't in their form", async () => {
    const { device, learn } = await openTyped(which);
    learn();
    const link = (await editLink(which).findElement()) as HTMLElement;
    link.click();
    // The emergency sheet's typed field goes with the person it was about.
    const kept = () =>
      [...document.querySelectorAll<HTMLInputElement>("[role=dialog] :is(input, textarea)")].some(
        (el) => el.value === TYPED,
      );
    await expect.poll(kept).toBe(false);
    expect(device.location()).toBe(sheetUrl(which.sheet));
    await expect.element(field('input[name="forUser"]')).toHaveValue(OTHER_USER.id);
  });
});
