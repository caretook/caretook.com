// @caretook/notifications: server only. Email through a typed registry and a
// transactional outbox. In apps/web, import it through app/.server/notifications.ts.
//
//   const queued = await notify("testMessage", {
//     to, data: { name, message }, idempotencyKey: `test:${id}`, tx,
//   });
//   // after the transaction commits:
//   if (!isError(queued)) deliverSoon(queued.id);
export * from "./config";
export * from "./calendarCron";
export * from "./cron";
export * from "./define";
export * from "./dosePush";
export * from "./firstAccount";
export * from "./removePasskeys";
export { NOTICE_NAME_MAX } from "./templates/passkeyChanged";
export * from "./health";
export * from "./devMail";
export * from "./links";
export * from "./outbox";
export * from "./registry";
export * from "./reminders";
export * from "./render";
export * from "./senders";
export * from "./resendWebhook";
export * from "./staffPush";
export * from "./webhookSignature";
export * from "./webPush";
export * from "./push/send";
export * from "./push/outboxPush";
