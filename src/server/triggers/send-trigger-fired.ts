import "server-only";
import { enqueue } from "~/server/queue/enqueue";
import type { TriggerFiredMessage } from "~/server/triggers/trigger-fired.schema";

const triggerEventsTopic = "trigger-events";

export const sendTriggerFired = async (
  message: TriggerFiredMessage,
): Promise<void> => {
  await enqueue(triggerEventsTopic, message, message.webhookId);
};
