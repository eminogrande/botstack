import "server-only";
import {
  ComposioNotConfiguredError,
  ComposioUnavailableError,
} from "~/server/composio/errors";
import { log } from "~/server/clients/log";
import { env } from "~/env";
import { BotstackError } from "~/server/errors";

/**
 * Runs one Composio call; any failure becomes `ComposioUnavailableError`, logged by operation name only.
 * Without a Composio key there is nothing to reach, so the failure says the app is not configured.
 */
export const composioCall = async <Result>(
  operation: string,
  call: () => Promise<Result>,
): Promise<Result> => {
  try {
    return await call();
  } catch (error) {
    if (error instanceof BotstackError) throw error;
    if (!env.COMPOSIO_API_KEY) throw new ComposioNotConfiguredError();
    log.warn("Composio call failed", {
      operation,
      errorName: error instanceof Error ? error.name : "unknown",
    });
    throw new ComposioUnavailableError();
  }
};
