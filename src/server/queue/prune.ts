import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";

// Finished queue messages are kept this long for debugging, then deleted on the routine tick.
const queueMessageRetentionMilliseconds = 7 * 24 * 60 * 60 * 1_000;
const pruneBatchSize = 1_000;

/** Deletes one bounded batch per tick, so the table stops growing on a Pi. */
export const pruneFinishedMessages = async (db: PrismaClient) => {
  const cutoff = new Date(Date.now() - queueMessageRetentionMilliseconds);
  const finished = await db.queueMessage.findMany({
    where: { status: { in: ["done", "failed"] }, createdAt: { lt: cutoff } },
    select: { id: true },
    take: pruneBatchSize,
  });
  await db.queueMessage.deleteMany({
    where: { id: { in: finished.map((row) => row.id) } },
  });
};
