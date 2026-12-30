import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const defaultModel = "anthropic/claude-opus-5.5";
const modelEndpointMessage =
  "Model calls need either AI_GATEWAY_API_KEY, for example the key from your Vercel AI Gateway, or AI_BASE_URL for an OpenAI-compatible endpoint (AI_API_KEY only if that endpoint needs one)";

const serverSchema = {
  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error:
      "DATABASE_URL must be a Postgres URL, for example postgres://user:password@localhost:5432/botstack",
  }),
  REDIS_URL: z.url({
    protocol: /^rediss?$/,
    error:
      "REDIS_URL must be a redis:// or rediss:// URL (Upstash: use the TCP URL, not the REST https:// URL), for example rediss://default:password@host:6379",
  }),
  BETTER_AUTH_SECRET: z
    .string({
      error:
        "BETTER_AUTH_SECRET is required, for example the output of `openssl rand -base64 32`",
    })
    .min(32, {
      error:
        "BETTER_AUTH_SECRET must be at least 32 characters, for example the output of `openssl rand -base64 32`",
    }),
  BETTER_AUTH_URL: z.url({
    error:
      "BETTER_AUTH_URL must be the app's public URL, for example http://localhost:3000",
  }),
  COMPOSIO_API_KEY: z.string().min(1).optional(),
  N8N_MCP_URL: z
    .url({
      error:
        "N8N_MCP_URL must be the URL of an n8n MCP Server Trigger, for example http://n8n:5678/mcp/botstack",
    })
    .optional(),
  N8N_MCP_AUTH_HEADER: z
    .string()
    .regex(/^[^:\s]+:[ \t]*[^\s][^\r\n]*$/, {
      error:
        'N8N_MCP_AUTH_HEADER must be a header and value as "Name: value", for example "x-n8n-auth: secret"',
    })
    .optional(),
  // One of this key or an OpenAI-compatible endpoint, checked in createFinalSchema.
  AI_GATEWAY_API_KEY: z
    .string()
    .min(1, { error: modelEndpointMessage })
    .optional(),
  AI_BASE_URL: z
    .url({
      error:
        "AI_BASE_URL must be the base URL of an OpenAI-compatible endpoint, for example https://api.openai.com/v1",
    })
    .optional(),
  AI_API_KEY: z.string().min(1).optional(), // Local servers (Ollama) run without it.
  BOTSTACK_DEFAULT_MODEL: z
    .string()
    // A plain model name fits an OpenAI-compatible endpoint; AI Gateway needs the provider prefix.
    .regex(/^([a-z0-9-]+\/)?[a-z0-9.-]+$/, {
      error: `BOTSTACK_DEFAULT_MODEL must be a model id, with a provider prefix for AI Gateway, for example ${defaultModel}`,
    })
    .default(defaultModel),
  PHOTON_PROJECT_ID: z.string().min(1).optional(),
  PHOTON_API_KEY: z.string().min(1).optional(),
  PHOTON_WEBHOOK_SECRET: z.string().min(1).optional(),
  COMPOSIO_WEBHOOK_SECRET: z.string().min(1).optional(),
  PORT: z.coerce
    .number({ error: "PORT must be a port number, for example 3000" })
    .int({ error: "PORT must be a port number, for example 3000" })
    .default(3000),
};

// Read in the browser too: the tRPC client logs every call in development.
const sharedSchema = {
  NODE_ENV: z
    .enum(["development", "test", "production"], {
      error: "NODE_ENV must be development, test or production",
    })
    .default("development"),
};

/** @typedef {{ [Key in keyof typeof serverSchema | keyof typeof sharedSchema]?: string | undefined }} RuntimeEnv */

/**
 * @param {RuntimeEnv} runtimeEnv
 * @param {{ skipValidation?: boolean, nextPhase?: string, isServer?: boolean }} [options]
 */
export function createBotstackEnv(runtimeEnv, options = {}) {
  const { skipValidation = false, nextPhase, isServer } = options;
  // CI may skip validation for lint and tests, but a build that skips it would deploy unchecked.
  if (skipValidation && nextPhase === "phase-production-build") {
    throw new Error(
      "SKIP_ENV_VALIDATION is set during next build. Unset it, so a deployed app never runs without validated environment variables.",
    );
  }
  return createEnv({
    server: serverSchema,
    shared: sharedSchema,
    client: {},
    runtimeEnv: {
      DATABASE_URL: runtimeEnv.DATABASE_URL,
      REDIS_URL: runtimeEnv.REDIS_URL,
      BETTER_AUTH_SECRET: runtimeEnv.BETTER_AUTH_SECRET,
      BETTER_AUTH_URL: runtimeEnv.BETTER_AUTH_URL,
      COMPOSIO_API_KEY: runtimeEnv.COMPOSIO_API_KEY,
      N8N_MCP_URL: runtimeEnv.N8N_MCP_URL,
      N8N_MCP_AUTH_HEADER: runtimeEnv.N8N_MCP_AUTH_HEADER,
      AI_GATEWAY_API_KEY: runtimeEnv.AI_GATEWAY_API_KEY,
      AI_BASE_URL: runtimeEnv.AI_BASE_URL,
      AI_API_KEY: runtimeEnv.AI_API_KEY,
      BOTSTACK_DEFAULT_MODEL: runtimeEnv.BOTSTACK_DEFAULT_MODEL,
      PHOTON_PROJECT_ID: runtimeEnv.PHOTON_PROJECT_ID,
      PHOTON_API_KEY: runtimeEnv.PHOTON_API_KEY,
      PHOTON_WEBHOOK_SECRET: runtimeEnv.PHOTON_WEBHOOK_SECRET,
      COMPOSIO_WEBHOOK_SECRET: runtimeEnv.COMPOSIO_WEBHOOK_SECRET,
      PORT: runtimeEnv.PORT,
      NODE_ENV: runtimeEnv.NODE_ENV,
    },
    skipValidation,
    isServer,
    // In the browser `shape` holds only shared variables, so the model endpoint check would always fail there.
    createFinalSchema: (shape) =>
      z
        .object(shape)
        .refine(
          (values) =>
            !("AI_GATEWAY_API_KEY" in shape) ||
            Boolean(values.AI_GATEWAY_API_KEY) ||
            Boolean(values.AI_BASE_URL),
          { error: modelEndpointMessage, path: ["AI_GATEWAY_API_KEY"] },
        ),
    emptyStringAsUndefined: true,
    onValidationError: (issues) => {
      const problems = issues.map((issue) => issue.message).join("\n");
      throw new Error(`Invalid environment variables:\n${problems}`);
    },
  });
}

// Next inlines only literal process.env.X reads, so the keys are spelled out.
export const env = createBotstackEnv(
  {
    DATABASE_URL: process.env.DATABASE_URL,
    REDIS_URL: process.env.REDIS_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    COMPOSIO_API_KEY: process.env.COMPOSIO_API_KEY,
    N8N_MCP_URL: process.env.N8N_MCP_URL,
    N8N_MCP_AUTH_HEADER: process.env.N8N_MCP_AUTH_HEADER,
    AI_GATEWAY_API_KEY: process.env.AI_GATEWAY_API_KEY,
    AI_BASE_URL: process.env.AI_BASE_URL,
    AI_API_KEY: process.env.AI_API_KEY,
    BOTSTACK_DEFAULT_MODEL: process.env.BOTSTACK_DEFAULT_MODEL,
    PHOTON_PROJECT_ID: process.env.PHOTON_PROJECT_ID,
    PHOTON_API_KEY: process.env.PHOTON_API_KEY,
    PHOTON_WEBHOOK_SECRET: process.env.PHOTON_WEBHOOK_SECRET,
    COMPOSIO_WEBHOOK_SECRET: process.env.COMPOSIO_WEBHOOK_SECRET,
    PORT: process.env.PORT,
    NODE_ENV: process.env.NODE_ENV,
  },
  {
    skipValidation: Boolean(process.env.SKIP_ENV_VALIDATION),
    nextPhase: process.env.NEXT_PHASE,
  },
);
