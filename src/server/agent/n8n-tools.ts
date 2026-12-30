import "server-only";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  CallToolResultSchema,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { jsonSchema, tool, type ToolSet } from "ai";
import { log } from "~/server/clients/log";
import { env } from "~/env";

const CACHE_MS = 60_000;
const SETUP_TIMEOUT_MS = 5_000;
const TOOL_CALL_TIMEOUT_MS = 30_000;

const cache: {
  client?: Client;
  tools?: ToolSet;
  expiresAt: number;
  pending?: Promise<ToolSet>;
  notConfiguredLogged?: boolean;
} = { expiresAt: 0 };

/** `Name: value`, as written in N8N_MCP_AUTH_HEADER; nothing when the variable is unset. */
const authHeaders = (): Record<string, string> => {
  const header = env.N8N_MCP_AUTH_HEADER;
  if (!header) return {};
  const separator = header.indexOf(":");
  return {
    [header.slice(0, separator)]: header.slice(separator + 1).trim(),
  };
};

const connect = async (url: string): Promise<Client> => {
  const client = new Client({ name: "botstack", version: "0.1.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), {
        requestInit: { headers: authHeaders() },
      }),
      { timeout: SETUP_TIMEOUT_MS },
    );
    return client;
  } catch (error) {
    void client.close().catch(() => undefined);
    throw error;
  }
};

/** The text blocks joined. n8n reports a failed call with `isError` instead of throwing. */
const textOf = (result: CallToolResult): string => {
  const text = result.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n");
  return result.isError ? `n8n tool failed: ${text}` : text;
};

/** Every tool the n8n MCP server lists, as AI SDK tools that call back into n8n. */
const listN8nTools = async (client: Client): Promise<ToolSet> => {
  const { tools } = await client.listTools(undefined, {
    timeout: SETUP_TIMEOUT_MS,
  });
  return Object.fromEntries(
    tools.map((mcpTool) => [
      mcpTool.name,
      tool({
        description: mcpTool.description ?? mcpTool.name,
        inputSchema: jsonSchema(mcpTool.inputSchema),
        execute: async (input, options) =>
          // Parsing narrows the SDK's compatibility union to the current result shape.
          textOf(
            CallToolResultSchema.parse(
              await client.callTool(
                { name: mcpTool.name, arguments: input },
                CallToolResultSchema,
                { timeout: TOOL_CALL_TIMEOUT_MS, signal: options.abortSignal },
              ),
            ),
          ),
      }),
    ]),
  );
};

const refresh = async (url: string): Promise<ToolSet> => {
  const client = await connect(url);
  try {
    const tools = await listN8nTools(client);
    const previous = cache.client;
    cache.client = client;
    cache.tools = tools;
    cache.expiresAt = Date.now() + CACHE_MS;
    if (previous !== undefined) void previous.close().catch(() => undefined);
    return tools;
  } catch (error) {
    void client.close().catch(() => undefined);
    throw error;
  }
};

/**
 * The n8n tools for a turn: none when N8N_MCP_URL is unset or the server is unreachable, so a
 * missing n8n never breaks a chat turn. Listed at most once a minute per process.
 */
export const n8nTools = async (): Promise<ToolSet> => {
  const url = env.N8N_MCP_URL;
  if (!url) {
    if (!cache.notConfiguredLogged) {
      cache.notConfiguredLogged = true;
      log.info("N8N_MCP_URL is not set, so bots have no n8n tools");
    }
    return {};
  }
  if (cache.expiresAt > Date.now()) return cache.tools ?? {};
  cache.pending ??= refresh(url)
    .catch((error: unknown) => {
      log.error(
        "The n8n MCP server is unreachable, so bots have no n8n tools",
        {
          errorName: error instanceof Error ? error.name : "NonErrorFailure",
          errorMessage: error instanceof Error ? error.message : undefined,
        },
      );
      if (cache.client !== undefined) {
        void cache.client.close().catch(() => undefined);
        cache.client = undefined;
      }
      cache.tools = {};
      cache.expiresAt = Date.now() + CACHE_MS;
      return {};
    })
    .finally(() => {
      cache.pending = undefined;
    });
  return cache.pending;
};
