import "server-only";
import { enqueue } from "~/server/queue/enqueue";
import type { RoutineFiredMessage } from "~/server/routines/routine-fired.schema";

const routineRunsTopic = "routine-runs";

export const sendRoutineFired = async (
  message: RoutineFiredMessage,
): Promise<void> => {
  await enqueue(
    routineRunsTopic,
    message,
    `${message.routineId}:${message.dueAt}`,
  );
};
