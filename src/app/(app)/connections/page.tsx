import { redirect } from "next/navigation";

import { AppGrid } from "~/app/(app)/connections/_components/app-grid";
import { AppToolsHint } from "~/app/(app)/connections/_components/app-tools-hint";
import {
  toolkitPages,
  toolkitsInput,
} from "~/app/(app)/connections/_utils/toolkit-query";
import { Page } from "~/design-system/components/page";
import { getSession } from "~/server/better-auth/server";
import { appToolsNotConfigured } from "~/server/apps/app-tools-setup";
import { HydrateClient, prefetch, prefetchInfinite, trpc } from "~/trpc/server";

export default async function ConnectionsPage() {
  const session = await getSession();
  if (session === null) redirect("/");
  await Promise.all([
    prefetch(trpc.connections.listAccounts.queryOptions()),
    prefetchInfinite(
      trpc.connections.listToolkits.infiniteQueryOptions(
        toolkitsInput(""),
        toolkitPages,
      ),
    ),
  ]);

  return (
    <HydrateClient>
      <main>
        <Page>
          {appToolsNotConfigured() ? <AppToolsHint /> : null}
          <AppGrid />
        </Page>
      </main>
    </HydrateClient>
  );
}
