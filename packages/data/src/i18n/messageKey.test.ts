import { describe, expect, it } from "vitest";
import { z } from "zod";
import { MAX_FILE_SIZE_TEXT } from "../domain/documents/fileLimit";
import { ERRORS } from "../errors/constants";
import { errors } from "./en/errors";
import { messageKey } from "./messageKey";

describe("messageKey", () => {
  const text = { a: "Enter a name", deep: { b: "At most {{max}} (of {{all}})" } };

  it("finds a message by its English, its placeholders' values with it", () => {
    expect(messageKey(text, "Enter a name")).toEqual({ key: "a", values: {} });
    expect(messageKey(text, "At most 3 (of 9)")).toEqual({ key: "deep.b", values: { max: "3", all: "9" } });
  });

  it("finds nothing for a message it doesn't hold, or holds only in part", () => {
    expect(messageKey(text, "Enter a name, please")).toBeNull();
    expect(messageKey(text, "")).toBeNull();
  });

  it("looks up Zod's own messages without their types and values", () => {
    const zod = { input: "Invalid input", keys: "Unrecognized keys" };
    const found = (key: string) => ({ key, values: {} });
    expect(messageKey(zod, "Invalid input: expected string, received null")).toEqual(found("input"));
    expect(messageKey(zod, 'Unrecognized keys: "a", "b"')).toEqual(found("keys"));
    expect(messageKey(zod, "Invalid option: expected one of 1|2")).toBeNull();
  });
});

describe("the errors catalog", () => {
  it("knows Zod's own limits, as this version words them", () => {
    const key = (schema: z.ZodType, value: unknown) =>
      messageKey(errors.text, schema.safeParse(value).error?.issues[0]?.message ?? "");
    expect(key(z.string().max(3), "four")).toEqual({ key: "validation.tooLong", values: { max: "3" } });
    expect(key(z.string().min(3), "a")).toEqual({ key: "validation.tooShort", values: { min: "3" } });
    expect(key(z.array(z.string()).max(0), ["a"])).toEqual({
      key: "validation.tooMany",
      values: { max: "0" },
    });
    expect(key(z.number().max(2), 3)).toEqual({ key: "validation.numberBig", values: { max: "2" } });
    expect(key(z.number().min(2), 1)).toEqual({ key: "validation.numberSmall", values: { min: "2" } });
  });

  /** Codes that show the server's own message: staff's (apps' too), the assistant's, and what no screen can cause. */
  const FALLS_BACK =
    /^(baseModel|timelineEntryModel|userModel|userService|careGroupJoinRequestModel|staffGroupService|staffDeletionService|adminAuditService|staff|adminGrant|passkeyRecovery|accountAdmin|dbAccess|assistantActionService|publicForms|emailSuppression|problemReportStaffService|pushSubscriptionService|registeredAppService|waitlistService|permissions|notify):|:immutable$|^groupAdminService:(?!staffMember$)|^settings:(unknownKey|invalid|noReason)$|^searchService:badCursor$|^sync:(readOnlyTable|unknownColumn)$|^timelineEntryService:systemWrittenKind$|^connectorGrantService:(invalid|invalidToken)$|^appCallerService:invalidToken$|^connectorImportService:(importNotFound|importTooOld|importFull)$|^connectorImportUndoService:(notFound|tooOld)$|^connectorTool:(invalid|notImportedYet|filesOff|filesReconnect|pictureUnavailable)$/;
  const seen = Object.entries(ERRORS).filter(
    ([code, { ...error }]) =>
      ((error as { statusCode?: number }).statusCode ?? 500) < 500 && !FALLS_BACK.test(code),
  );

  it("has every code a person can be shown, worded as the server words it", () => {
    const codes = Object.fromEntries(
      Object.entries(errors.text.codes).flatMap(([service, messages]) =>
        Object.entries(messages).map(([code, message]) => [
          `${service}:${code}`,
          message.replace("{{maxFileSize}}", MAX_FILE_SIZE_TEXT),
        ]),
      ),
    );
    expect(codes).toEqual(Object.fromEntries(seen.map(([code, { message }]) => [code, message])));
  });
});
