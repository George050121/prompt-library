-- AlterTable
ALTER TABLE "PromptVersion" ADD COLUMN     "authorId" TEXT;

-- CreateIndex
CREATE INDEX "PromptVersion_authorId_idx" ON "PromptVersion"("authorId");

-- AddForeignKey
ALTER TABLE "PromptVersion" ADD CONSTRAINT "PromptVersion_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
