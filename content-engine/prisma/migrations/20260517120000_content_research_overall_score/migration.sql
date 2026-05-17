-- AlterTable: add overallScore column for ranking unused research concepts
ALTER TABLE "ContentResearch" ADD COLUMN "overallScore" REAL NOT NULL DEFAULT 0;

-- Index for fast claim-top-unused queries
CREATE INDEX "ContentResearch_usedAt_overallScore_idx" ON "ContentResearch"("usedAt", "overallScore");
