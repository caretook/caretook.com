// web-push ships no types: the functions we use.
declare module "web-push" {
  import type { Agent } from "node:https";

  export function sendNotification(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: {
      TTL: number;
      urgency: "very-low" | "low" | "normal" | "high";
      topic: string;
      agent: Agent;
      vapidDetails: { subject: string; publicKey: string; privateKey: string };
    },
  ): Promise<{ statusCode: number }>;

  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
}
