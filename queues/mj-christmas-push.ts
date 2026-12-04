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
    } catch {
      console.error("push_delivery_retry", {
        eventId: message.body.eventId,
        attempt: message.attempts,
      });
      message.retry({ delaySeconds: 20 });
    }
  }
});
