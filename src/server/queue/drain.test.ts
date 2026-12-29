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
import { log } from "~/server/clients/log";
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

const drainTimes = async (times: number) => {
  for (const _ of Array.from({ length: times })) await drainQueue(deps);
};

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

    await drainTimes(4);
    expect(await stored("routine-1:due")).toMatchObject({
      status: "failed",
      attempts: 5,
    });
    expect(logged).toHaveBeenCalledTimes(5);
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

describe("startBackgroundLoops", () => {
  it("drains every 2 s and ticks every 15 min, even when started twice", async () => {
    const findMany = vi.spyOn(db.queueMessage, "findMany");
    fakes.tick.mockResolvedValue("done");
    vi.useFakeTimers();

    startBackgroundLoops(deps);
    startBackgroundLoops(deps);

    await vi.advanceTimersByTimeAsync(2_000);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(fakes.tick).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(15 * 60 * 1_000 - 2_000);
    expect(findMany).toHaveBeenCalledTimes(450);
    expect(fakes.tick).toHaveBeenCalledOnce();
  });
});
