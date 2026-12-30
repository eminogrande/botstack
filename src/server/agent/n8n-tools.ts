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

const cache: {
  tools?: ToolSet;
  expiresAt: number;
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
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: authHeaders() },
    }),
  );
  return client;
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
  const { tools } = await client.listTools();
  return Object.fromEntries(
    tools.map((mcpTool) => [
      mcpTool.name,
      tool({
        description: mcpTool.description ?? mcpTool.name,
        inputSchema: jsonSchema(mcpTool.inputSchema),
        execute: async (input) =>
          // The SDK types callTool's result loosely; parsing narrows it to the current shape.
          textOf(
            CallToolResultSchema.parse(
              await client.callTool({ name: mcpTool.name, arguments: input }),
            ),
          ),
      }),
    ]),
  );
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
  try {
    // ponytail: the client stays open for the cached tools; a session that dies costs one cache period without n8n tools.
    const client = await connect(url);
    const tools = await listN8nTools(client);
    cache.tools = tools;
    cache.expiresAt = Date.now() + CACHE_MS;
    return tools;
  } catch (error) {
    log.error("The n8n MCP server is unreachable, so bots have no n8n tools", {
      errorName: error instanceof Error ? error.name : "NonErrorFailure",
    });
    cache.tools = {};
    cache.expiresAt = Date.now() + CACHE_MS;
    return {};
  }
};
