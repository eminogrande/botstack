import { tool } from "ai";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { buildTools } from "~/server/agent/build-tools";
import { log } from "~/server/clients/log";

const noop = tool({
  description: "Does nothing",
  inputSchema: z.object({}),
  execute: async () => "ok",
});

describe("buildTools", () => {
  it("refuses two tools with the same name, naming both sources", () => {
    expect(() =>
      buildTools({
        composio: { memory: noop },
        n8n: {},
        memory: { memory: noop },
        bot: {},
      }),
    ).toThrow('tool "memory" comes from both composio and memory');
  });

  it("keeps the other source's tool over the n8n one with the same name, logging once", () => {
    const warn = vi.spyOn(log, "warn").mockImplementation(() => undefined);
    const fromN8n = tool({
      description: "From n8n",
      inputSchema: z.object({}),
      execute: async () => "n8n",
    });
    const sources = {
      composio: { memory: noop },
      n8n: { memory: fromN8n, gmail_send: fromN8n },
      memory: {},
      bot: {},
    };
    const tools = buildTools(sources);
    expect(tools.memory?.description).toBe("Does nothing");
    expect(Object.keys(tools)).toEqual(["memory", "gmail_send"]);
    buildTools(sources);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
