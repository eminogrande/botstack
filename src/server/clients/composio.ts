import "server-only";
import { Composio } from "@composio/core";
import { VercelProvider } from "@composio/vercel";
import { env } from "~/env";

const cache: { client?: Composio<VercelProvider> } = {};

/**
 * Stand-in for the Composio client when no API key is set: sessions start with no
 * tools rather than crashing at boot. Other Composio calls do not work in this mode.
 */
// oxlint-disable-next-line botstack/no-type-assertion -- the SDK client type has no interface for a keyless stand-in, and the stub covers only what the app calls.
const noComposioClient = {
  create: async () => ({ tools: async () => ({}) }),
} as unknown as Composio<VercelProvider>;

/** The app's one Composio client, with AI SDK tools; built on first use. Tools are unavailable without COMPOSIO_API_KEY. */
export const composioClient = () => {
  if (!env.COMPOSIO_API_KEY) return noComposioClient;
  cache.client ??= new Composio({
    apiKey: env.COMPOSIO_API_KEY,
    provider: new VercelProvider(),
  });
  return cache.client;
};
