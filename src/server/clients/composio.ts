import "server-only";
import { Composio } from "@composio/core";
import { VercelProvider } from "@composio/vercel";
import type { ToolSet } from "ai";
import { env } from "~/env";

type RealClient = Composio<VercelProvider>;
type RawToolkits = ReturnType<RealClient["getClient"]>["toolkits"];

/** The session members the app uses: tools for a turn, `authorize` for the connect page. */
type ComposioSession = {
  tools: () => Promise<ToolSet>;
  authorize: (
    toolkit: string,
    options: { callbackUrl: string },
  ) => Promise<{ redirectUrl?: string | null }>;
};

/** Every Composio member the app calls; the real client and the keyless stand-in both satisfy it. */
export type ComposioSurface = {
  create: (
    userId: string,
    config: Parameters<RealClient["create"]>[1],
  ) => Promise<ComposioSession>;
  connectedAccounts: {
    list: RealClient["connectedAccounts"]["list"];
    delete: (id: string) => Promise<unknown>;
    update: (id: string, params: { alias: string }) => Promise<unknown>;
    link: (
      userId: string,
      authConfigId: string,
      options: Parameters<RealClient["connectedAccounts"]["link"]>[2],
    ) => Promise<{ redirectUrl?: string | null }>;
  };
  tools: { execute: RealClient["tools"]["execute"] };
  triggers: {
    create: RealClient["triggers"]["create"];
    delete: (id: string) => Promise<unknown>;
    verifyWebhook: RealClient["triggers"]["verifyWebhook"];
    getType: RealClient["triggers"]["getType"];
    listTypes: RealClient["triggers"]["listTypes"];
    enable: (id: string) => Promise<unknown>;
    disable: (id: string) => Promise<unknown>;
  };
  customToolkits: {
    create: RealClient["customToolkits"]["create"];
    delete: (slug: string) => Promise<unknown>;
  };
  getClient: () => {
    toolkits: {
      list: (
        query: Parameters<RawToolkits["list"]>[0],
      ) => Promise<Awaited<ReturnType<RawToolkits["list"]>>>;
      retrieveMulti: (
        body: Parameters<RawToolkits["retrieveMulti"]>[0],
      ) => Promise<Awaited<ReturnType<RawToolkits["retrieveMulti"]>>>;
    };
  };
};

const notConfigured =
  "Composio is not configured. Set COMPOSIO_API_KEY to enable tools.";

/** A call that cannot work without Composio; every such path fails with the one message above. */
const fail = async (): Promise<never> => {
  throw new Error(notConfigured);
};

const noop = async () => undefined;

/**
 * Stand-in for the Composio client when no API key is set: sessions start with no tools, reads are
 * empty, writes are no-ops, and anything only Composio can do (tools, toolkit lookups, webhook
 * verification) fails with one clear error.
 */
const noComposioClient = {
  create: async () => ({ tools: async () => ({}), authorize: fail }),
  connectedAccounts: {
    list: async () => ({ items: [], totalPages: 0 }),
    delete: noop,
    update: noop,
    link: async () => ({ redirectUrl: null }),
  },
  tools: { execute: fail },
  triggers: {
    create: fail,
    delete: noop,
    verifyWebhook: fail,
    getType: fail,
    listTypes: async () => ({ items: [], totalPages: 0 }),
    enable: noop,
    disable: noop,
  },
  customToolkits: { create: fail, delete: noop },
  getClient: () => ({ toolkits: { list: fail, retrieveMulti: fail } }),
} satisfies ComposioSurface;

const cache: { client?: RealClient } = {};

/** The app's one Composio client, with AI SDK tools; built on first use. Without COMPOSIO_API_KEY it is the stand-in above. */
export const composioClient = (): ComposioSurface => {
  if (!env.COMPOSIO_API_KEY) return noComposioClient;
  cache.client ??= new Composio({
    apiKey: env.COMPOSIO_API_KEY,
    provider: new VercelProvider(),
  });
  return cache.client;
};
