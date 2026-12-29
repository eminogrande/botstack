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
