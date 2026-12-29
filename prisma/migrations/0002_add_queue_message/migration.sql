-- CreateTable
CREATE TABLE "QueueMessage" (
    "id" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QueueMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QueueMessage_idempotencyKey_key" ON "QueueMessage"("idempotencyKey");

-- CreateIndex
CREATE INDEX "QueueMessage_status_createdAt_idx" ON "QueueMessage"("status", "createdAt");
