import { careGroupService, medicationService, timelineEntryModel } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler } from "./testing";

// todays_doses orders the doses it reads with the last answers from before
// them, by their times (B-1405). All data is fictional.

// 12:00 in Los Angeles (PDT), the group's zone: the read starts as yesterday does, 2030-06-11T07:00Z.
const clock = new Date("2030-06-12T19:00:00.000Z");

describe("todays_doses: an answer and an extra dose either side of the read's start", () => {
  it("counts an interval from given from the answer, not the extra after it", async () => {
    const handler = mcpHandler({ now: () => clock });
    const caretaker = await createUser("caretaker");
    await enablePasswordSignIn(caretaker.user.id);
    const { group, recipient } = await createGroup(caretaker);
    ok(
      await careGroupService.update(caretaker.ctx, {
        filter: { id: { type: "eq", value: group.id } },
        data: { connectorsEnabled: true },
      }),
    );
    const medication = ok(
      await medicationService.create(
        caretaker.ctx,
        {
          groupId: group.id,
          name: "Oxycodone",
          dose: "5 mg",
          schedule: {
            type: "interval",
            everyMinutes: 240,
            from: "given",
            startsAt: "2030-06-11T06:30:00.000Z",
          },
        } as never,
        { changedAt: "2030-06-01T12:00:00.000Z" },
      ),
    )!;
    const addDose = async (occurredAt: string) =>
      ok(
        await timelineEntryModel.create({
          ...caretaker.ctx,
          data: {
            groupId: group.id,
            recipientId: recipient.id,
            kind: "dose",
            occurredAt,
            timeZone: "America/Los_Angeles",
            details: { medicationId: medication.id, status: "given", amount: "5 mg" },
          },
        }),
      )!;
    // One UTC date: the first dose's answer before the read starts, an extra an hour later within it.
    await addDose("2030-06-11T06:30:00.000Z");
    await addDose("2030-06-11T07:30:00.000Z");

    const { tokens } = await connectAssistant({
      email: caretaker.user.email,
      groupId: group.id,
      scope: "read",
    });
    const result = await callTool(handler, tokens.access_token, "todays_doses");
    expect(result.isError).toBeUndefined();
    const { passes } = result.structuredContent as {
      passes: { slots: { medicationId: string; at: string; state: string }[] }[];
    };
    // 4 hours after the answer at 23:30, still open.
    expect(
      passes.flatMap((p) => p.slots).map(({ medicationId, at, state }) => ({ medicationId, at, state })),
    ).toEqual([{ medicationId: medication.id, at: "2030-06-11T03:30:00-07:00", state: "overdue" }]);
  });
});
