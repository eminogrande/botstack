import "server-only";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const message =
  "COMPOSIO_SLACK_AUTH_CONFIG_ID is required, for example ac_example (the Composio auth config for Slack)";

/** @public Read by the module manifest test, which checks it against module.json. */
export const envSchema = {
  // Optional: the app must boot without Slack. The channel itself asks for the value.
  COMPOSIO_SLACK_AUTH_CONFIG_ID: z
    .string({ error: message })
    .min(1, { error: message })
    .optional(),
};

export const env = createEnv({
  server: envSchema,
  runtimeEnv: {
    COMPOSIO_SLACK_AUTH_CONFIG_ID: process.env.COMPOSIO_SLACK_AUTH_CONFIG_ID,
  },
  skipValidation: Boolean(process.env.SKIP_ENV_VALIDATION),
  emptyStringAsUndefined: true,
});
