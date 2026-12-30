import type { ToolExecutionOptions, ToolSet } from "ai";
import { beforeEach, describe, expect, it, vi } from "vitest";

type McpTool = {
  name: string;
  description?: string;
  inputSchema: { type: "object"; properties?: Record<string, unknown> };
};
type CallToolResult = {
  content: { type: string; text?: string }[];
  isError?: boolean;
};
// A method signature, so the ToolSet's `never` input accepts the plain objects a model would send.
type Runnable = {
  execute?(
    input: object,
    options: ToolExecutionOptions<unknown>,
  ): PromiseLike<unknown>;
};

const call = (tools: ToolSet, input: object) => {
  const runnable: Runnable | undefined = tools.gmail_send;
  return runnable?.execute?.(input, {
    toolCallId: "call-1",
    messages: [],
    context: {},
  });
};

const mcp = vi.hoisted(() => {
  const env: { N8N_MCP_URL?: string; N8N_MCP_AUTH_HEADER?: string } = {};
  const connect = vi.fn(async () => undefined);
  const close = vi.fn(async () => undefined);
  const listTools = vi.fn(
    async (
      _params?: unknown,
      _options?: { timeout?: number },
    ): Promise<{ tools: McpTool[] }> => ({ tools: [] }),
  );
  const callTool = vi.fn(
    async (
      _params: { name: string; arguments?: Record<string, unknown> },
      _schema?: unknown,
      _options?: { timeout?: number; signal?: AbortSignal },
    ): Promise<CallToolResult> => ({ content: [] }),
  );
  class FakeClient {
    connect = connect;
    listTools = listTools;
    callTool = callTool;
    close = close;
  }
  const transports: { url: URL; headers?: Record<string, string> }[] = [];
  class FakeTransport {
    headers?: Record<string, string>;
    constructor(
      readonly url: URL,
      options?: { requestInit?: { headers?: Record<string, string> } },
    ) {
      this.headers = options?.requestInit?.headers;
      transports.push(this);
    }
  }
  const logs = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  return {
    env,
    connect,
    close,
    listTools,
    callTool,
    FakeClient,
    FakeTransport,
    transports,
    logs,
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@modelcontextprotocol/sdk/client/index.js", () => ({
  Client: mcp.FakeClient,
}));
vi.mock("@modelcontextprotocol/sdk/client/streamableHttp.js", () => ({
  StreamableHTTPClientTransport: mcp.FakeTransport,
}));
vi.mock("~/env", () => ({ env: mcp.env }));
// A mock, not a spy: resetModules gives the module under test a fresh copy of the real log.
vi.mock("~/server/clients/log", () => ({ log: mcp.logs }));

/** A fresh copy of the module, so each test starts with an empty cache. */
const loadN8nTools = async () => {
  vi.resetModules();
  return (await import("./n8n-tools")).n8nTools;
};

const gmail: McpTool = {
  name: "gmail_send",
  description: "Send an email",
  inputSchema: { type: "object", properties: { to: { type: "string" } } },
};

describe("n8nTools", () => {
  beforeEach(() => {
    mcp.env.N8N_MCP_URL = undefined;
    mcp.env.N8N_MCP_AUTH_HEADER = undefined;
    mcp.connect.mockResolvedValue(undefined);
    mcp.close.mockReset();
    mcp.listTools.mockResolvedValue({ tools: [] });
    mcp.callTool.mockResolvedValue({ content: [] });
    mcp.logs.info.mockReset();
    mcp.logs.error.mockReset();
  });

  it("is empty and never connects without N8N_MCP_URL, logging once", async () => {
    const n8nTools = await loadN8nTools();
    expect(await n8nTools()).toEqual({});
    expect(await n8nTools()).toEqual({});
    expect(mcp.connect).not.toHaveBeenCalled();
    expect(mcp.logs.info).toHaveBeenCalledTimes(1);
  });

  it("lists the server's tools once a minute and forwards a call", async () => {
    mcp.env.N8N_MCP_URL = "http://n8n:5678/mcp/botstack";
    mcp.env.N8N_MCP_AUTH_HEADER = "x-n8n-auth: secret";
    mcp.listTools.mockResolvedValue({ tools: [gmail] });
    mcp.callTool.mockResolvedValue({
      content: [{ type: "text", text: "sent" }],
    });
    const n8nTools = await loadN8nTools();
    const tools = await n8nTools();
    expect(Object.keys(tools)).toEqual(["gmail_send"]);
    expect(tools.gmail_send?.description).toBe("Send an email");
    expect(mcp.transports[0]?.url.href).toBe("http://n8n:5678/mcp/botstack");
    expect(mcp.transports[0]?.headers).toEqual({ "x-n8n-auth": "secret" });

    expect(await call(tools, { to: "riley@example.com" })).toBe("sent");
    expect(mcp.callTool.mock.calls[0]?.[0]).toEqual({
      name: "gmail_send",
      arguments: { to: "riley@example.com" },
    });
    expect(mcp.callTool.mock.calls[0]?.[2]).toMatchObject({
      timeout: 30_000,
    });
    expect(await n8nTools()).toBe(tools);
    expect(mcp.listTools).toHaveBeenCalledTimes(1);
    expect(mcp.listTools.mock.calls[0]?.[1]).toEqual({ timeout: 5_000 });
  });

  it("returns a short error string when n8n reports a failed call", async () => {
    mcp.env.N8N_MCP_URL = "http://n8n:5678/mcp/botstack";
    mcp.listTools.mockResolvedValue({ tools: [gmail] });
    mcp.callTool.mockResolvedValue({
      content: [{ type: "text", text: "No account connected" }],
      isError: true,
    });
    const n8nTools = await loadN8nTools();
    const tools = await n8nTools();
    expect(await call(tools, {})).toBe("n8n tool failed: No account connected");
  });

  it("is empty and logs the error when the server is unreachable", async () => {
    mcp.env.N8N_MCP_URL = "http://n8n:5678/mcp/botstack";
    mcp.connect.mockRejectedValue(new Error("ECONNREFUSED"));
    const n8nTools = await loadN8nTools();
    expect(await n8nTools()).toEqual({});
    // The failure is cached too, so a turn does not wait on a dead server again within a minute.
    expect(await n8nTools()).toEqual({});
    expect(mcp.connect).toHaveBeenCalledTimes(1);
    expect(mcp.logs.error).toHaveBeenCalledTimes(1);
    expect(mcp.logs.error).toHaveBeenCalledWith(
      "The n8n MCP server is unreachable, so bots have no n8n tools",
      expect.objectContaining({ errorName: "Error" }),
    );
  });

  it("opens one session for concurrent turns on a cold cache", async () => {
    mcp.env.N8N_MCP_URL = "http://n8n:5678/mcp/botstack";
    const n8nTools = await loadN8nTools();
    await Promise.all([n8nTools(), n8nTools(), n8nTools()]);
    expect(mcp.connect).toHaveBeenCalledTimes(1);
  });

  it("refreshes after the cache expires and closes the old session", async () => {
    mcp.env.N8N_MCP_URL = "http://n8n:5678/mcp/botstack";
    const n8nTools = await loadN8nTools();
    await n8nTools();
    const now = Date.now();
    const spy = vi.spyOn(Date, "now").mockReturnValue(now + 61_000);
    await n8nTools();
    spy.mockRestore();
    expect(mcp.connect).toHaveBeenCalledTimes(2);
    expect(mcp.close).toHaveBeenCalledTimes(1);
  });
});
