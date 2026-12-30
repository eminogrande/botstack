import { pingDatabase } from "~/server/health/ping-database";

// Anonymous readiness check for the compose healthcheck: proves Postgres is reachable.
export const dynamic = "force-dynamic";

export async function GET() {
  const ok = await pingDatabase();
  return Response.json({ ok }, { status: ok ? 200 : 503 });
}
