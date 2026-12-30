import "server-only";
import { log } from "~/server/clients/log";
import { db } from "~/server/db";

/** Runs SELECT 1; returns false when Postgres is unreachable. */
export const pingDatabase = async (): Promise<boolean> => {
  try {
    await db.$queryRaw`SELECT 1`;
    return true;
  } catch (error) {
    log.error("Health check failed", {
      errorName: error instanceof Error ? error.name : "NonErrorFailure",
    });
    return false;
  }
};
