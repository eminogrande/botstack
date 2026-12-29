import { describe, expect, it, vi } from "vitest";
import { listCatalog } from "~/server/composio/list-catalog";
import { lookupToolkits } from "~/server/composio/toolkit-lookup";

const state = vi.hoisted(() => {
  const s: { COMPOSIO_API_KEY: string | undefined } = {
    COMPOSIO_API_KEY: undefined,
  };
  return s;
});

vi.mock("~/env", () => ({ env: state }));

describe("the app catalog without a Composio key", () => {
  it("lists no apps, so the connections page has nothing to show", async () => {
    await expect(listCatalog({})).resolves.toEqual({ items: [] });
  });

  it("knows no toolkits, so app names fall back to the slug", async () => {
    await expect(lookupToolkits(["gmail"])).resolves.toEqual(new Map());
  });
});
