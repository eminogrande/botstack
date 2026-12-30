import "server-only";
import type { BetterMemory } from "@bettermemory/core";
import type { LanguageModel, ToolSet } from "ai";
import type { PrismaClient } from "~/generated/prisma/client";
import { db } from "~/server/db";
import { composioClient } from "~/server/clients/composio";
import {
  acquireBotLock,
  enforceRateLimit,
  type RateLimitPolicy,
} from "~/server/clients/rate-limit";
import { composioSessionConfig } from "~/server/composio/session-config";
import { composioUserId } from "~/server/identity";
import { createMemory } from "~/server/memory/memory";
import { resolveModel } from "~/server/agent/model";
import { n8nTools } from "~/server/agent/n8n-tools";

/** Everything a turn talks to, so tests can swap in fakes. */
export type AgentDeps = {
  db: PrismaClient;
  model: LanguageModel;
  composioTools: (ownerId: string) => Promise<ToolSet>;
  n8nTools: () => Promise<ToolSet>;
  memory: BetterMemory;
  enforceRateLimit: (policy: RateLimitPolicy, ownerId: string) => Promise<void>;
  acquireBotLock: (bot: {
    id: string;
    name: string;
  }) => Promise<{ release: () => Promise<void> }>;
};

const cache: { deps?: Promise<AgentDeps> } = {};

const buildDefaultAgentDeps = async (): Promise<AgentDeps> => {
  const composio = composioClient();
  return {
    db,
    model: resolveModel(),
    composioTools: async (ownerId) => {
      const session = await composio.create(
        composioUserId(ownerId),
        composioSessionConfig(),
      );
      return session.tools();
    },
    n8nTools,
    memory: await createMemory(db),
    enforceRateLimit,
    acquireBotLock,
  };
};

/** The real model, Composio, n8n, Better Memory on Postgres and Redis limits; built once. */
export const defaultAgentDeps = () => {
  cache.deps ??= buildDefaultAgentDeps().catch((error: unknown) => {
    cache.deps = undefined;
    throw error;
  });
  return cache.deps;
};
