import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Prisma } from "~/generated/prisma/client";
import { RoutineRetryError } from "~/server/routines/errors";
import { log } from "~/server/clients/log";
import { pruneFinishedMessages } from "~/server/queue/prune";
import { createTestDb } from "~/server/testing/test-db";

const fakes = vi.hoisted(() => ({
  runRoutine: vi.fn(),
  runTrigger: vi.fn(),
  tick: vi.fn(),
}));

// The real database and entry modules reach Postgres and Redis; the drain takes them as deps.
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/routines/routines-entry", () => ({
  runFiredRoutine: fakes.runRoutine,
  tickDueRoutines: fakes.tick,
}));
vi.mock("~/server/triggers/triggers-entry", () => ({
  runFiredTrigger: fakes.runTrigger,
}));

const { drainQueue, startBackgroundLoops } =
  await import("~/server/queue/drain");

const testDatabase = await createTestDb();
const { db } = testDatabase;
const deps = {
  db,
  runRoutine: fakes.runRoutine,
  runTrigger: fakes.runTrigger,
  tickDueRoutines: fakes.tick,
  pruneFinishedMessages,
};

const routineMessage = {
  routineId: "routine-1",
  dueAt: "2027-01-01T08:00:00.000Z",
  claimedAt: "2027-01-01T08:07:00.000Z",
};

const triggerMessage = {
  subscriptionId: "subscription-1",
  webhookId: "webhook-1",
  receivedAt: "2027-01-01T08:00:00.000Z",
  event: {
    triggerSlug: "GITHUB_PUSH",
    toolkitSlug: "github",
    payloadText: "{}",
  },
};

beforeEach(async () => {
  await testDatabase.reset();
  fakes.runRoutine.mockReset();
  fakes.runTrigger.mockReset();
  fakes.tick.mockReset();
});

afterEach(() => {
  const loops = globalThis.botstackBackgroundLoops;
  if (loops !== undefined) {
    clearInterval(loops.drainTimer);
    clearInterval(loops.tickTimer);
  }
  globalThis.botstackBackgroundLoops = undefined;
  vi.useRealTimers();
});

afterAll(async () => {
  await testDatabase.close();
});

const enqueue = (
  topic: string,
  payload: Prisma.InputJsonValue,
  idempotencyKey: string,
) => db.queueMessage.create({ data: { topic, payload, idempotencyKey } });

const stored = (idempotencyKey: string) =>
  db.queueMessage.findUniqueOrThrow({ where: { idempotencyKey } });

// The backoff puts nextAttemptAt in the future; make it due again for the next drain.
const makeDue = (idempotencyKey: string) =>
  db.queueMessage.update({
    where: { idempotencyKey },
    data: { nextAttemptAt: new Date(0) },
  });

describe("drainQueue", () => {
  it("runs a queued routine message and marks it done", async () => {
    await enqueue("routine-runs", routineMessage, "routine-1:due");
    fakes.runRoutine.mockResolvedValue("ran");

    await drainQueue(deps);

    expect(fakes.runRoutine).toHaveBeenCalledWith(routineMessage);
    expect(await stored("routine-1:due")).toMatchObject({
      status: "done",
      attempts: 1,
    });
  });

  it("runs a queued trigger message and marks it done", async () => {
    await enqueue("trigger-events", triggerMessage, "webhook-1");
    fakes.runTrigger.mockResolvedValue("ran");

    await drainQueue(deps);

    expect(fakes.runTrigger).toHaveBeenCalledWith(triggerMessage);
    expect(await stored("webhook-1")).toMatchObject({ status: "done" });
  });

  it("keeps a failed message queued until the fifth attempt, then fails it", async () => {
    await enqueue("routine-runs", routineMessage, "routine-1:due");
    fakes.runRoutine.mockRejectedValue(new Error("redis down"));
    const logged = vi.spyOn(log, "error").mockImplementation(() => undefined);

    await drainQueue(deps);
    expect(await stored("routine-1:due")).toMatchObject({
      status: "queued",
      attempts: 1,
    });
    // The backoff keeps it from retrying on the next tick.
    await drainQueue(deps);
    expect(fakes.runRoutine).toHaveBeenCalledTimes(1);

    for (const _ of [2, 3, 4, 5]) {
      await makeDue("routine-1:due");
      await drainQueue(deps);
    }
    expect(await stored("routine-1:due")).toMatchObject({
      status: "failed",
      attempts: 5,
    });
    expect(logged).toHaveBeenCalledTimes(5);
  });

  it("does not count a busy-bot retry as an attempt", async () => {
    await enqueue("routine-runs", routineMessage, "routine-1:due");
    fakes.runRoutine.mockRejectedValueOnce(new RoutineRetryError());
    const logged = vi.spyOn(log, "error").mockImplementation(() => undefined);

    await drainQueue(deps);
    expect(await stored("routine-1:due")).toMatchObject({
      status: "queued",
      attempts: 0,
    });
    expect(logged).not.toHaveBeenCalled();

    fakes.runRoutine.mockResolvedValue("ran");
    await drainQueue(deps);
    expect(await stored("routine-1:due")).toMatchObject({
      status: "done",
      attempts: 1,
    });
  });

  it("acknowledges a malformed payload without running it", async () => {
    await enqueue("routine-runs", { routineId: 1 }, "bad");
    const logged = vi.spyOn(log, "error").mockImplementation(() => undefined);

    await drainQueue(deps);

    expect(fakes.runRoutine).not.toHaveBeenCalled();
    expect(await stored("bad")).toMatchObject({ status: "done" });
    expect(logged).toHaveBeenCalledOnce();
  });

  it("runs no more than one drain at a time", async () => {
    await enqueue("routine-runs", routineMessage, "routine-1:due");
    fakes.runRoutine.mockResolvedValue("ran");

    await Promise.all([drainQueue(deps), drainQueue(deps)]);

    expect(fakes.runRoutine).toHaveBeenCalledOnce();
  });
});

describe("pruneFinishedMessages", () => {
  it("deletes a done row older than the retention period", async () => {
    await enqueue("routine-runs", routineMessage, "old");
    await db.queueMessage.update({
      where: { idempotencyKey: "old" },
      data: {
        status: "done",
        createdAt: new Date(Date.now() - 8 * 86_400_000),
      },
    });

    await pruneFinishedMessages(db);

    await expect(stored("old")).rejects.toThrow();
  });

  it("keeps a fresh done row and a queued row", async () => {
    await enqueue("routine-runs", routineMessage, "fresh");
    await db.queueMessage.update({
      where: { idempotencyKey: "fresh" },
      data: {
        status: "done",
        createdAt: new Date(Date.now() - 6 * 86_400_000),
      },
    });
    await enqueue("routine-runs", routineMessage, "queued");
    await db.queueMessage.update({
      where: { idempotencyKey: "queued" },
      data: { createdAt: new Date(Date.now() - 30 * 86_400_000) },
    });

    await pruneFinishedMessages(db);

    expect(await stored("fresh")).toMatchObject({ status: "done" });
    expect(await stored("queued")).toMatchObject({ status: "queued" });
  });
});

describe("startBackgroundLoops", () => {
  it("drains every 2 s and ticks every 15 min, even when started twice", async () => {
    const findMany = vi.spyOn(db.queueMessage, "findMany");
    fakes.tick.mockResolvedValue("done");
    vi.useFakeTimers();

    startBackgroundLoops(deps);
    startBackgroundLoops(deps);

    // The first drain and tick run immediately after startup.
    await vi.advanceTimersByTimeAsync(2_000);
    expect(findMany).toHaveBeenCalledTimes(3);
    expect(fakes.tick).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(15 * 60 * 1_000 - 2_000);
    expect(findMany).toHaveBeenCalledTimes(453);
    expect(fakes.tick).toHaveBeenCalledTimes(2);
  });
});
