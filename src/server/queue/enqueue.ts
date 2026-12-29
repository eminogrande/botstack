import "server-only";
import { z } from "zod";
import { Prisma } from "~/generated/prisma/client";
import { db } from "~/server/db";

type QueueTopic = "routine-runs" | "trigger-events";

// The stored payload must be JSON, so anything else is refused before the write.
const payloadSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.json()),
  z.record(z.string(), z.json()),
]);

/**
 * Adds one message to the queue for the drain loop to pick up.
 * The same idempotency key twice is one message, so a retry after a crash drops the repeat.
 */
export const enqueue = async (
  topic: QueueTopic,
  payload: unknown,
  idempotencyKey: string,
): Promise<void> => {
  try {
    await db.queueMessage.create({
      data: {
        topic,
        payload: payloadSchema.parse(payload),
        idempotencyKey,
      },
    });
  } catch (error) {
    // The message is already queued; that is what the idempotency key is for.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return;
    throw error;
  }
};
