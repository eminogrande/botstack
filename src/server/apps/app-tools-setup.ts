import "server-only";
import { env } from "~/env";

/**
 * True when neither Composio nor a self-hosted n8n MCP endpoint is configured,
 * so the connections page has no app tools to list and says why.
 */
export const appToolsNotConfigured = (): boolean =>
  !env.COMPOSIO_API_KEY && !env.N8N_MCP_URL;
