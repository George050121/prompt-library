-- Workspace libraries (PRO-50). Prompts, folders, categories and tags can now
-- be in a workspace's library instead of someone's own: exactly one of
-- "ownerId" and "workspaceId" is set. "createdById" remembers who made a row
-- and is cleared if they delete their account, so a workspace's rows outlive
-- the people who made them. Favorites move to their own table, one row per
-- person, so starring a shared prompt doesn't star it for teammates.

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "workspaceId" TEXT,
ALTER COLUMN "ownerId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Folder" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "workspaceId" TEXT,
ALTER COLUMN "ownerId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Prompt" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "workspaceId" TEXT,
ALTER COLUMN "ownerId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Tag" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "workspaceId" TEXT,
ALTER COLUMN "ownerId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "PromptFavorite" (
    "userId" TEXT NOT NULL,
    "promptId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromptFavorite_pkey" PRIMARY KEY ("userId","promptId")
);

-- CreateIndex
CREATE INDEX "PromptFavorite_promptId_idx" ON "PromptFavorite"("promptId");

-- CreateIndex
CREATE INDEX "Category_createdById_idx" ON "Category"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "Category_workspaceId_name_key" ON "Category"("workspaceId", "name");

-- CreateIndex
CREATE INDEX "Folder_createdById_idx" ON "Folder"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "Folder_workspaceId_parentId_name_key" ON "Folder"("workspaceId", "parentId", "name");

-- CreateIndex
CREATE INDEX "Prompt_workspaceId_updatedAt_idx" ON "Prompt"("workspaceId", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "Prompt_createdById_idx" ON "Prompt"("createdById");

-- CreateIndex
CREATE INDEX "Tag_createdById_idx" ON "Tag"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "Tag_workspaceId_name_key" ON "Tag"("workspaceId", "name");

-- AddForeignKey
ALTER TABLE "Prompt" ADD CONSTRAINT "Prompt_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prompt" ADD CONSTRAINT "Prompt_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromptFavorite" ADD CONSTRAINT "PromptFavorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromptFavorite" ADD CONSTRAINT "PromptFavorite_promptId_fkey" FOREIGN KEY ("promptId") REFERENCES "Prompt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tag" ADD CONSTRAINT "Tag_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tag" ADD CONSTRAINT "Tag_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Added by hand (Prisma's schema language can't express these):

-- Everything so far is in its owner's own library, made by its owner.
UPDATE "Prompt" SET "createdById" = "ownerId";
UPDATE "Folder" SET "createdById" = "ownerId";
UPDATE "Category" SET "createdById" = "ownerId";
UPDATE "Tag" SET "createdById" = "ownerId";

-- A row is in exactly one library: someone's own or a workspace's.
ALTER TABLE "Prompt" ADD CONSTRAINT "Prompt_one_library_check" CHECK (num_nonnulls("ownerId", "workspaceId") = 1);
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_one_library_check" CHECK (num_nonnulls("ownerId", "workspaceId") = 1);
ALTER TABLE "Category" ADD CONSTRAINT "Category_one_library_check" CHECK (num_nonnulls("ownerId", "workspaceId") = 1);
ALTER TABLE "Tag" ADD CONSTRAINT "Tag_one_library_check" CHECK (num_nonnulls("ownerId", "workspaceId") = 1);

-- Top-level folder names must be unique per workspace too (see
-- "Folder_ownerId_name_top_level_key" for someone's own library).
CREATE UNIQUE INDEX "Folder_workspaceId_name_top_level_key" ON "Folder"("workspaceId", "name") WHERE "parentId" IS NULL AND "workspaceId" IS NOT NULL;

-- The favorites so far, each its owner's. "Prompt"."isFavorite" is no longer
-- used and can be dropped once no deployment reads it.
INSERT INTO "PromptFavorite" ("userId", "promptId", "createdAt")
SELECT "ownerId", "id", "updatedAt" FROM "Prompt" WHERE "isFavorite";
