import { describe, expect, it, vi } from "vitest";

import { appToolsNotConfigured } from "~/server/apps/app-tools-setup";

const state = vi.hoisted(() => {
  const s: {
    COMPOSIO_API_KEY: string | undefined;
    N8N_MCP_URL: string | undefined;
  } = { COMPOSIO_API_KEY: undefined, N8N_MCP_URL: undefined };
  return s;
});

vi.mock("~/env", () => ({ env: state }));

describe("app tools setup", () => {
  it("is not configured when both Composio and n8n are unset", () => {
    state.COMPOSIO_API_KEY = undefined;
    state.N8N_MCP_URL = undefined;
    expect(appToolsNotConfigured()).toBe(true);
  });

  it("is configured with only a Composio key", () => {
    state.COMPOSIO_API_KEY = "key";
    state.N8N_MCP_URL = undefined;
    expect(appToolsNotConfigured()).toBe(false);
  });

  it("is configured with only an n8n MCP URL", () => {
    state.COMPOSIO_API_KEY = undefined;
    state.N8N_MCP_URL = "http://n8n:5678/mcp/botstack";
    expect(appToolsNotConfigured()).toBe(false);
  });
});
