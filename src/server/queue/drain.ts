import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { log } from "~/server/clients/log";
import { db } from "~/server/db";
import { pruneFinishedMessages } from "~/server/queue/prune";
import type { RoutineFiredMessage } from "~/server/routines/routine-fired.schema";
import { routineFiredMessage } from "~/server/routines/routine-fired.schema";
import { RoutineRetryError } from "~/server/routines/errors";
import {
  runFiredRoutine,
  tickDueRoutines,
} from "~/server/routines/routines-entry";
import type { TriggerFiredMessage } from "~/server/triggers/trigger-fired.schema";
import { triggerFiredMessage } from "~/server/triggers/trigger-fired.schema";
import { TriggerRetryError } from "~/server/triggers/errors";
import { runFiredTrigger } from "~/server/triggers/triggers-entry";

const drainIntervalMilliseconds = 2_000;
// Routines run every 15 minutes at most, so a tick this often misses nothing.
const tickIntervalMilliseconds = 15 * 60 * 1_000;
const drainBatchSize = 10;
const maxAttempts = 5;
// 10 s, 20 s, 40 s, 80 s: a Redis or database blip is waited out instead of burning every attempt.
const firstRetryDelayMilliseconds = 10_000;

const retryDelay = (attempts: number) =>
  firstRetryDelayMilliseconds * 2 ** (attempts - 1);

type QueueDrainDeps = {
  db: PrismaClient;
  runRoutine: (message: RoutineFiredMessage) => Promise<unknown>;
  runTrigger: (message: TriggerFiredMessage) => Promise<unknown>;
};

type BackgroundLoopDeps = QueueDrainDeps & {
  tickDueRoutines: () => Promise<unknown>;
  pruneFinishedMessages: (db: PrismaClient) => Promise<unknown>;
};

type QueuedMessage = {
  id: string;
  topic: string;
  payload: unknown;
  attempts: number;
};

const describe = (error: unknown) =>
  error instanceof Error ? error.message : "unknown";

/** A busy bot throws these: the handler's own 10-minute window decides when to stop retrying. */
const isBusyRetry = (error: unknown) =>
  error instanceof RoutineRetryError || error instanceof TriggerRetryError;

/** `ignored` marks a message no retry can handle: its topic is unknown or its payload never parses. */
const runMessage = async (
  deps: QueueDrainDeps,
  message: QueuedMessage,
): Promise<"handled" | "ignored"> => {
  if (message.topic === "routine-runs") {
    const parsed = routineFiredMessage.safeParse(message.payload);
    if (!parsed.success) return "ignored";
    await deps.runRoutine(parsed.data);
    return "handled";
  }
  if (message.topic === "trigger-events") {
    const parsed = triggerFiredMessage.safeParse(message.payload);
    if (!parsed.success) return "ignored";
    await deps.runTrigger(parsed.data);
    return "handled";
  }
  return "ignored";
};

declare global {
  // Next dev reloads modules; neither the timers nor a drain may start twice.
  var botstackBackgroundLoops:
    { drainTimer: NodeJS.Timeout; tickTimer: NodeJS.Timeout } | undefined;
  var botstackDrainingQueue: boolean | undefined;
}

/**
 * Claims and runs one batch. The claim bumps `attempts` behind a `status = 'queued'`
 * and `attempts = <seen>` check, so a concurrent drainer skips the row. Failures stay
 * queued until the fifth attempt with backoff; a busy-bot retry costs no attempt.
 */
export const drainQueue = async (deps: QueueDrainDeps): Promise<void> => {
  if (globalThis.botstackDrainingQueue === true) return;
  globalThis.botstackDrainingQueue = true;
  try {
    const queue = deps.db.queueMessage;
    const messages = await queue.findMany({
      where: {
        status: "queued",
        OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: new Date() } }],
      },
      orderBy: { createdAt: "asc" },
      take: drainBatchSize,
    });
    for (const message of messages) {
      const attempts = message.attempts + 1;
      const claim = await queue.updateMany({
        where: { id: message.id, status: "queued", attempts: message.attempts },
        data: { attempts },
      });
      // Another drainer claimed it first.
      if (claim.count === 0) continue;
      try {
        const outcome = await runMessage(deps, message);
        if (outcome === "ignored")
          log.error(
            "Queue message ignored: unknown topic or malformed payload",
            { queueMessageId: message.id, topic: message.topic },
          );
        await queue.updateMany({
          where: { id: message.id },
          data: { status: "done" },
        });
      } catch (error) {
        if (isBusyRetry(error)) {
          // Retry on the next drain tick, without counting an attempt.
          await queue.updateMany({
            where: { id: message.id },
            data: { attempts: message.attempts, nextAttemptAt: new Date() },
          });
          continue;
        }
        log.error("Queue message failed", {
          queueMessageId: message.id,
          topic: message.topic,
          attempts,
          reason: describe(error),
        });
        if (attempts >= maxAttempts)
          await queue.updateMany({
            where: { id: message.id },
            data: { status: "failed" },
          });
        else
          await queue.updateMany({
            where: { id: message.id },
            data: {
              nextAttemptAt: new Date(Date.now() + retryDelay(attempts)),
            },
          });
      }
    }
  } finally {
    globalThis.botstackDrainingQueue = false;
  }
};

const drainOnce = (deps: QueueDrainDeps) =>
  drainQueue(deps).catch((error: unknown) => {
    log.error("Queue drain failed", { reason: describe(error) });
  });

const tickOnce = (deps: BackgroundLoopDeps) =>
  Promise.all([
    deps.tickDueRoutines().catch((error: unknown) => {
      log.error("Routine tick failed", { reason: describe(error) });
    }),
    deps.pruneFinishedMessages(deps.db).catch((error: unknown) => {
      log.error("Queue prune failed", { reason: describe(error) });
    }),
  ]);

/** Starts the in-process background work: queue drain every 2 s, routine tick every 15 min. */
export const startBackgroundLoops = (
  deps: BackgroundLoopDeps = {
    db,
    runRoutine: runFiredRoutine,
    runTrigger: runFiredTrigger,
    tickDueRoutines,
    pruneFinishedMessages,
  },
): void => {
  if (globalThis.botstackBackgroundLoops !== undefined) return;
  globalThis.botstackBackgroundLoops = {
    drainTimer: setInterval(
      () => void drainOnce(deps),
      drainIntervalMilliseconds,
    ),
    tickTimer: setInterval(() => void tickOnce(deps), tickIntervalMilliseconds),
  };
  // Catch up immediately instead of waiting for the first interval after a restart.
  void drainOnce(deps);
  void tickOnce(deps);
  log.info("background loops started", {
    drainIntervalMilliseconds,
    tickIntervalMilliseconds,
  });
};
