import { Alert } from "~/design-system/components/alert";
import { IconCloudSlash } from "~/design-system/icons";

/** Why the connections page lists no apps: no app tool source is configured yet. */
export function AppToolsHint() {
  return (
    <Alert
      title="App tools aren't set up"
      icon={<IconCloudSlash />}
      className="mb-4"
    >
      App tools need either a Composio key (COMPOSIO_API_KEY) or a self-hosted
      n8n MCP endpoint (N8N_MCP_URL). Add one to the app&apos;s environment and
      restart. Steps for n8n: docs/guides/own-google-oauth.md.
    </Alert>
  );
}
