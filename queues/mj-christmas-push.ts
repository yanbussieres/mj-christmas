import { defineQueue } from "void";
import { deliverPush, type PushJob } from "../server/push";

export const maxBatchSize = 10;
export const maxBatchTimeout = 1;
export const maxConcurrency = 1;
export const maxRetries = 5;
export const retryDelay = 20;

export default defineQueue<PushJob>(async (batch) => {
  for (const message of batch.messages) {
    try {
      await deliverPush(message.body);
      message.ack();
    } catch (error) {
      console.error("push_delivery_retry", {
        eventId: message.body.eventId,
        attempt: message.attempts,
        errorName: error instanceof Error ? error.name : "UnknownError",
        reason:
          error instanceof Error
            ? error.message
                .replace(/https?:\/\/\S+/g, "[url]")
                .replace(/[A-Za-z0-9_-]{40,}/g, "[redacted]")
            : "Unknown error",
        // A stack identifies the failing operation without logging subscriptions or keys.
        frames: error instanceof Error ? error.stack?.split("\n").slice(1, 4) : [],
      });
      message.retry({ delaySeconds: 20 });
    }
  }
});
