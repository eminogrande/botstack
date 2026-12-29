import "server-only";
import { env } from "~/env";
import { composioClient } from "~/server/clients/composio";
import { composioCall } from "~/server/composio/composio-call";
import { titleCaseSlug } from "~/server/composio/describe-accounts";

/** One toolkit from Composio's list, with the fields the app reads. */
type Toolkit = Awaited<
  ReturnType<
    ReturnType<
      ReturnType<typeof composioClient>["getClient"]
    >["toolkits"]["retrieveMulti"]
  >
>["items"][number];

/** Composio's toolkits for these slugs, by slug; a slug Composio does not know is absent. */
export const lookupToolkits = async (
  slugs: string[],
): Promise<Map<string, Toolkit>> => {
  // Without Composio there are no toolkits: the app names fall back to the slug in title case.
  if (!env.COMPOSIO_API_KEY) return new Map<string, Toolkit>();
  const toolkits = await composioCall("toolkits.retrieveMulti", () =>
    composioClient()
      .getClient()
      .toolkits.retrieveMulti({ toolkits: slugs, limit: slugs.length }),
  );
  return new Map(toolkits.items.map((toolkit) => [toolkit.slug, toolkit]));
};

/** The app's display name, falling back to its slug in title case. */
export const lookupAppName = async (slug: string) =>
  (await lookupToolkits([slug])).get(slug)?.name ?? titleCaseSlug(slug);
