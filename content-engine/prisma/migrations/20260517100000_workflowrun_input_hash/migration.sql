-- AlterTable: add inputHash column for idempotency
ALTER TABLE "WorkflowRun" ADD COLUMN "inputHash" TEXT;

-- CreateIndex: unique (workflowId, inputHash) for idempotent re-runs
CREATE UNIQUE INDEX "WorkflowRun_workflowId_inputHash_key" ON "WorkflowRun"("workflowId", "inputHash");
