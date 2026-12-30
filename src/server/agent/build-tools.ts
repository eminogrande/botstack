import "server-only";
import type { Tool, ToolSet } from "ai";
import { catchToolErrors } from "~/server/agent/_utils/catch-tool-errors";
import { DuplicateToolError } from "~/server/agent/errors";
import { log } from "~/server/clients/log";

export type BotTools = Partial<
  Record<
    | "create_routine"
    | "update_routine"
    | "delete_routine"
    | "list_routines"
    | "deliver_output"
    | "find_triggers"
    | "subscribe_trigger"
    | "list_triggers"
    | "delete_trigger"
    | "update_soul",
    Tool
  >
>;

const skippedN8nTools = new Set<string>();

/** n8n is the optional extra: a tool another source already has the name of is skipped, logged once. */
const n8nToolsExcept = (n8n: ToolSet, others: ToolSet[]): ToolSet =>
  Object.fromEntries(
    Object.entries(n8n).filter(([name]) => {
      if (!others.some((tools) => name in tools)) return true;
      if (!skippedN8nTools.has(name)) {
        skippedN8nTools.add(name);
        log.warn("Skipping the n8n tool: another tool has its name", {
          name,
        });
      }
      return false;
    }),
  );

/** The turn's tools in order: Composio, memory, then bot tools. Two tools may not share a name. */
export const buildTools = (sources: {
  composio: ToolSet;
  n8n: ToolSet;
  memory: ToolSet;
  bot: BotTools;
}): ToolSet => {
  const { composio, memory, bot } = sources;
  const all = {
    composio,
    memory,
    bot,
    n8n: n8nToolsExcept(sources.n8n, [composio, memory, bot]),
  };
  const sourceOf = new Map<string, string>();
  for (const [source, tools] of Object.entries(all)) {
    for (const name of Object.keys(tools)) {
      const earlier = sourceOf.get(name);
      if (earlier !== undefined)
        throw new DuplicateToolError(name, earlier, source);
      sourceOf.set(name, source);
    }
  }
  return catchToolErrors({
    ...all.composio,
    ...all.memory,
    ...all.bot,
    ...all.n8n,
  });
};
