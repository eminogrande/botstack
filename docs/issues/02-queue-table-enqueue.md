# queue: `queue_messages` table + `enqueue()` + rewire both senders

**Wave 1 · Files you own:** `prisma/schema.prisma` (+ migration), `src/server/queue/enqueue.ts`, `src/server/routines/send-routine-fired.ts` (+ its test), `src/server/triggers/send-trigger-fired.ts`

## Goal

Replace the `@vercel/queue` producer with a Postgres table, keeping at-least-once delivery and idempotency. The consumer (drain loop) lands in issue #15.

## Contract (issue #15 depends on this)

```ts
// src/server/queue/enqueue.ts
export const enqueue = (
  topic: "routine-runs" | "trigger-events",
  payload: unknown,
  idempotencyKey: string,
): Promise<void>;
```

## Steps

1. Prisma model `QueueMessage`: `id` (cuid), `topic` (string), `payload` (Json), `idempotencyKey` (string, `@unique`), `attempts` (int, default 0), `status` (`queued | done | failed`, default `queued`), `createdAt`. Index `[status, createdAt]`. Generate the migration with `pnpm db:generate`.
2. `enqueue()`: insert with `onConflict: { fields: ["idempotencyKey"], update: {} }`, so a duplicate is a no-op.
3. `send-routine-fired.ts`: `enqueue("routine-runs", message, `${message.routineId}:${message.dueAt}`)`. Keep the exported name `sendRoutineFired`.
4. `send-trigger-fired.ts`: `enqueue("trigger-events", message, message.webhookId)`. Keep `sendTriggerFired`.
5. Update `send-routine-fired.test.ts` to assert against `enqueue` (mock it).

## Check

```
pnpm db:generate && pnpm vitest run src/server/routines/send-routine-fired.test.ts
```

Note: do not remove `@vercel/queue` from `package.json` — issue #15 deletes the routes that still import it.
