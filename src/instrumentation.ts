/**
 * Next calls `register` once per server start. Only the Node server has the database and
 * Redis the background loops need, so the edge runtime skips them.
 */
export const register = async (): Promise<void> => {
  // oxlint-disable-next-line botstack/no-process-env -- Next sets NEXT_RUNTIME, not the app's env schema.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startBackgroundLoops } = await import("~/server/queue/drain");
  startBackgroundLoops();
};
