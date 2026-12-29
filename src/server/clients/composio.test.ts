import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
  const s: { COMPOSIO_API_KEY: string | undefined; constructed: unknown[] } = {
    COMPOSIO_API_KEY: undefined,
    constructed: [],
  };
  return s;
});

vi.mock("~/env", () => ({ env: state }));
vi.mock("@composio/core", () => ({
  Composio: class {
    constructor(options: unknown) {
      state.constructed.push(options);
    }
  },
}));
vi.mock("@composio/vercel", () => ({
  VercelProvider: class {},
}));

const notConfigured =
  "Composio is not configured. Set COMPOSIO_API_KEY to enable tools.";

beforeEach(() => {
  state.COMPOSIO_API_KEY = undefined;
  state.constructed = [];
  vi.resetModules();
});

describe("composioClient", () => {
  it("returns an empty tool set and builds no client when the key is missing", async () => {
    const { composioClient } = await import("~/server/clients/composio");

    const session = await composioClient().create("user-1", {});
    expect(await session.tools()).toEqual({});
    expect(state.constructed).toEqual([]);
  });

  it("reads are empty and writes are no-ops when the key is missing", async () => {
    const { composioClient } = await import("~/server/clients/composio");
    const client = composioClient();

    expect(
      await client.connectedAccounts.list({ userIds: ["user-1"] }),
    ).toEqual({ items: [], totalPages: 0 });
    expect(await client.connectedAccounts.delete("ca_1")).toBeUndefined();
    expect(
      await client.connectedAccounts.update("ca_1", { alias: "work" }),
    ).toBeUndefined();
    expect(
      await client.connectedAccounts.link("user-1", "ac_1", {
        callbackUrl: "https://example.com/settings",
      }),
    ).toEqual({ redirectUrl: null });
    expect(await client.triggers.delete("ti_1")).toBeUndefined();
    expect(await client.triggers.enable("ti_1")).toBeUndefined();
    expect(await client.triggers.disable("ti_1")).toBeUndefined();
    expect(await client.triggers.listTypes({ toolkits: ["github"] })).toEqual({
      items: [],
      totalPages: 0,
    });
    expect(
      await client.customToolkits.delete("CUSTOM_EXAMPLE"),
    ).toBeUndefined();
    expect(state.constructed).toEqual([]);
  });

  it("fails with one clear error where only Composio can answer", async () => {
    const { composioClient } = await import("~/server/clients/composio");
    const client = composioClient();
    const session = await client.create("user-1", {});

    await expect(
      client.tools.execute("SLACKBOT_TEST_AUTH", {
        userId: "user-1",
        arguments: {},
      }),
    ).rejects.toThrow(notConfigured);
    await expect(
      client.triggers.create("user-1", "SLACKBOT_CHANNEL_MESSAGE_RECEIVED", {
        triggerConfig: {},
      }),
    ).rejects.toThrow(notConfigured);
    await expect(
      client.triggers.getType("GITHUB_COMMIT_EVENT"),
    ).rejects.toThrow(notConfigured);
    await expect(
      client.customToolkits.create({
        name: "Example",
        mcpUrl: "https://mcp.example.com",
        authSchemes: [{ mode: "NO_AUTH" }],
        userId: "user-1",
      }),
    ).rejects.toThrow(notConfigured);
    await expect(
      session.authorize("github", { callbackUrl: "https://example.com" }),
    ).rejects.toThrow(notConfigured);
    await expect(
      client.getClient().toolkits.list({ search: "gmail" }),
    ).rejects.toThrow(notConfigured);
    await expect(
      client
        .getClient()
        .toolkits.retrieveMulti({ toolkits: ["gmail"], limit: 1 }),
    ).rejects.toThrow(notConfigured);
    expect(state.constructed).toEqual([]);
  });

  it("rejects a webhook instead of verifying it when the key is missing", async () => {
    const { composioClient } = await import("~/server/clients/composio");

    await expect(
      composioClient().triggers.verifyWebhook({
        id: "webhook-1",
        payload: "{}",
        signature: "signature",
        timestamp: "1700000000",
        secret: "secret",
      }),
    ).rejects.toThrow(notConfigured);
    expect(state.constructed).toEqual([]);
  });

  it("builds and caches a real client with VercelProvider when the key is set", async () => {
    state.COMPOSIO_API_KEY = "test-key";
    const { composioClient } = await import("~/server/clients/composio");

    const first = composioClient();
    const second = composioClient();

    expect(second).toBe(first);
    expect(state.constructed).toHaveLength(1);
    expect(state.constructed[0]).toMatchObject({ apiKey: "test-key" });
    expect(state.constructed[0]).toHaveProperty("provider");
  });
});
