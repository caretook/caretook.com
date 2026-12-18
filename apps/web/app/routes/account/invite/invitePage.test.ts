import type { ClosedPreview, UsablePreview } from "./invitePage";

import { INVITE_TTL_DAYS } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import {
  invitedLine,
  inviteTitle,
  inviteView,
  isLink,
  joinLabel,
  roleMeaning,
  roleWithArticle,
} from "./invitePage";

const usable: UsablePreview = {
  state: "usable",
  kind: "email",
  role: "caretaker",
  email: "avery@example.com",
  groupName: "Grandma Example",
  inviterName: "Sam",
  expiresAt: "2026-11-25T12:00:00.000Z",
};

describe("inviteView", () => {
  it("asks someone signed out to create an account (or sign in)", () => {
    expect(inviteView(usable, null)).toEqual({ view: "signUp", invite: usable });
  });

  it("shows the consent screen to the invited address, whatever its case", () => {
    expect(inviteView(usable, { email: " Avery@Example.com" })).toEqual({ view: "consent", invite: usable });
  });

  it("tells another account the invite isn't theirs", () => {
    expect(inviteView(usable, { email: "someone@example.com" })).toEqual({
      view: "wrongAccount",
      invite: usable,
      signedInAs: "someone@example.com",
    });
  });

  it("says plainly when an invite can't be used, naming nothing", () => {
    const closed: ClosedPreview[] = [
      { state: "notFound" },
      { state: "expired", kind: "email" },
      { state: "expired", kind: "link" },
      { state: "revoked" },
      { state: "usedUp" },
      { state: "accepted" },
      { state: "declined" },
      { state: "unavailable" },
    ];
    for (const preview of closed) {
      const view = inviteView(preview, null);
      expect(view.view).toBe("closed");
      if (view.view !== "closed") continue;
      expect(view.title.length).toBeGreaterThan(0);
      expect(`${view.title} ${view.message}`).not.toContain("Grandma");
    }
    const titles = new Set(
      ([{ state: "expired", kind: "email" }, { state: "unavailable" }] as const).map(
        (preview) => (inviteView(preview, null) as { title: string }).title,
      ),
    );
    expect(titles.size).toBe(2);
  });

  it("says an expired email invite's lifetime, and no number for a link, whose lifetime its maker chose", () => {
    const message = (kind: "email" | "link") =>
      (inviteView({ state: "expired", kind }, null) as { message: string }).message;
    expect(message("email")).toContain(String(INVITE_TTL_DAYS));
    expect(message("email")).not.toContain("{{");
    expect(message("link")).not.toMatch(/\d|\{\{/);
  });
});

describe("wording", () => {
  it("names the group and the inviter", () => {
    expect(inviteTitle(usable)).toBe("Join Grandma Example's care group");
    expect(inviteTitle({ ...usable, groupName: null })).toBe("Join a care group");
    expect(invitedLine(usable)).toBe("Sam invited you to join as a caretaker.");
    expect(invitedLine({ ...usable, inviterName: null, role: "admin" })).toBe(
      "Someone invited you to join as an admin.",
    );
    expect(roleWithArticle("mystery")).toBe("mystery");
    expect(invitedLine({ ...usable, role: "easy_helper" })).toBe(
      "Sam invited you to join as an Easy helper.",
    );
  });

  it("says what each role lets the new member do, never who it's for", () => {
    const roles = ["caretaker", "viewer", "admin", "easy_helper", "easy_viewer"];
    expect(new Set(roles.map((role) => roleMeaning(role))).size).toBe(roles.length);
    expect(roleMeaning("mystery")).toBe(roleMeaning("admin"));
    for (const role of ["easy_helper", "easy_viewer"])
      expect(roleMeaning(role)).not.toMatch(/memory|thinking|apps/);
  });
});

describe("a link's page", () => {
  const link: UsablePreview = { ...usable, kind: "link", email: null, role: "viewer" };

  it("lets any signed-in account ask to join", () => {
    expect(inviteView(link, { email: "anyone@example.com" })).toEqual({ view: "consent", invite: link });
    expect(inviteView(link, null)).toEqual({ view: "signUp", invite: link });
  });

  it("asks rather than joins", () => {
    expect(isLink(link)).toBe(true);
    expect(joinLabel(link, false)).toBe("Ask to join");
    expect(joinLabel(link, true)).toBe("Asking…");
    expect(joinLabel(usable, false)).toBe("Join the care group");
  });
});
