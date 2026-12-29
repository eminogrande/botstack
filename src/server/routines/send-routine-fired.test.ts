import { describe, expect, it, vi } from "vitest";
import { sendRoutineFired } from "~/server/routines/send-routine-fired";

const fakes = vi.hoisted(() => ({ enqueue: vi.fn() }));
vi.mock("~/server/queue/enqueue", () => ({ enqueue: fakes.enqueue }));

describe("sendRoutineFired", () => {
  it("queues on the routine-runs topic with an idempotency key", async () => {
    const message = {
      routineId: "routine-1",
      dueAt: "2027-01-01T08:00:00.000Z",
      claimedAt: "2027-01-01T08:07:00.000Z",
    };
    await sendRoutineFired(message);
    expect(fakes.enqueue).toHaveBeenCalledWith(
      "routine-runs",
      message,
      "routine-1:2027-01-01T08:00:00.000Z",
    );
  });
});
