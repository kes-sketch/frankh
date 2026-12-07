-- CreateTable
CREATE TABLE IF NOT EXISTS "ManualDocument" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "type" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'de',
    "documentNumber" TEXT NOT NULL,
    "issueDate" TEXT NOT NULL,
    "customerName" TEXT NOT NULL DEFAULT '',
    "customerCompany" TEXT NOT NULL DEFAULT '',
    "grandTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "paymentStatus" TEXT,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ManualDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ManualDocument_type_updatedAt_idx" ON "ManualDocument"("type", "updatedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ManualDocument_documentNumber_idx" ON "ManualDocument"("documentNumber");
